// Disabled-by-default actual Worker integration; synthetic fixture only.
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
export const fixtureRequest=Object.freeze({version:1,operation:'prepare-review',project:'kantent',episodeId:'synthetic-lifecycle-test',locale:'ru',sourceCommit:'a'.repeat(40),sourceTree:'b'.repeat(40),pipelineVersion:'c'.repeat(64),approvalScope:'review-only',inputs:Object.freeze({sourceSha256:'39631bb5e5dc9326b23f8c00bf43440a84ce711315c6b799de554c56aa04d133',voiceSha256:'8e9cf983e45d4e9016c726edb8e80e7792eb013759c5cebd2b35fd514ad321fd',profileSha256:'fa1300adea006eb9da2e5f051c0509ac70dda01fdcecbdc537c05c774216ed8e',cueSha256:'ea1aba9bd6c63d30770d86cb4ed2c4a1b55874ca0c2dbd59ae1bcd9aa9d4eb04',assetsSha256:'4f154a27f06b07f24ccdf9b69d768b95372441ae35517bb3d3ba2aa6ca7d2725'})});
export function runnerKeys(env) {
 try {const s=env.KANTENT_PREVIEW_RUNNER_KEYS_JSON;if(typeof s!=='string'||s.length>4096)return null;
 const keys=JSON.parse(s);if(!keys||Object.getPrototypeOf(keys)!==Object.prototype)return null;
 const entries=Object.entries(keys);if(entries.length<1||entries.length>8||entries.some(([id,k])=>!/^[a-zA-Z0-9_-]{1,96}$/.test(id)||typeof k!=='string'||!/^[a-f0-9]{64}$/.test(k)))return null;
 if(new Set(entries.map(([,k])=>k)).size!==entries.length)return null;return keys;
 }catch{return null}
}
export const lifecycleEnabled=env=>env.KANTENT_LIFECYCLE_PILOT==='1'&&!!env.JOBS&&!!env.ARTIFACTS&&!!runnerKeys(env);
export const lifecycleScopes=env=>lifecycleEnabled(env)?[READ,'kantent.prepare',MANAGE]:[READ,'kantent.prepare'];
export function guardedPreviewStore(env){if(!lifecycleEnabled(env))throw Error('lifecycle_unavailable');return new VerifiedPreviewStore({db:env.JOBS,bucket:env.ARTIFACTS,verifiedPreviewOnly:true,requireOAuthGrant:true});}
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
  scopes:a.scope.includes(MANAGE)?['kantent.preview.read','kantent.preview.write']:[],
  oauth:{grantId:p.grant,clientId:a.clientId,resource:RESOURCE,scopes:[...a.scope],expiresMs:a.expiresAt*1000,deadlineMs:deadline}};
}
export function registerLifecyclePilot(mcp,env,ctx,deadline,{privateStage=false,canonicalReads=false}={}){
 // Hard off unless explicitly enabled. This source-only fixture adapter may
 // not be activated as a general production lifecycle implementation.
 const synthetic=lifecycleEnabled(env);if(!synthetic&&!privateStage)return;
 const guarded=(scope,fn)=>async args=>{try{const owner=await verifiedLifecycleOwner(env,ctx,deadline,scope);const value=await fn(args,owner);
   await verifiedLifecycleOwner(env,ctx,deadline,scope);return content(value)}catch{return{isError:true,...content({error:'request_denied'})}}};
 mcp.registerTool('lifecycle.capabilities',{description:'Inventory canonical Kantent capabilities; unavailable means not wired',inputSchema:z.strictObject({})},
  guarded(READ,async(_args,owner)=>({canonicalCount:CAPABILITIES.filter(c=>c.canonical).length,executionEnabled:false,
   ownerManageGranted:owner.oauth.scopes.includes(MANAGE),capabilities:CAPABILITIES.filter(c=>c.canonical).map(c=>({
    name:c.name,stage:c.stage,effect:c.effect,route:c.route,availability:canonicalReads&&c.name==='recommend_skills'?'available-read-only':'unavailable',reason:canonicalReads&&c.name==='recommend_skills'?'canonical-shared-edge-implementation':'canonical-adapter-not-wired'})),
   pilot:{name:'prepare_synthetic_preview',availability:!synthetic?'unavailable':owner.oauth.scopes.includes(MANAGE)?'queue-only-synthetic-fixture':'manage-consent-required',hostedRunnerVerified:false},
   referencePilot:{name:'reference.preview.prepare',availability:!privateStage?'unavailable':owner.oauth.scopes.includes(MANAGE)?'queue-only-reference-rehearsal':'manage-consent-required',hostedRunnerVerified:false}})));
 if(!synthetic||!ctx.auth?.scope?.includes(MANAGE))return;
 const store=guardedPreviewStore(env);
 mcp.registerTool('preview.get',{description:'Read V2 synthetic preview byte receipt; no quality or publication claim',inputSchema:z.strictObject({digest:hash})},
  guarded(MANAGE,async({digest},owner)=>{const row=await store.get(owner,digest);return row.status==='preview-bytes-verified'?await store.verifiedResult(owner,digest):
   {digest:row.digest,state:row.status,quality:'not-verified',attempts:row.attempts}}));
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
