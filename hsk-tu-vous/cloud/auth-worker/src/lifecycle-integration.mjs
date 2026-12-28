// Standalone disabled lifecycle registration. Future Worker wiring only after
// reconciled auth stack review. Existing live review scopes are not widened.
import {z} from 'zod';
import {CAPABILITIES,dispatchLifecycle} from '../../../scripts/cloud-lifecycle-registry.mjs';
import {canonicalJobDigest} from '../../../scripts/cloud-job-protocol.mjs';
import {VerifiedPreviewStore,verifiedPreviewDigest} from '../../../scripts/cloud-verified-preview-store.mjs';
const OWNER='kantent_owner',RESOURCE='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const READ='kantent.read',MANAGE='kantent.manage';
const NOW="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const hash=z.string().regex(/^[a-f0-9]{64}$/),git=z.string().regex(/^[a-f0-9]{40}$/);
const requestSchema=z.strictObject({version:z.literal(1),operation:z.literal('prepare-review'),project:z.literal('kantent'),
 episodeId:z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/),locale:z.enum(['ru','tg','uz']),sourceCommit:git,sourceTree:git,
 pipelineVersion:hash,inputs:z.strictObject({sourceSha256:hash,voiceSha256:hash,profileSha256:hash,cueSha256:hash,assetsSha256:hash}),approvalScope:z.literal('review-only')});
export const lifecycleManageScope=MANAGE;
const content=x=>({content:[{type:'text',text:JSON.stringify(x)}]});
export async function verifiedLifecycleOwner(env,ctx,deadline,scope){
 const p=ctx?.props,a=ctx?.auth;
 if(!p||!a||p.owner!==OWNER||a.userId!==OWNER||a.audience!==RESOURCE||!Array.isArray(a.scope)||!a.scope.includes(scope)||
  !Number.isSafeInteger(a.expiresAt)||!Number.isSafeInteger(deadline)||Date.now()>=deadline||
  a.expiresAt*1000<=Date.now()||typeof p.grant!=='string'||typeof a.clientId!=='string')throw Error('grant_denied');
 const row=await env.JOBS.prepare(`SELECT o.consent_epoch FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner
  WHERE g.id=? AND g.owner=? AND g.resource=? AND g.client_id=? AND o.active=1 AND g.revoked_ms IS NULL
  AND g.redeemed_ms IS NOT NULL AND g.expires_ms>${NOW} AND ?>${NOW} AND ?>${NOW}
  AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=?)`).bind(p.grant,OWNER,RESOURCE,a.clientId,a.expiresAt*1000,deadline,scope).first();
 if(!row||Date.now()>=deadline)throw Error('grant_denied');
 return{verifiedOwner:true,ownerId:OWNER,epoch:row.consent_epoch,
  scopes:a.scope.includes(MANAGE)?['kantent.preview.read','kantent.preview.write']:['kantent.preview.read'],
  oauth:{grantId:p.grant,clientId:a.clientId,resource:RESOURCE,scopes:[...a.scope],expiresMs:a.expiresAt*1000,deadlineMs:deadline}};
}
export function registerLifecyclePilot(mcp,env,ctx,deadline,{fixtureRequest}={}){
 // Hard off unless explicitly enabled. This source-only fixture adapter may
 // not be activated as a general production lifecycle implementation.
 if(env.KANTENT_LIFECYCLE_PILOT!=='1'||!env.JOBS||!env.ARTIFACTS||!fixtureRequest)return;
 const store=new VerifiedPreviewStore({db:env.JOBS,bucket:env.ARTIFACTS,verifiedPreviewOnly:true,requireOAuthGrant:true});
 const guarded=(scope,fn)=>async args=>{try{const owner=await verifiedLifecycleOwner(env,ctx,deadline,scope);const value=await fn(args,owner);
   await verifiedLifecycleOwner(env,ctx,deadline,scope);return content(value)}catch{return{isError:true,...content({error:'request_denied'})}}};
 mcp.registerTool('lifecycle.capabilities',{description:'Inventory canonical Kantent capabilities; unavailable means not wired',inputSchema:z.strictObject({})},
  guarded(READ,async(_args,owner)=>({canonicalCount:CAPABILITIES.filter(c=>c.canonical).length,executionEnabled:false,
   ownerManageGranted:owner.oauth.scopes.includes(MANAGE),capabilities:CAPABILITIES.filter(c=>c.canonical).map(c=>({
    name:c.name,stage:c.stage,effect:c.effect,route:c.route,availability:'unavailable',reason:'canonical-adapter-not-wired'})),
   pilot:{name:'prepare_synthetic_preview',availability:owner.oauth.scopes.includes(MANAGE)?'queue-only-synthetic-fixture':'manage-consent-required',hostedRunnerVerified:false}})));
 mcp.registerTool('preview.get',{description:'Read V2 synthetic preview byte receipt; no quality or publication claim',inputSchema:z.strictObject({digest:hash})},
  guarded(READ,async({digest},owner)=>{const row=await store.get(owner,digest);return row.status==='preview-bytes-verified'?await store.verifiedResult(owner,digest):
   {digest:row.digest,state:row.status,quality:'not-verified',attempts:row.attempts}}));
 if(!ctx.auth?.scope?.includes(MANAGE))return;
 const makeAdapter=owner=>({
  validate:async payload=>Object.keys(payload).length===1&&await canonicalJobDigest(payload.jobRequest)===await canonicalJobDigest(fixtureRequest),
  probe:async()=>{const row=await env.JOBS.prepare("SELECT name FROM sqlite_master WHERE name='cloud_verified_preview_jobs'").first();
   await env.ARTIFACTS.head('verified-preview/v2/fixture-binding-probe');return{available:!!row,evidenceId:'local-durable-queue-only'};},
  enqueue:async c=>{const row=await store.prepare(owner,c.payload.jobRequest);
   if(row.status==='preview-bytes-verified')await store.verifiedResult(owner,row.digest);
   return{ownerId:c.ownerId,digest:c.digest,jobId:row.digest,state:row.status==='preview-bytes-verified'?'completed':row.status};}
 });
 mcp.registerTool('preview.prepare',{description:'Queue only the exact fixed synthetic no-provider fixture; no real media or publication',inputSchema:z.strictObject({request:requestSchema})},
  guarded(MANAGE,async({request},owner)=>{
   const result=await dispatchLifecycle({capability:'prepare_synthetic_preview',payload:{jobRequest:request}},{
    actor:{transportVerified:true,ownerId:owner.ownerId,scopes:owner.scopes},
    adapters:{prepare_synthetic_preview:makeAdapter(owner)},
    verifyGate:async x=>({allowed:x.gate==='fixture-only'&&await verifiedPreviewDigest(request)===await verifiedPreviewDigest(fixtureRequest),
      ownerId:x.ownerId,digest:x.digest,capability:x.capability,evidenceId:'owner-authorized-fixed-fixture'})});
   if(!['queued','already-queued','running','completed'].includes(result.state))throw Error('preview_unavailable');
   return result;
  }));
 for(const method of ['pause','resume'])mcp.registerTool('preview.'+method,{description:'Manage existing V2 synthetic preview; no new scheduler or provider call',inputSchema:z.strictObject({digest:hash})},
  guarded(MANAGE,async({digest},owner)=>{const row=await store[method](owner,digest);return{digest:row.digest,state:row.status,attempts:row.attempts}}));
}
