// Owner confirmation infrastructure. Only a trusted private native candidate
// may create a proposal; no client assertion can create or consume proof.
import {reviewRows,reviewEnvelope,allDeliveredSql} from './owner-review-media.mjs';
import {CAPABILITIES,lifecycleDigest} from '../../../scripts/cloud-lifecycle-registry.mjs';
import {hashBytes} from '../../private-executor/canonical-snapshot-contract.mjs';
const origin='https://kantent-cloud.hsk-ai-shop.workers.dev',resource=origin+'/mcp',OWNER='kantent_owner';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),T=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const now="CAST(unixepoch('subsec')*1000 AS INTEGER)",enc=new TextEncoder();
const proofTable='kantent_owner_exact_approvals';
const gateNames=new Map([
 ['approve_video_package','final-platform-package-v1'],['approve_expert_video_package','final-expert-platform-package-v1'],
 ['approve_voice_profile','reviewed-voice-profile-v1'],['approve_voice_model_for_sample','exact-voice-model-candidate-v1'],
 ['record_expert_voice_choice','exact-expert-voice-candidate-v1'],['authorize_expert_voice_sample','exact-expert-sample-candidate-v1'],
 ['approve_expert_voice_sample','reviewed-expert-sample-v1'],['promote_cta_pattern','verified-cta-pattern-readback-v1']
]);
const guarded=`EXISTS(SELECT 1 FROM kantent_owner o JOIN kantent_owner_grants g ON g.owner=o.id
 WHERE o.id=${proofTable}.owner AND o.active=1 AND o.consent_epoch=${proofTable}.epoch AND g.id=${proofTable}.grant_id AND g.client_id=${proofTable}.grant_client
 AND g.resource=${proofTable}.grant_resource AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL AND g.expires_ms>${now}
 AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage')) AND EXISTS(SELECT 1 FROM kantent_canonical_heads h WHERE h.owner=${proofTable}.owner
 AND h.source_revision=${proofTable}.release_digest AND h.snapshot_digest=${proofTable}.snapshot_digest)`;
const ownerGuard=`EXISTS(SELECT 1 FROM kantent_owner o JOIN kantent_owner_grants g ON g.owner=o.id
 WHERE o.id=? AND o.active=1 AND o.consent_epoch=? AND g.id=? AND g.client_id=? AND g.resource=?
 AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL AND g.expires_ms>${now} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage'))
 AND EXISTS(SELECT 1 FROM kantent_canonical_heads h WHERE h.owner=? AND h.source_revision=? AND h.snapshot_digest=?)`;
function context(a){
 if(a?.verifiedOwner!==true||a.ownerId!==OWNER||!Number.isSafeInteger(a.epoch)||a.epoch<0||!a.oauth||
 !a.oauth.scopes?.includes('kantent.manage')||a.oauth.resource!==resource||typeof a.oauth.grantId!=='string'||typeof a.oauth.clientId!=='string'||!Number.isSafeInteger(a.oauth.expiresMs)||!Number.isSafeInteger(a.oauth.deadlineMs))throw Error('exact_approval_owner_required');
 return a.oauth;
}
function safeDisplay(value){
 // A verified backend adapter produces exact human review fields. The browser
 // renders text only, not HTML; no provider secrets or raw private URLs.
 if(!Array.isArray(value)||!value.length||value.length>40||value.some(s=>typeof s!=='string'||!s.trim()||s.length>3000||
 /[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s)||/Bearer\s+[A-Za-z0-9._~-]{20,}|X-Amz-Signature|-----BEGIN .*PRIVATE KEY-----|\b(?:file|s3|r2):\/\/|https?:\/\/(?:localhost|127\.|10\.|192\.168\.|169\.254\.|\[?::1)/i.test(s))||JSON.stringify(value).length>12000)throw Error('exact_approval_display');
 return value;
}
const enabled=env=>env.KANTENT_CURRENT_STAGE==='1'&&H(env.KANTENT_CURRENT_RELEASE_SHA256)&&!!env.JOBS;
function nonce(){return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')}
export async function stageOwnerExactApproval({env,owner,capability,args,snapshotDigest,loadVerifiedCandidate}){
 const a=context(owner);if(!enabled(env)||!H(snapshotDigest)||!plain(args)||typeof loadVerifiedCandidate!=='function'||
 !gateNames.has(capability)||!CAPABILITIES.some(c=>c.canonical&&c.name===capability&&c.gate==='owner-exact-approval')||
 Date.now()>=a.deadlineMs||Date.now()>=a.expiresMs)throw Error('exact_approval_unavailable');
 // Never exposed as an MCP tool. A fixed trusted adapter must independently
 // load/validate actual package/sample/readback bytes and exact intended fields.
 const actionDigest=await lifecycleDigest({name:capability,ownerId:OWNER,payload:args});
 const c=await loadVerifiedCandidate({ownerId:OWNER,epoch:owner.epoch,capability,actionDigest,snapshotDigest,sourceRevision:env.KANTENT_CURRENT_RELEASE_SHA256});
 if(!plain(c)||c.kind!==gateNames.get(capability)||c.ownerId!==OWNER||c.epoch!==owner.epoch||c.actionDigest!==actionDigest||
 c.snapshotDigest!==snapshotDigest||c.sourceRevision!==env.KANTENT_CURRENT_RELEASE_SHA256||!H(c.evidenceDigest))throw Error('exact_candidate_unverified');
 const items=reviewRows(c.presentation);
 if(capability.endsWith('video_package')&&(c.technicalVerdict!=='PASS'||(c.visualVerdict!=='PASS'&&!(c.visualVerdict==='AWAITING_OWNER_REVIEW'&&items.some(f=>f.role==='video')&&items.some(f=>f.role==='captions')))||c.publicationAuthorized!==false))throw Error('exact_package_not_ready');
 const display=safeDisplay(c.display);let requestId=nonce(),expiresMs=Math.min(a.expiresMs,Date.now()+900000);
 const proposal={version:1,capability,actionDigest,evidenceDigest:c.evidenceDigest,snapshotDigest,sourceRevision:c.sourceRevision,display,...(items.length?{items}:{})};
 const requestDigest=await hashBytes(enc.encode(JSON.stringify(proposal)));
 // After interruption between D1 insert and DO persistence, return the same
 // still-active exact ticket, never mint another equivalent proposal.
 const prior=await env.JOBS.prepare(`SELECT request_id,expires_ms FROM ${proofTable} WHERE owner=? AND epoch=? AND grant_id=? AND grant_client=? AND grant_resource=? AND release_digest=? AND snapshot_digest=? AND capability=? AND action_digest=? AND evidence_digest=? AND request_digest=? AND consumed_job_digest IS NULL AND consumed_ms IS NULL AND expires_ms>${now} AND ?>${now} AND ?>${now} AND ${guarded} ORDER BY expires_ms DESC LIMIT 1`).bind(OWNER,owner.epoch,a.grantId,a.clientId,resource,c.sourceRevision,snapshotDigest,capability,actionDigest,c.evidenceDigest,requestDigest,a.deadlineMs,a.expiresMs).first();
 if(prior){requestId=prior.request_id;expiresMs=prior.expires_ms;}else{
 const row=await env.JOBS.prepare(`INSERT INTO ${proofTable}(request_id,owner,epoch,grant_id,grant_client,grant_resource,release_digest,snapshot_digest,capability,action_digest,evidence_digest,request_digest,display_json,expires_ms)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ?>${now} AND ?>${now} AND ${ownerGuard}`).bind(requestId,OWNER,owner.epoch,a.grantId,a.clientId,resource,c.sourceRevision,snapshotDigest,capability,actionDigest,c.evidenceDigest,requestDigest,JSON.stringify(items.length?{version:1,display,items}:display),expiresMs,a.deadlineMs,expiresMs,OWNER,owner.epoch,a.grantId,a.clientId,resource,OWNER,c.sourceRevision,snapshotDigest).run();
 if(row.meta.changes!==1)throw Error('exact_approval_denied');}
 // URL fragment avoids logging a private ticket in the HTTP request URL.
 const url=origin+'/owner/exact-approval#'+requestId;
 return{state:'owner-confirmation-required',requestId,requestDigest,url,expiresMs,elicitation:{mode:'url',elicitationId:requestId,message:'Review the exact candidate and confirm once with your existing Kantent Passkey. This records proof only.',url}};
}
export async function pendingOwnerExactApproval(env,requestId,deadline){
 if(!enabled(env)||!T(requestId))return null;
 return await env.JOBS.prepare(`SELECT request_id,owner,grant_id,grant_client,grant_resource,epoch,capability,action_digest,evidence_digest,snapshot_digest,release_digest,request_digest,display_json,expires_ms FROM ${proofTable}
 WHERE request_id=? AND owner=? AND release_digest=? AND confirmed_ms IS NULL AND expires_ms>${now} AND ?>${now} AND ${guarded}`).bind(requestId,OWNER,env.KANTENT_CURRENT_RELEASE_SHA256,deadline).first();
}
// Called only AFTER existing WebAuthn assertion/one-use challenge verification.
export async function confirmOwnerExactApproval(env,{requestId,requestDigest,epoch,challengeId},deadline){
 if(!enabled(env)||!T(requestId)||!H(requestDigest)||!Number.isSafeInteger(epoch)||!T(challengeId))return null;
 const pending=await pendingOwnerExactApproval(env,requestId,deadline);if(!pending)return null;
 const check=reviewEnvelope(pending.display_json).items.length?' AND '+allDeliveredSql:'';
 return await env.JOBS.prepare(`UPDATE ${proofTable} SET confirmed_ms=${now},confirmed_challenge_id=? WHERE request_id=? AND request_digest=? AND epoch=? AND owner=? AND release_digest=?
 AND confirmed_ms IS NULL AND expires_ms>${now} AND ?>${now} AND EXISTS(SELECT 1 FROM kantent_owner_challenges WHERE id=? AND kind='consent' AND expires_ms>${now}) AND ${guarded}${check} RETURNING request_digest,confirmed_ms`).bind(challengeId,requestId,requestDigest,epoch,OWNER,env.KANTENT_CURRENT_RELEASE_SHA256,deadline,challengeId).first();
}
// Query-only proof for the future authoritative original approval commit. The
// real native approval still must join this exact row in its D1 CAS; merely
// reading a confirmed proof never mutates content or authorizes publication.
export async function verifiedOwnerExactApproval({env,owner,requestId,capability,args,snapshotDigest,evidenceDigest}){
 const a=context(owner);if(!enabled(env)||!T(requestId)||!H(snapshotDigest)||!H(evidenceDigest))return null;
 const actionDigest=await lifecycleDigest({name:capability,ownerId:OWNER,payload:args});
 return await env.JOBS.prepare(`SELECT request_digest,confirmed_ms FROM ${proofTable} WHERE request_id=? AND owner=? AND epoch=? AND grant_id=? AND grant_client=? AND grant_resource=? AND release_digest=?
 AND capability=? AND action_digest=? AND snapshot_digest=? AND evidence_digest=? AND confirmed_ms IS NOT NULL AND consumed_job_digest IS NULL AND consumed_ms IS NULL AND expires_ms>${now} AND ?>${now} AND ?>${now} AND ${guarded}`)
 .bind(requestId,OWNER,owner.epoch,a.grantId,a.clientId,resource,env.KANTENT_CURRENT_RELEASE_SHA256,capability,actionDigest,snapshotDigest,evidenceDigest,a.deadlineMs,a.expiresMs).first();
}
