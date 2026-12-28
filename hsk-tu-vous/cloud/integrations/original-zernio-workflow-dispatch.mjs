// No general GitHub proxy. Only the established owner workflow on main. New
// private Cloud previews cannot pass the trusted original artifact-plan gate.
import {hashBytes} from '../private-executor/canonical-snapshot-contract.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
const REPO='akbarholturaev11-lang/Kantent',BASE='https://api.github.com',WORKFLOW='zernio-approved-publish.yml';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),fail=()=>{throw Error('original_publication_dispatch_denied')};
const nowSQL="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const hash=x=>hashBytes(new TextEncoder().encode(JSON.stringify(x)));
const keys=['review_run_id','language','platform','target_account_id','video_sha256','post_sha256','mode','approved_post_json','approval_confirmation'];
const authorityKeys=['ownerId','epoch','jobDigest','snapshotDigest','sourceRevision','scope','fence','actionDigest'];
const publicStatus=state=>({state,publicationDispatched:false,workflowAcknowledged:state==='dispatch-acknowledged',
 needsReconciliation:['dispatch-started','dispatch-outcome-unknown','dispatch-acknowledged'].includes(state),providerPostVerified:false});
async function responseJson(r){
 if(r.status!==200||!r.body||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')??''))fail();
 const reader=r.body.getReader(),buf=new Uint8Array(262144);let n=0;
 try{for(;;){const x=await reader.read();if(x.done)break;if(n+x.value.byteLength>buf.length){await reader.cancel();fail()}buf.set(x.value,n);n+=x.value.byteLength}}finally{reader.releaseLock()}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n)));
}
function validateActor(a,x){if(!a?.verified||a.ownerId!==x.ownerId||a.epoch!==x.epoch||!a.scopes?.includes('kantent.manage')||!Number.isSafeInteger(a.tokenExpiryMs)||
 !Number.isSafeInteger(a.deadlineMs)||Date.now()>=Math.min(a.tokenExpiryMs,a.deadlineMs)||!a.grantId||!a.clientId||!a.resource)fail()}
export function createOriginalWorkflowDispatchJournal({db,actor}){
 const p=(q,...a)=>db.prepare(q).bind(...a);
 const grant=`EXISTS(SELECT 1 FROM kantent_owner o JOIN kantent_owner_grants g ON g.owner=o.id JOIN kantent_canonical_heads h ON h.owner=o.id
  WHERE o.id=? AND o.active=1 AND o.consent_epoch=? AND g.id=? AND g.client_id=? AND g.resource=? AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL
  AND g.expires_ms>${nowSQL} AND ?>${nowSQL} AND ?>${nowSQL} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage')
  AND h.snapshot_digest=? AND h.source_revision=?)`;
 const ga=x=>[x.ownerId,x.epoch,actor.grantId,actor.clientId,actor.resource,actor.tokenExpiryMs,actor.deadlineMs,x.snapshotDigest,x.sourceRevision];
 return {
  async reserve(plan){
   const a=plan.authority;validateActor(actor,a);
   if(!await p('SELECT 1 ok WHERE '+grant,...ga(a)).first())fail();
   const inserted=await p(`INSERT INTO kantent_zernio_workflow_dispatch(owner,idempotency_key,plan_digest,action_digest,job_digest,snapshot_digest,source_revision,epoch,fence,
    initiating_grant,initiating_client,initiating_resource,reserved_ms,state)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,${nowSQL},'dispatch-started' WHERE ${grant}
    ON CONFLICT(owner,idempotency_key) DO NOTHING RETURNING state`,
    a.ownerId,plan.idempotencyKey,plan.digest,a.actionDigest,a.jobDigest,a.snapshotDigest,a.sourceRevision,a.epoch,a.fence,actor.grantId,actor.clientId,actor.resource,...ga(a)).first();
   if(inserted)return {won:true,state:inserted.state};
   const prior=await p('SELECT state,action_digest FROM kantent_zernio_workflow_dispatch WHERE owner=? AND idempotency_key=? AND '+grant,a.ownerId,plan.idempotencyKey,...ga(a)).first();
   if(!prior||prior.action_digest!==a.actionDigest)fail();
   return {won:false,state:prior.state};
  },
  async finish(plan,state){
   if(!['dispatch-acknowledged','dispatch-outcome-unknown','not-dispatched'].includes(state))fail();
   const a=plan.authority;
   // Even revocation cannot erase the fact that an external request may have
   // been sent. Only the exact reserved job/fence/grant may mark terminal.
   const row=await p(`UPDATE kantent_zernio_workflow_dispatch SET state=?,finished_ms=${nowSQL}
    WHERE owner=? AND idempotency_key=? AND plan_digest=? AND action_digest=? AND job_digest=? AND fence=? AND initiating_grant=? AND state='dispatch-started' RETURNING state`,
    state,a.ownerId,plan.idempotencyKey,plan.digest,a.actionDigest,a.jobDigest,a.fence,actor.grantId).first();
   if(!row)fail();return row.state;
  }
 };
}
// ownerRequest must be a *trusted existing authenticated owner* GitHub request
// adapter, never a caller URL or a new credential. loadVerifiedPlan and
// verifyOwnerDispatchConsent are trusted server callbacks; raw MCP client
// payloads cannot construct a plan or claim owner dispatch consent.
export async function dispatchOriginalZernioWorkflow({authority,actor,loadVerifiedPlan,verifyOwnerDispatchConsent,guard,journal,ownerRequest,enabled=false}={}){
 if(enabled!==true||typeof guard!=='function'||typeof loadVerifiedPlan!=='function'||typeof verifyOwnerDispatchConsent!=='function'||typeof ownerRequest!=='function'||!journal)fail();
 validateActor(actor,authority);
 const authorize=async()=>await guard(authority)===true&&await verifyOwnerDispatchConsent(authority)===true;
 if(!await authorize())fail();
 const plan=await loadVerifiedPlan(authority);
 if(!plan||!H(plan.digest))fail();
 const {digest,...v}=plan;
 if(await hash(v)!==digest||v.version!==1||v.workflow!==WORKFLOW||v.ref!=='main'||!/^hsk-[a-f0-9]{56}$/.test(v.idempotencyKey??'')||
  !/^[a-f0-9]{40}$/.test(v.sourceCommit??'')||!v.authority||Object.keys(v.authority).sort().join('|')!==[...authorityKeys].sort().join('|')||
  authorityKeys.some(k=>v.authority[k]!==authority[k])||!v.inputs||Object.keys(v.inputs).sort().join('|')!==[...keys].sort().join('|')||
  keys.some(k=>typeof v.inputs[k]!=='string')||!/^\d{7,16}$/.test(v.inputs.review_run_id)||!H(v.inputs.video_sha256)||!H(v.inputs.post_sha256)||
  await lifecycleDigest({name:'schedule_approved_publication',ownerId:authority.ownerId,payload:v.inputs})!==authority.actionDigest)fail();
 // Verify existing credential really acts as repository owner and that the
 // reviewed source is the established successful main workflow, not caller fact.
 const request=(endpoint,method='GET',body)=>ownerRequest(BASE+endpoint,{method,redirect:'manual',...(body===undefined?{}:{body}),signal:AbortSignal.timeout(10000)});
 if((await responseJson(await request('/user'))).login!=='akbarholturaev11-lang')fail();
 const run=await responseJson(await request('/repos/'+REPO+'/actions/runs/'+v.inputs.review_run_id));
 if(run.repository?.full_name!==REPO||String(run.id)!==v.inputs.review_run_id||run.path!=='.github/workflows/video-review.yml'||
 run.head_branch!=='main'||!['workflow_dispatch','schedule'].includes(run.event)||run.conclusion!=='success'||run.head_sha!==v.sourceCommit)fail();
 if(!await authorize())fail();
 const reservation=await journal.reserve(plan);
 if(!reservation.won)return publicStatus(reservation.state);
 if(!await authorize()){await journal.finish(plan,'not-dispatched');return publicStatus('not-dispatched')}
 let state='dispatch-outcome-unknown';
 try{
  const r=await request('/repos/'+REPO+'/actions/workflows/'+WORKFLOW+'/dispatches','POST',JSON.stringify({ref:'main',inputs:v.inputs}));
  if(r.status===204)state='dispatch-acknowledged';
 }catch{}
 await journal.finish(plan,state);
 // GitHub dispatch acknowledges a workflow, never provider publication. The
 // original workflow persists actual provider receipt and GET evidence later.
 return publicStatus(state);
}
