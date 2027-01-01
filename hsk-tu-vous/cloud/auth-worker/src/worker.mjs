import {syncShopProductTasks} from "./shop-product-tasks.mjs";
import {registerResearch,dailyDesk} from './research.mjs';
import {renderStore} from './render-store.mjs';
import {registerDesk} from "./desk.mjs";
import {isPublicationMediaPath,servePublicationMedia} from '../../integrations/current-publication-media.mjs';
import {readShopCampaignOutcome} from '../../integrations/shop-campaign-outcome.mjs';
import {readSupportWeekly} from '../../integrations/support-weekly.mjs';
import {registerStudio,studioReady,studioReview} from './studio.mjs';
import {registerCanonicalReads} from './canonical-reads.mjs';
import { OAuthProvider, OAuthError, GrantType, insufficientScope } from '@cloudflare/workers-oauth-provider';
import { McpServer } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';
import { z } from 'zod';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { validateJobRequest, canonicalJobDigest } from '../../../scripts/cloud-job-protocol.mjs';
import { guardedJobRead, guardedJobInsert, guardedConsentGrantInsert, revokeAllGrants, redeemAuthorizationGrant } from './auth-guards.mjs';
import { ownerJs,page } from './owner-page.mjs';
import {reviewEnvelope,reviewPublic,exactReviewBytes,deliveryComplete} from './owner-review-media.mjs';
import {pendingOwnerExactApproval,confirmOwnerExactApproval} from './owner-exact-approval.mjs';
import { redirectKind, publicRegistrationRejection } from './redirect-policy.mjs';
import { diagnosticRoute, diagnosticWindow, recordDcrDiagnostic } from './dcr-diagnostics.mjs';

import {registerLifecyclePilot,lifecycleScopes,lifecycleEnabled} from './lifecycle-integration.mjs';
import {handlePreviewRunner} from './preview-runner-http.mjs';
import {currentEnabled,registerCurrentCanonicalTools} from './current-canonical-mcp.mjs';
import {referenceStageEnabled,registerReferencePreview} from './reference-preview-mcp.mjs';
export {KantentPrivatePreview} from '../../private-executor/reference-stage-do.mjs';

// Deliberately one canonical origin, distinct from Shop; no caller-selected issuer.
const ORIGIN='https://kantent-cloud.hsk-ai-shop.workers.dev';
const RESOURCE=ORIGIN+'/mcp', OWNER='kantent_owner', READ='kantent.read', PREPARE='kantent.prepare';
const MAX_BODY=16384, MAX_MS=5000;
const supportedScopes=env=>[...new Set([...lifecycleScopes(env),...(referenceStageEnabled(env)||currentEnabled(env)?['kantent.manage']:[])])];
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(status=403)=>json({error:'request_denied'},status);
const nowSql="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const b64=b=>btoa(String.fromCharCode(...b)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const sha=async s=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const token=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const endpoint=(r)=>new URL(r.url).pathname;
const uniqueParams=p=>{const seen=new Set();for(const key of p.keys()){if(seen.has(key))return false;seen.add(key)}return true};
const validState=v=>typeof v==='string'&&v.length>0&&v.length<=1024&&!/[\x00-\x20\x7f]/.test(v);
const deadlineOf=req=>Number(req.headers.get('x-kantent-deadline-ms'));
const live=deadline=>Number.isSafeInteger(deadline)&&Date.now()<deadline;
const validConfig=e=>e.KANTENT_ENABLED==='1'&&e.KANTENT_ISSUER===ORIGIN&&e.JOBS&&e.OAUTH_KV&&e.KANTENT_RATE&&/^[A-Za-z0-9_-]{43}$/.test(e.KANTENT_CHALLENGE_KEY||'')&&(e.KANTENT_SETUP!=='1'||(/^[A-Za-z0-9_-]{43}$/.test(e.KANTENT_BOOTSTRAP_SHA256||'')&&e.KANTENT_BOOTSTRAP_SHA256!==e.KANTENT_CHALLENGE_KEY));
async function bounded(req){
 if(!req.body)return req;
 const reader=req.body.getReader(); let total=0, chunks=[], timer;
 try { const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('body_timeout')),MAX_MS)});
 while(true){const x=await Promise.race([reader.read(),timeout]);if(x.done)break;total+=x.value.length;if(total>MAX_BODY)throw Error('body_too_large');chunks.push(x.value)}
 const body=new Uint8Array(total);let n=0;for(const c of chunks){body.set(c,n);n+=c.length}
 return new Request(req.url,{method:req.method,headers:req.headers,body,redirect:'manual'});
 } catch(e){void reader.cancel().catch(()=>{});throw e} finally {clearTimeout(timer)}
}
const DCR_WINDOW_MS=600000;
const registrationGuard=`EXISTS(SELECT 1 FROM kantent_owner WHERE id='kantent_owner' AND active=1 AND dcr_until_ms>${nowSql})`;
const registrationOpen=(env,deadline)=>env.JOBS.prepare(`SELECT 1 WHERE ?>${nowSql} AND ${registrationGuard}`).bind(deadline).first();
async function limited(env,key,limit,deadline,intervalMinutes=1,dcr=false){
 if(!live(deadline))return false;
 const current=Math.floor(Date.now()/60000),w=Math.floor(current/intervalMinutes)*intervalMinutes;
 await env.JOBS.prepare(`DELETE FROM kantent_auth_rate WHERE (subject,window) IN(SELECT subject,window FROM kantent_auth_rate WHERE ((subject LIKE 'dcr:%' AND window<?) OR (subject NOT LIKE 'dcr:%' AND window<?)) AND ?>${nowSql} LIMIT 128)`).bind(current-2880,current-10,deadline).run();
 const gate=dcr?` AND ${registrationGuard}`:'';
 const r=await env.JOBS.prepare(`INSERT INTO kantent_auth_rate(subject,window,count) SELECT ?,?,1 WHERE ?>${nowSql}${gate} ON CONFLICT(subject,window) DO UPDATE SET count=count+1 WHERE count<? AND ?>${nowSql}${gate} RETURNING count`).bind(key,w,deadline,limit,deadline).first();
 return !!r;
}
async function grant(env,p,a,scope){
 if(!p||!a||p.owner!==OWNER||a.userId!==OWNER||a.audience!==RESOURCE||!Number.isSafeInteger(a.expiresAt)||a.expiresAt*1000<=Date.now()||!a.scope.includes(scope)||typeof p.grant!=='string'||typeof a.clientId!=='string')return false;
 return !!await env.JOBS.prepare(`SELECT 1 FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner WHERE g.id=? AND g.owner=? AND g.resource=? AND g.client_id=? AND o.active=1 AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL AND g.expires_ms>${nowSql} AND ? > ${nowSql} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=?)`).bind(p.grant,OWNER,RESOURCE,a.clientId,a.expiresAt*1000,scope).first();
}
async function oauthGrant(env,p,client,scope){
 if(!p||p.owner!==OWNER||typeof p.grant!=='string')return null;
 return env.JOBS.prepare(`SELECT g.expires_ms,g.redeemed_ms FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner WHERE g.id=? AND g.owner=? AND g.client_id=? AND g.resource=? AND g.revoked_ms IS NULL AND o.active=1 AND g.expires_ms>${nowSql} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=?)`).bind(p.grant,OWNER,client,RESOURCE,scope).first();
}
const publicRow=r=>({digest:r.digest,status:r.status,receiptMode:'simulated',executionEnabled:false});
async function prepare(env,p,a,request,deadline){
 const canonical=validateJobRequest(request), digest=await canonicalJobDigest(canonical);
 // A second D1 guard authorizes the response itself, including dedupe replies.
 await guardedJobInsert(env.JOBS,{owner:OWNER,resource:RESOURCE,grant:p.grant,client:a.clientId,expiry:a.expiresAt*1000,deadline,scope:PREPARE},digest,JSON.stringify(canonical));
 const row=await guardedJobRead(env.JOBS,{owner:OWNER,resource:RESOURCE,grant:p.grant,client:a.clientId,expiry:a.expiresAt*1000,deadline,scope:PREPARE},digest);
 if(!row)throw Error('not_found');return publicRow(row);
}
const content=v=>({content:[{type:'text',text:JSON.stringify(v)}]});
const hash=z.string().regex(/^[a-f0-9]{64}$/), git=z.string().regex(/^[a-f0-9]{40}$/);
const requestSchema=z.strictObject({version:z.literal(1),operation:z.literal('prepare-review'),project:z.literal('kantent'),episodeId:z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/),locale:z.enum(['ru','tg','uz']),sourceCommit:git,sourceTree:git,pipelineVersion:hash,inputs:z.strictObject({sourceSha256:hash,voiceSha256:hash,profileSha256:hash,cueSha256:hash,assetsSha256:hash}),approvalScope:z.literal('review-only')});
function server(env,ctx,deadline){
 const mcp=new McpServer({name:'Kantent cloud review',version:'0.1.0'});const p=ctx.props,a=ctx.auth;
 const guarded=(scope,fn)=>async(args)=>{if(Date.now()>=deadline||!(await grant(env,p,a,scope)))return {isError:true,...content({error:'grant_denied'})};try{const value=await fn(args);if(!live(deadline)||a.expiresAt*1000<=Date.now())throw Error('deadline');return content(value)}catch{return {isError:true,...content({error:'request_denied'})}}};
 const checkedRead=fn=>guarded(READ,async args=>{
  const value=await fn(args);
  if(!await grant(env,p,a,READ))throw Error('grant_denied');
  return value;
 });
 mcp.registerTool('health.get',{description:'Read-only Kantent status',inputSchema:z.strictObject({})},checkedRead(async()=>{
  const status={ok:true,executionEnabled:currentEnabled(env)||referenceStageEnabled(env)};
  if(studioReady(env)){
   try{
    const {entries,index}=await studioReview(env);
    const desk=env.STUDIO_DESK==='1';
    const tools=['studio.review','studio.draft','studio.check'];
    if(desk)tools.push('studio.renders','studio.insights','studio.trial','studio.tasks');
    if(desk&&a.scope.includes(PREPARE))tools.push('studio.order','studio.work','studio.collect');
    status.studio={tools,index,packages:entries.length,
      ...(desk?{connection:{canPrepare:a.scope.includes(PREPARE),prepareAccessTool:'studio.prepare_access',
        grantBy:'owner-passkey',requiredScopes:[READ,PREPARE],mcpEndpoint:RESOURCE,
        ...(a.scope.includes(PREPARE)?{}:{next:'Refresh the client tool list, call studio.prepare_access, and approve the requested scopes. If tools are cached, reconnect with both scopes.'})}}:{}),
      factory:{provider:'github-actions',receiptLookup:desk,publication:false},
      executionFlagScope:'canonical-or-reference-preview',
      directions:[...new Set(entries.map(row=>row.direction))],languages:[...new Set(entries.map(row=>row.language))]};
   }catch{status.studio={error:'review_index_unavailable'};}
  }
  return status;
 }));
 // Discovery-safe consent prompt: listing or invoking this check cannot create
 // a grant or a job. Actual write tools still require an owner-granted scope.
 if(studioReady(env)&&env.STUDIO_DESK==='1'){
   const securitySchemes=[{type:'oauth2',scopes:[READ,PREPARE]}];
   mcp.registerTool('studio.prepare_access',{description:'Check whether this connection may prepare private Studio work. If missing, ask the client to request owner consent. Never creates an order, spends or posts.',
     inputSchema:z.strictObject({}),annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
     _meta:{securitySchemes}},
     async()=>{
       if(!await grant(env,p,a,READ))return {isError:true,...content({error:'grant_denied'})};
       if(!a.scope.includes(PREPARE))return {isError:true,...content({error:'insufficient_scope',requiredScopes:[READ,PREPARE]}),
         _meta:{'mcp/www_authenticate':[`Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp", error="insufficient_scope", scope="${READ} ${PREPARE}"`]}};
       return guarded(PREPARE,async()=>({canPrepare:true,createdOrder:false}))(null);
     });
 }
 registerStudio(mcp,env,checkedRead);
 registerResearch(mcp,env,checkedRead,a.scope.includes(PREPARE)?fn=>guarded(PREPARE,fn):null);
 registerDesk(mcp,env,checkedRead,a.scope.includes(PREPARE)?fn=>guarded(PREPARE,fn):null);
 mcp.registerTool('jobs.get',{description:'Read a review intent',inputSchema:z.strictObject({digest:hash})},guarded(READ,async({digest})=>{const row=await guardedJobRead(env.JOBS,{owner:OWNER,resource:RESOURCE,grant:p.grant,client:a.clientId,expiry:a.expiresAt*1000,deadline,scope:READ},digest);if(!row)throw Error('not_found');return publicRow(row)}));
 if(a.scope.includes(PREPARE))mcp.registerTool('jobs.prepare',{description:'Record review-only intent, no execution or publication',inputSchema:z.strictObject({request:requestSchema})},guarded(PREPARE,async({request})=>prepare(env,p,a,request,deadline)));
 registerLifecyclePilot(mcp,env,ctx,deadline,{privateStage:referenceStageEnabled(env),canonicalReads:true});
 registerReferencePreview(mcp,env,ctx,deadline);
 registerCurrentCanonicalTools(mcp,env,ctx,deadline);
 registerCanonicalReads(mcp,fn=>guarded(READ,fn));
 if(typeof env.KANTENT_SHOP_OUTCOME_TOKEN==='string'&&/^[A-Za-z0-9_-]{43}$/.test(env.KANTENT_SHOP_OUTCOME_TOKEN))mcp.registerTool('shop.campaign_outcome',{description:'Read a SHOP-owned campaign aggregate by existing experiment ID. No customer records, publication, inferred sales, or cross-product attribution.',inputSchema:z.strictObject({experimentId:z.string().regex(/^exp_[A-Za-z0-9_-]{6,60}$/)})},guarded(READ,async({experimentId})=>{const report=await readShopCampaignOutcome({experimentId,token:env.KANTENT_SHOP_OUTCOME_TOKEN});if(!await grant(env,p,a,READ))throw Error('grant_denied');return report;}));
 if(typeof env.KANTENT_SUPPORT_WEEKLY_TOKEN==='string'&&/^[A-Za-z0-9_-]{43}$/.test(env.KANTENT_SUPPORT_WEEKLY_TOKEN))mcp.registerTool('support.weekly',{description:'Read the current verified aggregate from HSK AI Support. Observed events only; no message text, customer records, or claimed campaign conversion.',inputSchema:z.strictObject({})},guarded(READ,async()=>{const report=await readSupportWeekly({token:env.KANTENT_SUPPORT_WEEKLY_TOKEN});if(!await grant(env,p,a,READ))throw Error('grant_denied');return report;}));
 return mcp;
}
const apiHandler={async fetch(req,env,ctx){
 if(endpoint(req)!=='/mcp')return fail(404);const deadline=Number(req.headers.get('x-kantent-deadline-ms'));if(!Number.isSafeInteger(deadline)||Date.now()>=deadline)return fail(408);
 if(!ctx.auth?.scope?.includes(READ))return insufficientScope(ctx.auth,[READ]);
 if(!await grant(env,ctx.props,ctx.auth,READ))return fail(401);
 if(!await limited(env,'owner:'+OWNER,30,deadline))return fail(429);
 const handler=createMcpHandler(()=>server(env,ctx,deadline),{allowedHostnames:[new URL(ORIGIN).hostname],allowedOriginHostnames:[new URL(ORIGIN).hostname],corsOptions:false});
 // The URL origin is checked before OAuth; canonicalize the internal request Host for the SDK.
 const headers=new Headers(req.headers);headers.set('host',new URL(ORIGIN).hostname);return handler(new Request(req,{headers}),env,ctx);
}};
const hmacKey=env=>crypto.subtle.importKey('raw',bytes(env.KANTENT_CHALLENGE_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
async function sessionChallenge(env,kind,challenge,context,deadline){
 if(!live(deadline))throw Error('deadline');
 const issued_ms=Date.now();const envelope={id:token(),kind,origin:ORIGIN,rpId:new URL(ORIGIN).hostname,challenge,context,issued_ms,expires_ms:issued_ms+300000};
 const data=b64(new TextEncoder().encode(JSON.stringify(envelope)));
 const sig=b64(new Uint8Array(await crypto.subtle.sign('HMAC',await hmacKey(env),new TextEncoder().encode(data))));
 if(!live(deadline))throw Error('deadline');return data+'.'+sig;
}
async function getChallenge(env,signed,kind,deadline){
 if(!live(deadline)||typeof signed!=='string'||signed.length>12000)return null;
 const parts=signed.split('.');if(parts.length!==2||!parts[0]||!/^[A-Za-z0-9_-]{43}$/.test(parts[1]))return null;
 if(!await crypto.subtle.verify('HMAC',await hmacKey(env),bytes(parts[1]),new TextEncoder().encode(parts[0])))return null;
 const c=JSON.parse(new TextDecoder().decode(bytes(parts[0])));
 if(!live(deadline)||c.kind!==kind||c.origin!==ORIGIN||c.rpId!==new URL(ORIGIN).hostname||!/^[A-Za-z0-9_-]{43}$/.test(c.id)||!Number.isSafeInteger(c.issued_ms)||c.issued_ms>Date.now()||!Number.isSafeInteger(c.expires_ms)||c.expires_ms!==c.issued_ms+300000||c.expires_ms<=Date.now()||!c.context||typeof c.challenge!=='string')return null;
 if(await env.JOBS.prepare('SELECT 1 FROM kantent_owner_challenges WHERE id=?').bind(c.id).first())return null;return c;
}
const pruneChallenges=(env,deadline)=>env.JOBS.prepare(`DELETE FROM kantent_owner_challenges WHERE id IN(SELECT id FROM kantent_owner_challenges WHERE expires_ms<=${nowSql} AND ?>${nowSql} LIMIT 128)`).bind(deadline).run();
const owner=env=>env.JOBS.prepare('SELECT * FROM kantent_owner WHERE id=? AND active=1').bind(OWNER).first();
async function bootstrap(req,env){ const v=req.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(v))return false;const s=await sha(v.slice(7));return env.KANTENT_SETUP==='1'&&s===env.KANTENT_BOOTSTRAP_SHA256&&!await env.JOBS.prepare('SELECT 1 FROM kantent_owner').first() }
async function enrollment(req,env){
 const deadline=deadlineOf(req);if(!live(deadline)||!await bootstrap(req,env))return fail();
 if(endpoint(req)==='/owner/enroll/options'){
 const opts=await generateRegistrationOptions({rpName:'Kantent',rpID:new URL(ORIGIN).hostname,userName:OWNER,userID:new TextEncoder().encode(OWNER),attestationType:'none',authenticatorSelection:{residentKey:'required',userVerification:'required'}});
 return json({id:await sessionChallenge(env,'enroll',opts.challenge,{},deadline),options:opts});}
 const {id,response}=await req.json(),c=await getChallenge(env,id,'enroll',deadline);if(!c)return fail();
 const v=await verifyRegistrationResponse({response,expectedChallenge:c.challenge,expectedOrigin:ORIGIN,expectedRPID:new URL(ORIGIN).hostname,requireUserVerification:true});if(!v.verified||!v.registrationInfo)return fail();const k=v.registrationInfo.credential;
 if(!live(deadline))return fail(408);
 const res=await env.JOBS.batch([env.JOBS.prepare(`INSERT INTO kantent_owner(id,credential_id,public_key,counter) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM kantent_owner_challenges WHERE id=?) AND NOT EXISTS(SELECT 1 FROM kantent_owner) AND ?>${nowSql} AND ?>${nowSql}`).bind(OWNER,k.id,b64(k.publicKey),k.counter,c.id,c.expires_ms,deadline),env.JOBS.prepare('INSERT INTO kantent_owner_challenges(id,kind,expires_ms) SELECT ?,?,? WHERE changes()=1').bind(c.id,c.kind,c.expires_ms)]);
 if(res[0].meta.changes!==1||res[1].meta.changes!==1)return fail();return json({enrolled:true});
}
async function ownerAuthOptions(env,kind,context,deadline){const o=await owner(env);if(!o||!live(deadline))return fail();if(kind==='consent'||kind==='dcr-window'||kind==='exact-approval')context={...context,epoch:o.consent_epoch};const opts=await generateAuthenticationOptions({rpID:new URL(ORIGIN).hostname,allowCredentials:[],userVerification:'required'});return json({id:await sessionChallenge(env,kind,opts.challenge,context,deadline),options:opts,consent:context})}
async function verifyOwner(env,c,response,deadline){const o=await owner(env);if(!o||!live(deadline))return false;const epoch=['consent','dcr-window','exact-approval'].includes(c.kind)?c.context.epoch:null;if(epoch!==null&&(!Number.isSafeInteger(epoch)||epoch!==o.consent_epoch))return false;const v=await verifyAuthenticationResponse({response,expectedChallenge:c.challenge,expectedOrigin:ORIGIN,expectedRPID:new URL(ORIGIN).hostname,credential:{id:o.credential_id,publicKey:bytes(o.public_key),counter:o.counter},requireUserVerification:true});if(!v.verified)return false;
 // Atomic challenge consumption + counter CAS: only one consent may win.
 if(!live(deadline))return false;await pruneChallenges(env,deadline);
 const result=await env.JOBS.batch([env.JOBS.prepare(`INSERT INTO kantent_owner_challenges(id,kind,expires_ms) SELECT ?,?,? WHERE ?>${nowSql} AND ?>${nowSql} AND EXISTS(SELECT 1 FROM kantent_owner WHERE id=? AND counter=? AND active=1 AND (? IS NULL OR consent_epoch=?)) ON CONFLICT(id) DO NOTHING`).bind(c.id,c.kind==='exact-approval'?'consent':c.kind,c.expires_ms,c.expires_ms,deadline,OWNER,o.counter,epoch,epoch),env.JOBS.prepare(`UPDATE kantent_owner SET counter=? WHERE id=? AND counter=? AND changes()=1 AND ?>${nowSql}`).bind(v.authenticationInfo.newCounter,OWNER,o.counter,deadline)]);
 return result[0].meta.changes===1&&result[1].meta.changes===1&&await limited(env,'owner-mfa:'+OWNER,30,deadline)}
function clientAllowed(r,env){return !!redirectKind(r.redirectUri)&&r.resource===RESOURCE&&r.codeChallengeMethod==='S256'&&typeof r.codeChallenge==='string'&&/^[A-Za-z0-9_-]{43}$/.test(r.codeChallenge)&&validState(r.state)&&r.scope.length>0&&new Set(r.scope).size===r.scope.length&&r.scope.includes(READ)&&r.scope.every(s=>supportedScopes(env).includes(s))}
const pruneGrants=(env,now,deadline)=>env.JOBS.prepare(`DELETE FROM kantent_owner_grants WHERE owner=? AND (CASE WHEN revoked_ms IS NOT NULL THEN revoked_ms ELSE expires_ms END)<? AND ?>${nowSql}`).bind(OWNER,now-7*86400000,deadline).run();
const defaultHandler={async fetch(req,env){
 const deadline=deadlineOf(req);if(!live(deadline))return fail(408);
 if(req.method==='POST'&&req.headers.get('origin')!==ORIGIN)return fail();
 const path=endpoint(req);
 if(req.method==='GET'&&path==='/owner.js')return new Response(ownerJs,{headers:{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(req.method==='GET'&&path==='/owner/enroll'&&env.KANTENT_SETUP==='1')return page('enroll');
 if(req.method==='GET'&&(path==='/owner/revoke'||path==='/owner/connections'))return page('connections');
 // The ticket is created only by a fixed backend adapter for an independently
 // verified exact candidate. No tool/client can create or confirm it by boolean.
 if(req.method==='GET'&&path==='/owner/exact-approval'&&env.KANTENT_CURRENT_STAGE==='1')return page('exact-approval');
 if((path==='/owner/exact-approval/presentation'||path==='/owner/exact-approval/media')&&req.method==='POST'){
  if(req.headers.get('Origin')!==ORIGIN||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return fail(403);
  const b=await req.json(),media=path.endsWith('/media');if(!b||Object.keys(b).sort().join(',')!==(media?'requestId,slot':'requestId'))return fail();
  const p=await pendingOwnerExactApproval(env,b.requestId,deadline);if(!p)return fail(404);
  if(media)return exactReviewBytes(env,p,b.slot,deadline,pendingOwnerExactApproval);
  const e=reviewEnvelope(p.display_json);return json({requestDigest:p.request_digest,capability:p.capability,display:e.display,items:reviewPublic(e)});
 }
 if(path==='/owner/exact-approval/options'&&req.method==='POST'){
  const input=await req.json();if(!input||Object.keys(input).join(',')!=='requestId')return fail();
  const pending=await pendingOwnerExactApproval(env,input.requestId,deadline);if(!pending)return fail(404);if(!await deliveryComplete(env,pending))return fail(409);
  const out=await ownerAuthOptions(env,'exact-approval',{requestId:pending.request_id,requestDigest:pending.request_digest,epoch:pending.epoch},deadline);
  if(!out.ok)return out;const options=await out.json();
  if(options.consent?.epoch!==pending.epoch)return fail();
  return json({...options,proposal:{capability:pending.capability,actionDigest:pending.action_digest,evidenceDigest:pending.evidence_digest,snapshotDigest:pending.snapshot_digest,sourceRevision:pending.release_digest,requestDigest:pending.request_digest,display:reviewEnvelope(pending.display_json).display}});
 }
 if(path==='/owner/exact-approval/finish'&&req.method==='POST'){
  const {id,response}=await req.json(),c=await getChallenge(env,id,'exact-approval',deadline);if(!c)return fail();
  const pending=await pendingOwnerExactApproval(env,c.context.requestId,deadline);
  if(!pending||pending.request_digest!==c.context.requestDigest||pending.epoch!==c.context.epoch||!await verifyOwner(env,c,response,deadline))return fail();
  const proof=await confirmOwnerExactApproval(env,{...c.context,challengeId:c.id},deadline);
  if(!proof)return fail(409);
  return json({confirmed:true,requestDigest:proof.request_digest,confirmedMs:proof.confirmed_ms,contentChanged:false,published:false});
 }

 if(path==='/owner/enroll/options'&&req.method==='POST'||path==='/owner/enroll/finish'&&req.method==='POST')return enrollment(req,env);
 // Client registration restricted in advance; only owner bootstrapped exact redirect entries.
 if(path==='/authorize'&&req.method==='GET'){
 const params=new URL(req.url).searchParams;if(!uniqueParams(params)||!validState(params.get('state'))||!redirectKind(params.get('redirect_uri')))return fail();
 const parsed=await env.OAUTH_PROVIDER.parseAuthRequest(req);const r={...parsed,scope:parsed.scope.length?parsed.scope:[READ]};if(!clientAllowed(r,env))return fail();if(!req.headers.get('accept')?.includes('application/json'))return page('consent');const term=params.get('kantent_term');if(!['15m','90d'].includes(term))return fail();const client=await env.OAUTH_PROVIDER.lookupClient(r.clientId);if(!client)return fail();const clientLabel=typeof client.clientName==='string'?client.clientName.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,120):'';return ownerAuthOptions(env,'consent',{request:r,clientId:r.clientId,clientLabel,redirectUri:r.redirectUri,scopes:r.scope,term},deadline);}
 if(path==='/owner/consent/finish'&&req.method==='POST'){
 const {id,response}=await req.json(), c=await getChallenge(env,id,'consent',deadline);if(!c)return fail();const {request:r,term}=c.context;if(!['15m','90d'].includes(term))return fail();if(!clientAllowed(r,env)||!await verifyOwner(env,c,response,deadline))return fail();
 const g=token(),created=Date.now();await pruneGrants(env,created,deadline);
 const inserted=await guardedConsentGrantInsert(env.JOBS,{id:g,owner:OWNER,client:r.clientId,redirect:r.redirectUri,resource:RESOURCE,scopeJson:JSON.stringify(r.scope),created,expiry:created+(term==='90d'?90*86400000:900000),deadline,epoch:c.context.epoch});if(inserted.meta.changes!==1)return fail(409);
 if(!live(deadline))return fail(408);const out=await env.OAUTH_PROVIDER.completeAuthorization({request:r,userId:OWNER,metadata:{},scope:r.scope,props:{owner:OWNER,grant:g},revokeExistingGrants:false});if(!live(deadline))return fail(408);return json({redirect:out.redirectTo,grantId:g});}
 if(path==='/owner/connections/options'&&req.method==='POST')return ownerAuthOptions(env,'connections',{},deadline);
 if(path==='/owner/connections/finish'&&req.method==='POST'){
 const {id,response}=await req.json(),c=await getChallenge(env,id,'connections',deadline);if(!c||!await verifyOwner(env,c,response,deadline))return fail();
 const now=Date.now();await pruneGrants(env,now,deadline);const rows=await env.JOBS.prepare(`SELECT g.id,g.client_id,g.redirect_uri,g.scope_json,g.created_ms,g.expires_ms,g.revoked_ms FROM kantent_owner_grants g JOIN kantent_owner o ON o.id=g.owner WHERE g.owner=? AND o.active=1 AND ?>${nowSql} ORDER BY g.created_ms DESC,g.id LIMIT 100`).bind(OWNER,deadline).all();
 if(!live(deadline))return fail(408);const o=await owner(env);if(!o||!live(deadline))return fail(408);return json({registrationUntilMs:o.dcr_until_ms> Date.now()?o.dcr_until_ms:0,connections:rows.results.map(r=>({grantId:r.id,clientId:r.client_id,redirectUri:r.redirect_uri,scopes:JSON.parse(r.scope_json),createdMs:r.created_ms,expiresMs:r.expires_ms,status:r.revoked_ms!==null?'revoked':r.expires_ms<=now?'expired':'active'}))});}
 if(path==='/owner/registration/options'&&req.method==='POST'){
 const {action}=await req.json();if(!['open','close'].includes(action))return fail();return ownerAuthOptions(env,'dcr-window',{action},deadline);}
 if(path==='/owner/registration/finish'&&req.method==='POST'){
 const {id,response}=await req.json(),c=await getChallenge(env,id,'dcr-window',deadline);if(!c||!['open','close'].includes(c.context.action)||!await verifyOwner(env,c,response,deadline))return fail();
 const window=c.context.action==='open'?DCR_WINDOW_MS:0;
 const updated=await env.JOBS.prepare(`UPDATE kantent_owner SET dcr_until_ms=CASE WHEN ?>0 THEN ${nowSql}+? ELSE 0 END WHERE id=? AND active=1 AND consent_epoch=? AND ?>${nowSql} RETURNING dcr_until_ms`).bind(window,window,OWNER,c.context.epoch,deadline).first();
 if(!updated||!live(deadline))return fail(409);return json({registrationUntilMs:updated.dcr_until_ms});}
 if(path==='/owner/revoke/options'&&req.method==='POST'){
 const {grantId}=await req.json();if(typeof grantId!=='string'||(grantId!=='all'&&!/^[A-Za-z0-9_-]{43}$/.test(grantId)))return fail();return ownerAuthOptions(env,'revoke',{grantId},deadline);}
 if(path==='/owner/revoke/finish'&&req.method==='POST'){
 const {id,response}=await req.json(),c=await getChallenge(env,id,'revoke',deadline);if(!c||!await verifyOwner(env,c,response,deadline))return fail();const g=c.context.grantId;
 if(g==='all'){if(!await revokeAllGrants(env.JOBS,OWNER,deadline))return fail(408)}
 else await env.JOBS.prepare(`UPDATE kantent_owner_grants SET revoked_ms=? WHERE owner=? AND id=? AND revoked_ms IS NULL AND ?>${nowSql} AND EXISTS(SELECT 1 FROM kantent_owner WHERE id=? AND active=1)`).bind(Date.now(),OWNER,g,deadline,OWNER).run();
 if(!live(deadline))return fail(408);return json({revoked:true});}
 return fail(404);
}};
const providerFor=(env,deadline,mark=()=>{})=>new OAuthProvider({
 apiRoute:RESOURCE,apiHandler,defaultHandler,authorizeEndpoint:ORIGIN+'/authorize',tokenEndpoint:ORIGIN+'/oauth/token',
 clientRegistrationEndpoint:ORIGIN+'/oauth/register',clientRegistrationTTL:90*86400,
 clientRegistrationCallback:async({clientMetadata:m})=>{
  const rejection=publicRegistrationRejection(m);if(rejection){mark(rejection);return {code:'invalid_client_metadata',description:'Registration refused'}}
  if(!await registrationOpen(env,deadline)){mark('window_closed_at_callback');return {code:'invalid_client_metadata',description:'Registration closed',status:403}}
  if(!await limited(env,'dcr:global',20,deadline,1440,true)){mark('rate_or_window_rejected');return {code:'temporarily_unavailable',description:'Registration temporarily unavailable',status:429}}mark('callback_admitted');
 },
 accessTokenTTL:900,refreshTokenTTL:90*86400,scopesSupported:supportedScopes(env),requiredScopes:[READ],
 resourceMetadata:{resource:RESOURCE,authorization_servers:[ORIGIN]},allowTokenExchangeGrant:false,clientIdMetadataDocumentEnabled:false,
 tokenExchangeCallback:async(o)=>{
  if(!live(deadline)||o.userId!==OWNER||o.subjectClientId!==o.clientId||o.resource!==RESOURCE||!o.requestedScope.includes(READ)||!o.requestedScope.every(s=>supportedScopes(o.env).includes(s)))throw new OAuthError('invalid_grant',{description:'Grant denied'});
  for(const scope of o.requestedScope)if(!await oauthGrant(o.env,o.props,o.clientId,scope))throw new OAuthError('invalid_grant',{description:'Grant denied'});
  const r=await oauthGrant(o.env,o.props,o.clientId,READ);
  if(!r)throw new OAuthError('invalid_grant',{description:'Grant denied'});
  const remaining=Math.floor((r.expires_ms-Date.now())/1000);
  if(remaining<60||!live(deadline))throw new OAuthError('invalid_request',{description:'Grant unavailable; authorize again'});
  if(o.grantType===GrantType.AUTHORIZATION_CODE){
   // OAuthProvider calls us only after validating the code, PKCE, resource,
   // client and redirect. Atomic D1 reservation prevents concurrent KV mint.
   const used=await redeemAuthorizationGrant(o.env.JOBS,{owner:OWNER,resource:RESOURCE,grant:o.props.grant,client:o.clientId,deadline,scope:READ});
   // invalid_grant would make the provider revoke the winner's KV grant.
   if(used.meta.changes!==1||!live(deadline))throw new OAuthError('invalid_request',{description:'Authorization code no longer available; authorize again'});
  }else if(o.grantType!==GrantType.REFRESH_TOKEN||r.redeemed_ms===null)throw new OAuthError('invalid_grant',{description:'Grant denied'});
  const ttl=Math.floor((r.expires_ms-Date.now())/1000);if(ttl<60||!live(deadline))throw new OAuthError('invalid_request',{description:'Grant unavailable; authorize again'});
  return {accessTokenTTL:Math.min(900,ttl),refreshTokenTTL:ttl<=900?0:ttl};
 }
});
export default {async scheduled(event,env){
 const now=new Date(event.scheduledTime);
 const results=await Promise.allSettled([dailyDesk(env,now),syncShopProductTasks(env,now)]);
 for(const result of results)if(result.status==="rejected")throw result.reason;
},async fetch(request,env,ctx){
 let reason=null,record=false,laneKind=null;
 const mark=r=>{reason=r};
 try{
  const deadline=Date.now()+10000;if(!validConfig(env))return fail(503);
  const url=new URL(request.url);if(url.origin!==ORIGIN||url.search.length>8192||request.url.length>10000)return fail();
  if(url.pathname.startsWith('/internal/studio/'))return await renderStore(request,env);
  if(url.pathname==='/internal/preview-runner')return lifecycleEnabled(env)?handlePreviewRunner(request,env,deadline):fail(404);
  const origin=request.headers.get('origin'),foreign=!!origin&&origin!==ORIGIN;
  laneKind=diagnosticRoute(url,request.method,foreign);
  // Owner and resource origin policy is unchanged. For specifically audited
  // rejected requests, run only the normal edge limit first; still deny them.
  if(foreign&&!laneKind)return fail();
  const ip=request.headers.get('cf-connecting-ip');if(!ip)return fail(503);
  const lane=isPublicationMediaPath(url.pathname)?'publication-media':url.pathname==='/mcp'?'mcp':url.pathname==='/oauth/register'?'dcr':'auth';
  const limitedResult=await env.KANTENT_RATE.limit({key:await sha(lane+':'+ip)});if(!limitedResult.success)return fail(429);
  if(isPublicationMediaPath(url.pathname))return servePublicationMedia(request,env);
  // A registration already needs the authoritative D1 window read. Do not
  // block discovery/preflight/resource denials on diagnostic IO.
  const window=laneKind==='register'&&!foreign?await diagnosticWindow(env.JOBS,deadline).catch(()=>null):null;
  record=laneKind==='register'&&!foreign?window?.diagnostic_open===1:!!laneKind;
  if(foreign){mark(laneKind+'_origin_rejected');return fail()}
  if(laneKind==='register'&&!window?.registration_open){mark('window_closed');return fail()}
  let boundedRequest;
  try{boundedRequest=await bounded(request)}catch(e){
   if(laneKind==='register')mark(e.message==='body_timeout'?'body_timeout':e.message==='body_too_large'?'body_too_large':'body_read_failed');throw e;
  }
  if(laneKind==='register'&&boundedRequest.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')mark('body_type_rejected');
  if(url.pathname==='/oauth/token'&&request.method==='POST'){
   const form=new URLSearchParams(await boundedRequest.clone().text());
   if(!boundedRequest.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')||!uniqueParams(form)||(form.get('grant_type')==='authorization_code'&&!redirectKind(form.get('redirect_uri'))))return fail(400);
  }
  if(Date.now()>=deadline){mark('deadline');return fail(408)}
  const headers=new Headers(boundedRequest.headers);headers.set('x-kantent-deadline-ms',String(deadline));
  const response=await providerFor(env,deadline,mark).fetch(new Request(boundedRequest,{headers}),env,ctx);
  if(laneKind==='register'){
   if(response.status===201)mark('registered');else if(reason==='callback_admitted')mark('provider_rejected_after_callback');else if(!reason)mark('provider_rejected_before_callback');
  }else if(laneKind==='preflight')mark(response.ok?'preflight_ok':'preflight_rejected');
  else if(laneKind==='discovery')mark(response.ok?'discovery_ok':'discovery_rejected');
  // OAuthProvider 1.5.0 exposes all library-supported auth methods by
  // default. This application only registers public clients; advertise the
  // actual supported method, so hosts do not select a prohibited secret mode.
  if(url.pathname==='/.well-known/oauth-authorization-server'&&request.method==='GET'&&response.ok){
   const metadata=await response.json();const truthfulHeaders=new Headers(response.headers);truthfulHeaders.delete('Content-Length');
   return new Response(JSON.stringify({...metadata,token_endpoint_auth_methods_supported:['none']}),{status:response.status,headers:truthfulHeaders});
  }
  return response;
 }catch{if(!reason||reason==='callback_admitted')mark('worker_error');return fail(400)}
 finally{
  // No request delay or raw telemetry; a diagnostic failure never changes the
  // OAuth decision. At most one capped minute bucket per admitted edge request.
  if(record&&reason)ctx.waitUntil(recordDcrDiagnostic(env.JOBS,reason).catch(()=>{}));
 }
}};
