import {WEEKLY_EXPERT_APPROVAL,weeklyExpertApprovalJob} from './weekly-expert-contract.mjs';
import {PLAN,batchPlanJobWeb,checkedPlan} from './current-preparation-plan-contract.mjs';
import {STANDALONE} from './standalone-project-contract.mjs';
import {standaloneJobWeb} from './standalone-preview-job.mjs';
import {currentPreviewJobWeb} from './current-preview-worker.mjs';
import {checkedByteStream,verifyStream} from './verified-stream.mjs';
// Private D1/R2 owner snapshot store. No public endpoint or credential export.
import {verifiedSnapshotWeb,hashBytes} from './canonical-snapshot-contract.mjs';
import {normalizeReadArtifact,readArtifacts,validateReadArtifactBytes} from './canonical-media-contract.mjs';
import {CAPABILITIES,lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {verifyControlJob,controlResultContract,controlDeltaContract,currentControlReceipt} from './canonical-control-job.mjs';
const NOW="CAST(unixepoch('subsec')*1000 AS INTEGER)",H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),ID=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(x);
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const RESOURCE='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const MAX=16*1024*1024; // bounded source-operation object; large media uses separate streaming route
const guard=`EXISTS(SELECT 1 FROM kantent_owner o JOIN kantent_owner_grants g ON g.owner=o.id
 WHERE o.id=? AND o.active=1 AND o.consent_epoch=? AND g.id=? AND g.client_id=? AND g.resource=?
 AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL AND g.expires_ms>${NOW}
 AND ?>${NOW} AND ?>${NOW} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value=?))`;
const scoped=(a,scope)=>[a.ownerId,a.epoch,a.grantId,a.clientId,a.resource,a.tokenExpiryMs,a.deadlineMs,scope];
const fail=x=>{throw Error(x)};
export function createCanonicalD1Store({db,bucket,actor,scope,sourceRevision,leaseMs=180000,orphanLimitBytes=128*1024*1024}){
 if(!actor||actor.verified!==true||!ID(actor.ownerId)||!Number.isSafeInteger(actor.epoch)||actor.epoch<0||!ID(actor.grantId)||typeof actor.clientId!=='string'||actor.resource!==RESOURCE||
 !Number.isSafeInteger(actor.tokenExpiryMs)||!Number.isSafeInteger(actor.deadlineMs)||!Array.isArray(actor.scopes)||
 !['kantent.read','kantent.manage'].includes(scope)||!actor.scopes.includes(scope)||!H(sourceRevision)||!Number.isSafeInteger(leaseMs)||leaseMs<1000||leaseMs>600000||!Number.isSafeInteger(orphanLimitBytes)||orphanLimitBytes<1024*1024||orphanLimitBytes>512*1024*1024)fail('store-context');
 const p=(sql,...args)=>db.prepare(sql).bind(...args);
 const root='canonical/private/v1/'+actor.ownerId+'/';
 function key(kind,h){if(!['snapshots','blobs','receipts'].includes(kind)||!H(h))fail('immutable-key');return root+kind+'/'+h}
 function artifactKey(digest,h){if(!H(digest)||!H(h))fail('immutable-qa-key');return root+'read-artifacts/'+digest+'/'+h}
 async function locate(kind,h,n,max=512*1024*1024){let o=await bucket.get(key(kind,h));
  if(!o&&kind==='blobs'){
   const archived=await p(`SELECT a.bytes FROM kantent_canonical_archive_objects a JOIN kantent_canonical_imports i ON i.owner=a.owner AND i.plan_digest=a.plan_digest WHERE a.owner=? AND a.sha=? AND i.state IN ('verified','seeded') AND ${guard} LIMIT 1`,actor.ownerId,h,...scoped(actor,scope)).first();
   if(archived&&(n===undefined||n===archived.bytes))o=await bucket.get('archive/v1/objects/'+h.slice(0,2)+'/'+h);
  }
  if(!o||o.size>max||n!==undefined&&o.size!==n)fail('missing-immutable-object');
  return o;}
 async function get(kind,h,n){const o=await locate(kind,h,n,MAX);const b=new Uint8Array(await o.arrayBuffer());if(await hashBytes(b)!==h)fail('immutable-object-mismatch');return b;}
 async function put(kind,h,b){if(!(b instanceof Uint8Array)||b.length>MAX||await hashBytes(b)!==h)fail('immutable-object-input');
  await bucket.put(key(kind,h),b,{onlyIf:{etagDoesNotMatch:'*'}});await get(kind,h,b.length)}
 async function snapshot(h){const m=JSON.parse(dec.decode(await get('snapshots',h))),v=await verifiedSnapshotWeb(m);
  if(v.digest!==h||v.value.ownerId!==actor.ownerId||v.value.sourceRevision!==sourceRevision)fail('wrong-snapshot');return v.value;}
 function job(j){if(j?.ownerId!==actor.ownerId||j.epoch!==actor.epoch||!H(j.digest)||!H(j.snapshotDigest))fail('job-identity')}
 const exactId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
 // j.exactApproval is the server-bound ticket selector, outside original args.
 // A caller cannot assert approval: admission and the commit trigger both query
 // actual confirmed 0007 proof matching current owner/grant/action/evidence.
 async function binding(j){
  // The pre-existing private preview is a typed internal job, not a canonical
  // tool name. Bind it to the actual stored snapshot and recompute its digest.
  if(j.tag===PLAN){
   if(scope!=='kantent.manage'||j.name!==PLAN||j.args!==undefined||j.exactApproval!==undefined||j.sourceRevision!==sourceRevision)fail('plan-job-capability');
   const expected=await batchPlanJobWeb({manifest:await snapshot(j.snapshotDigest),epoch:actor.epoch,request:j.request,selectionAtMs:j.selectionAtMs});
   if(JSON.stringify(expected)!==JSON.stringify(j))fail('plan-action-digest');
   return{name:PLAN,requestId:null,actionDigest:null,evidenceDigest:null};
  }
  if(j.tag===STANDALONE){
   if(scope!=='kantent.manage'||j.name!==undefined||j.args!==undefined||j.exactApproval!==undefined||j.sourceRevision!==sourceRevision)fail('standalone-job-capability');
   const expected=await standaloneJobWeb({manifest:await snapshot(j.snapshotDigest),epoch:actor.epoch,project:j.project});
   if(JSON.stringify(expected)!==JSON.stringify(j))fail('standalone-action-digest');
   return{name:STANDALONE,requestId:null,actionDigest:null,evidenceDigest:null};
  }
  if(j.tag==='current-preview-v1'){
   if(scope!=='kantent.manage'||j.name!==undefined||j.args!==undefined||j.exactApproval!==undefined||j.sourceRevision!==sourceRevision)fail('preview-job-capability');
   const expected=await currentPreviewJobWeb({manifest:await snapshot(j.snapshotDigest),epoch:actor.epoch,id:j.id,language:j.language});
   if(expected.digest!==j.digest||expected.sharedAssetsManifestSha256!==j.sharedAssetsManifestSha256)fail('preview-action-digest');
   return {name:'current-preview-v1',requestId:null,actionDigest:null,evidenceDigest:null};
  }
  if(j.name===WEEKLY_EXPERT_APPROVAL){
   if(scope!=='kantent.manage'||j.exactApproval!==undefined||!object(j.args))fail('weekly-expert-scope');
   const expected=await weeklyExpertApprovalJob({manifest:await snapshot(j.snapshotDigest),epoch:actor.epoch,...j.args});
   if(JSON.stringify(expected)!==JSON.stringify(j))fail('weekly-expert-action');
   const standing=await p(`SELECT * FROM kantent_weekly_expert_job_authorizations WHERE owner=? AND job_digest=? AND epoch=? AND source_revision=? AND source_snapshot=?
    AND grant_id=? AND grant_client=? AND grant_resource=? AND expires_ms>${NOW} AND ${guard}`,actor.ownerId,j.digest,actor.epoch,sourceRevision,j.snapshotDigest,actor.grantId,actor.clientId,actor.resource,...scoped(actor,scope)).first();
   if(!standing)fail('weekly-expert-standing-not-verified');
   return {name:j.name,requestId:null,actionDigest:null,evidenceDigest:null,standing};
  }
  if(j.name==='ai_control'){await verifyControlJob(j,await snapshot(j.snapshotDigest),scope);return {name:j.name,requestId:null,actionDigest:null,evidenceDigest:null};}
  const cap=CAPABILITIES.find(c=>c.canonical&&c.name===j.name);if(!cap||!object(j.args)||scope!==(cap.effect==='write'?'kantent.manage':'kantent.read'))fail('job-capability');
  const actionDigest=await lifecycleDigest({name:j.name,ownerId:j.ownerId,payload:j.args});
  if(await hashBytes(enc.encode(JSON.stringify({toolDigest:actionDigest,snapshotDigest:j.snapshotDigest,sourceRevision,epoch:j.epoch})))!==j.digest)fail('exact-action-digest');
  if(cap.gate!=='owner-exact-approval'){
   if(j.exactApproval!==undefined)fail('unexpected-exact-approval');
   return {name:j.name,requestId:null,actionDigest:null,evidenceDigest:null};
  }
  const a=j.exactApproval;
  if(scope!=='kantent.manage'||!object(j.args)||!object(a)||Object.keys(a).sort().join(',')!=='evidenceDigest,requestId'||!exactId(a.requestId)||!H(a.evidenceDigest))fail('exact-approval-required');
  return {name:j.name,requestId:a.requestId,actionDigest,evidenceDigest:a.evidenceDigest};
 }
 const sameBinding=(row,b)=>row.tool_name===b.name&&row.approval_request_id===b.requestId&&row.approval_action_digest===b.actionDigest&&row.approval_evidence_digest===b.evidenceDigest;
 const proofGuard=`EXISTS(SELECT 1 FROM kantent_owner_exact_approvals x WHERE x.request_id=? AND x.owner=? AND x.epoch=? AND x.grant_id=? AND x.grant_client=? AND x.grant_resource=?
  AND x.release_digest=? AND x.snapshot_digest=? AND x.capability=? AND x.action_digest=? AND x.evidence_digest=?
  AND x.confirmed_ms IS NOT NULL AND x.confirmed_challenge_id IS NOT NULL AND x.consumed_job_digest IS NULL AND x.consumed_ms IS NULL AND x.expires_ms>${NOW})`;
 const proofArgs=(j,b)=>[b.requestId,actor.ownerId,actor.epoch,actor.grantId,actor.clientId,actor.resource,sourceRevision,j.snapshotDigest,b.name,b.actionDigest,b.evidenceDigest];

 const auth=(required=scope)=>actor.scopes.includes(required)?p('SELECT 1 ok WHERE '+guard,...scoped(actor,required)).first():null;
 async function activeRead(j,f){job(j);if(scope!=='kantent.read'||j.name!=='inspect_spoken_scene'||!Number.isSafeInteger(f)||f<1)fail('artifact-write-denied');
  return p(`SELECT 1 ok FROM kantent_canonical_jobs task WHERE task.owner=? AND task.digest=? AND task.epoch=? AND task.previous_digest=? AND task.source_revision=? AND task.scope=? AND task.initiating_grant=? AND task.initiating_client=? AND task.initiating_resource=? AND task.fence=? AND task.state='running' AND task.lease_until_ms>${NOW} AND ${guard}
   AND EXISTS(SELECT 1 FROM kantent_canonical_heads h WHERE h.owner=? AND h.snapshot_digest=? AND h.source_revision=?)`,actor.ownerId,j.digest,actor.epoch,j.snapshotDigest,sourceRevision,'kantent.read',actor.grantId,actor.clientId,actor.resource,f,...scoped(actor,'kantent.read'),actor.ownerId,j.snapshotDigest,sourceRevision).first();}
 async function getReadArtifact(digest,e){const o=await bucket.get(artifactKey(digest,e.sha256));if(!o||o.size!==e.bytes||o.size>4*1024*1024)fail('missing-private-qa-artifact');const b=new Uint8Array(await o.arrayBuffer());if(await hashBytes(b)!==e.sha256)fail('private-qa-artifact-mismatch');return validateReadArtifactBytes(e,b)}
 async function snapshotArtifact(h,e){const s=await snapshot(h),ref=s.entries.find(x=>x.path===e.path&&!x.deleted);if(!ref||ref.sha256!==e.sha256||ref.bytes!==e.bytes)fail('artifact-not-in-receipt-snapshot');return validateReadArtifactBytes(e,await get('blobs',e.sha256,e.bytes))}
 async function readReceipt(row,j){const r=JSON.parse(dec.decode(await get('receipts',row.result_sha)));
  if(row.approval_request_id&&(r?.receipt?.exactApproval?.requestId!==row.approval_request_id||r?.receipt?.exactApproval?.actionDigest!==row.approval_action_digest||r?.receipt?.exactApproval?.evidenceDigest!==row.approval_evidence_digest))fail('exact-receipt-mismatch');
  if(r?.state!=='committed'||r.receipt?.jobDigest!==j.digest||r.receipt?.ownerId!==actor.ownerId||r.receipt?.epoch!==actor.epoch||r.receipt?.snapshotDigest!==j.snapshotDigest||r.receipt?.nextDigest!==row.next_digest||!await auth(row.scope))fail('receipt-mismatch');return r}
 async function verifyStoredBlob(h,size){const o=await locate('blobs',h,size);await verifyStream(o.body??new ReadableStream({start(c){c.close()}}),{bytes:size,sha256:h});}
 async function allocateJobBlob(j,f,ownerId,sha256,size,write){
   const active=()=>p(`SELECT 1 ok FROM kantent_canonical_jobs WHERE owner=? AND digest=? AND epoch=? AND scope=? AND initiating_grant=? AND initiating_client=? AND initiating_resource=? AND fence=? AND state='running' AND lease_until_ms>${NOW} AND ${guard}`,
      actor.ownerId,j.digest,actor.epoch,scope,actor.grantId,actor.clientId,actor.resource,f,...scoped(actor,scope)).first();
   if(!await active())fail('job-blob-stale');
   const canonical=await bucket.head(key('blobs',sha256));
   const archive=await p(`SELECT 1 ok FROM kantent_canonical_archive_objects a JOIN kantent_canonical_imports i ON i.owner=a.owner AND i.plan_digest=a.plan_digest WHERE a.owner=? AND a.sha=? AND a.bytes=? AND i.state IN ('verified','seeded') AND ${guard}`,actor.ownerId,sha256,size,...scoped(actor,scope)).first();
   if(!canonical&&!archive){
    await p(`INSERT INTO kantent_canonical_allocations(owner,digest,fence,sha,bytes)
       SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM kantent_canonical_jobs j WHERE j.owner=? AND j.digest=? AND j.epoch=? AND j.scope=? AND j.initiating_grant=? AND j.initiating_client=? AND j.initiating_resource=? AND j.fence=? AND j.state='running' AND j.lease_until_ms>${NOW}) AND ${guard}
       AND ((SELECT COALESCE(SUM(a.bytes),0) FROM kantent_canonical_allocations a JOIN kantent_canonical_jobs q ON q.owner=a.owner AND q.digest=a.digest WHERE a.owner=? AND q.state<>'committed')+?)<=?
       ON CONFLICT(owner,digest,fence,sha) DO NOTHING`,actor.ownerId,j.digest,f,sha256,size,actor.ownerId,j.digest,actor.epoch,scope,actor.grantId,actor.clientId,actor.resource,f,...scoped(actor,scope),actor.ownerId,size,orphanLimitBytes).run();
    const allocated=await p('SELECT 1 ok FROM kantent_canonical_allocations WHERE owner=? AND digest=? AND fence=? AND sha=? AND bytes=?',actor.ownerId,j.digest,f,sha256,size).first();
    if(!allocated||!await active())fail('job-blob-budget-or-stale');await write(active);
   }else await verifyStoredBlob(sha256,size);
   if(!await active())fail('job-blob-stale');return{ownerId,sha256,bytes:size};
 }
 return{
  async current(){const h=await p(`SELECT h.* FROM kantent_canonical_heads h WHERE h.owner=? AND h.source_revision=? AND ${guard}`,actor.ownerId,sourceRevision,...scoped(actor,scope)).first();return h?{digest:h.snapshot_digest,manifest:await snapshot(h.snapshot_digest)}:null},
  // Only a separately verified migration/bootstrap calls seed. Never generic MCP.
  async seed(m,{archivePlanDigest}={}){if(scope!=='kantent.manage'||!await auth())fail('seed-denied');const s=await verifiedSnapshotWeb(m);
   if(s.value.ownerId!==actor.ownerId||s.value.sourceRevision!==sourceRevision)fail('seed-source');
   if(archivePlanDigest){if(!H(archivePlanDigest)||!await p(`SELECT 1 ok FROM kantent_canonical_imports i WHERE i.owner=? AND i.plan_digest=? AND i.snapshot_digest=? AND i.source_revision=? AND i.epoch=? AND i.state='verified' AND i.cursor=i.objects AND ${guard}`,actor.ownerId,archivePlanDigest,s.digest,sourceRevision,actor.epoch,...scoped(actor,'kantent.manage')).first())fail('seed-import-proof');}
   else for(const e of s.value.entries)if(!e.deleted)await get('blobs',e.sha256,e.bytes);
   await put('snapshots',s.digest,enc.encode(JSON.stringify(s.value)));
   const out=await p(`INSERT INTO kantent_canonical_heads(owner,source_revision,snapshot_digest) SELECT ?,?,? WHERE ${guard} ON CONFLICT(owner) DO NOTHING`,actor.ownerId,sourceRevision,s.digest,...scoped(actor,'kantent.manage')).run();
   if(out.meta.changes!==1)fail('seed-conflict');return s.digest},
  async claim(j){job(j);const b=await binding(j);await p(`UPDATE kantent_canonical_jobs SET state='released',lease_until_ms=0 WHERE owner=? AND state='running' AND lease_until_ms<=${NOW} AND ${guard}`,actor.ownerId,...scoped(actor,scope)).run();const old=await p(`SELECT * FROM kantent_canonical_jobs WHERE owner=? AND digest=? AND epoch=? AND previous_digest=? AND source_revision=? AND ${guard}`,actor.ownerId,j.digest,actor.epoch,j.snapshotDigest,sourceRevision,...scoped(actor,scope)).first();
   if(old?.state==='committed'){if(old.scope!==scope||!sameBinding(old,b)||b.requestId&&old.initiating_grant!==actor.grantId)fail('job-scope');return{state:'replay',result:currentControlReceipt(old,await readReceipt(old,j))}};
   const row=await p(`INSERT INTO kantent_canonical_jobs(owner,digest,source_revision,previous_digest,epoch,scope,initiating_grant,initiating_client,initiating_resource,tool_name,approval_request_id,approval_action_digest,approval_evidence_digest,fence,attempts,state,lease_until_ms)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,1,1,'running',${NOW}+? WHERE ${guard}
    AND EXISTS(SELECT 1 FROM kantent_canonical_heads h WHERE h.owner=? AND h.snapshot_digest=? AND h.source_revision=?)
    ${b.requestId?'AND '+proofGuard:''}
    ON CONFLICT(owner,digest) DO UPDATE SET fence=kantent_canonical_jobs.fence+1,attempts=kantent_canonical_jobs.attempts+1,state='running',lease_until_ms=excluded.lease_until_ms
    WHERE kantent_canonical_jobs.state<>'committed' AND kantent_canonical_jobs.epoch=excluded.epoch
    AND kantent_canonical_jobs.previous_digest=excluded.previous_digest AND kantent_canonical_jobs.source_revision=excluded.source_revision
    AND kantent_canonical_jobs.scope=excluded.scope AND kantent_canonical_jobs.initiating_grant=excluded.initiating_grant
     AND kantent_canonical_jobs.initiating_client=excluded.initiating_client AND kantent_canonical_jobs.initiating_resource=excluded.initiating_resource
    AND kantent_canonical_jobs.tool_name=excluded.tool_name AND kantent_canonical_jobs.approval_request_id IS excluded.approval_request_id
    AND kantent_canonical_jobs.approval_action_digest IS excluded.approval_action_digest AND kantent_canonical_jobs.approval_evidence_digest IS excluded.approval_evidence_digest
    AND kantent_canonical_jobs.lease_until_ms<=${NOW} AND kantent_canonical_jobs.attempts<3 RETURNING fence`,
    actor.ownerId,j.digest,sourceRevision,j.snapshotDigest,actor.epoch,scope,actor.grantId,actor.clientId,actor.resource,b.name,b.requestId,b.actionDigest,b.evidenceDigest,leaseMs,...scoped(actor,scope),actor.ownerId,j.snapshotDigest,sourceRevision,...(b.requestId?proofArgs(j,b):[])).first();
   return row?{state:'claimed',fence:row.fence,manifest:await snapshot(j.snapshotDigest)}:{state:'blocked',reason:'stale-or-active-private-snapshot'}},
  async statusByDigest(digest){if(!H(digest))fail('job-digest');const row=await p(`SELECT * FROM kantent_canonical_jobs WHERE owner=? AND digest=? AND epoch=? AND source_revision=? AND ${guard}`,actor.ownerId,digest,actor.epoch,sourceRevision,...scoped(actor,scope)).first();if(!row)return null;
   if(row.approval_request_id&&(row.initiating_grant!==actor.grantId||row.initiating_client!==actor.clientId||row.initiating_resource!==actor.resource))return null;
   if(!await auth(row.scope))return{state:'blocked',reason:'manage_required_for_draft_receipt'};
   if(row.state==='committed')return currentControlReceipt(row,await readReceipt(row,{digest,snapshotDigest:row.previous_digest}));
   return{state:row.state,jobDigest:digest,snapshotDigest:row.previous_digest};},
  async status(j){job(j);const row=await p(`SELECT * FROM kantent_canonical_jobs WHERE owner=? AND digest=? AND epoch=? AND source_revision=? AND previous_digest=? AND ${guard}`,actor.ownerId,j.digest,actor.epoch,sourceRevision,j.snapshotDigest,...scoped(actor,scope)).first();if(!row||row.scope!==scope||row.initiating_grant!==actor.grantId||row.initiating_client!==actor.clientId||row.initiating_resource!==actor.resource)return null;if(row.state==='running'&&row.approval_request_id){const b=await binding(j);if(!sameBinding(row,b)||!await p('SELECT 1 ok WHERE '+proofGuard,...proofArgs(j,b)).first())return null;}return row.state==='committed'?await readReceipt(row,j):{state:row.state,jobDigest:j.digest,snapshotDigest:j.snapshotDigest,fence:row.fence};},
  async openBlob(owner,h,n){if(owner!==actor.ownerId||!await auth()||!Number.isSafeInteger(n)||n<0||n>512*1024*1024)fail('blob-stream-denied');const o=await locate('blobs',h,n);return checkedByteStream(o.body??new ReadableStream({start(c){c.close()}}),{bytes:n,sha256:h});},
  async readBlob(owner,h,n){if(owner!==actor.ownerId||!await auth())fail('blob-read-denied');return get('blobs',h,n)},
  // Actual controller uses this job/fence scoped writer. Reserve immutable
  // storage against aggregate incomplete-job budget before any R2 write.
  // Duplicate prior objects cost no additional copy; no automatic deletion.
  async putJobBlob(j,f,{ownerId,sha256,bytes}){
   job(j);if(j.tag===PLAN)fail('plan-read-only');if(scope!=='kantent.manage'||ownerId!==actor.ownerId||!Number.isSafeInteger(f)||f<1||!(bytes instanceof Uint8Array)||bytes.length>MAX||await hashBytes(bytes)!==sha256)fail('job-blob-input');
   return allocateJobBlob(j,f,ownerId,sha256,bytes.length,()=>put('blobs',sha256,bytes));
  },
  async putJobStream(j,f,{ownerId,sha256,bytes,stream}){
   job(j);if(j.tag===PLAN)fail('plan-read-only');if(scope!=='kantent.manage'||ownerId!==actor.ownerId||!Number.isSafeInteger(f)||f<1||!Number.isSafeInteger(bytes)||bytes<0||bytes>512*1024*1024||!H(sha256)||!stream)fail('job-stream-input');
   // Buffer only small legacy metadata. Large legitimate MP4 delta is an
   // all-or-nothing verified multipart object, never a partial published key.
   const verified=checkedByteStream(stream,{bytes,sha256});
   if(bytes<=MAX){const a=new Uint8Array(await new Response(verified).arrayBuffer());return this.putJobBlob(j,f,{ownerId,sha256,bytes:a})}
   return allocateJobBlob(j,f,ownerId,sha256,bytes,async(active)=>{
    const up=await bucket.createMultipartUpload(key('blobs',sha256));let finished=false;const parts=[];const reader=verified.getReader();let current=new Uint8Array(8*1024*1024),cursor=0,partNo=1;
    async function emit(){if(!cursor)return;if(!await active())fail('job-blob-stale');parts.push(await up.uploadPart(partNo++,current.subarray(0,cursor)));cursor=0;current=new Uint8Array(8*1024*1024);}
    try{for(;;){const p=await reader.read();if(p.done)break;let i=0;while(i<p.value.length){const n=Math.min(current.length-cursor,p.value.length-i);current.set(p.value.subarray(i,i+n),cursor);cursor+=n;i+=n;if(cursor===current.length)await emit()}}
     await emit();if(!await active())fail('job-blob-stale');await up.complete(parts);finished=true;await verifyStoredBlob(sha256,bytes);
    }finally{reader.releaseLock();if(!finished)await up.abort().catch(()=>{})}
   });
  },
  async putBlob({ownerId,sha256,bytes}){if(scope!=='kantent.manage'||ownerId!==actor.ownerId||!await auth())fail('blob-write-denied');if(await hashBytes(bytes)!==sha256)fail('blob-input');
   const existing=await p(`SELECT 1 ok FROM kantent_canonical_archive_objects a JOIN kantent_canonical_imports i ON i.owner=a.owner AND i.plan_digest=a.plan_digest WHERE a.owner=? AND a.sha=? AND a.bytes=? AND i.state IN ('verified','seeded') AND ${guard}`,actor.ownerId,sha256,bytes.length,...scoped(actor,scope)).first();
   if(existing)await get('blobs',sha256,bytes.length);else await put('blobs',sha256,bytes);return{ownerId,sha256,bytes:bytes.length}},
  async putReadArtifact(j,f,entry,bytes){const e=normalizeReadArtifact(j?.name,entry);
   if(e.origin!=='derived'||!(bytes instanceof Uint8Array)||bytes.length!==e.bytes||await hashBytes(bytes)!==e.sha256||!await activeRead(j,f))fail('artifact-write-denied');
   validateReadArtifactBytes(e,bytes);await bucket.put(artifactKey(j.digest,e.sha256),bytes,{onlyIf:{etagDoesNotMatch:'*'}});await getReadArtifact(j.digest,e);
   if(!await activeRead(j,f))fail('stale-read-artifact');return{sha256:e.sha256,bytes:e.bytes}},
  async readArtifact(digest,h){if(scope!=='kantent.read'||!H(digest)||!H(h))fail('artifact-read-denied');
   const row=await p(`SELECT * FROM kantent_canonical_jobs WHERE owner=? AND digest=? AND epoch=? AND source_revision=? AND state='committed' AND ${guard}`,actor.ownerId,digest,actor.epoch,sourceRevision,...scoped(actor,'kantent.read')).first();
   if(!row)fail('artifact-receipt-missing');const r=await readReceipt(row,{digest,snapshotDigest:row.previous_digest});
   const refs=readArtifacts(r.receipt.mediaTool,r.receipt.artifacts??[]),e=refs.find(x=>x.sha256===h);
   if(!e)fail('artifact-not-in-receipt');const bytes=e.origin==='snapshot'?await snapshotArtifact(r.receipt.snapshotDigest,e):await getReadArtifact(digest,e);
   if(!await auth())fail('artifact-read-denied');return{artifact:e,bytes};},
  async finishRead(j,f,out){job(j);if(j.tag===PLAN){await binding(j);checkedPlan(out?.value,j);}if(!Number.isSafeInteger(f)||f<1||out?.state!=='verified'||out.jobDigest!==j.digest||out.sourceDigest!==j.snapshotDigest)fail('read-receipt');
   if(j.name==='ai_control'){if(scope!=='kantent.read')fail('control-read-scope');await binding(j);controlResultContract(out.value,j);}
   const refs=readArtifacts(j.name,out.artifacts??[]);
   if(refs.length){if(scope!=='kantent.read')fail('artifact-receipt-scope');
    for(const e of refs)if(e.origin==='snapshot')await snapshotArtifact(j.snapshotDigest,e);else{if(!await activeRead(j,f))fail('stale-read-artifact');await getReadArtifact(j.digest,e);}}
   const q={version:1,ownerId:actor.ownerId,epoch:actor.epoch,jobDigest:j.digest,snapshotDigest:j.snapshotDigest,sourceRevision,nextDigest:j.snapshotDigest,delta:[],...(j.name==='ai_control'?{controlCycle:j.controlCycle}:{}),...(refs.length?{mediaTool:j.name,artifacts:refs}:{})};
   const result={state:'committed',value:out.value,receipt:q},raw=enc.encode(JSON.stringify(result)),rh=await hashBytes(raw);await put('receipts',rh,raw);
   const row=await p(`UPDATE kantent_canonical_jobs SET state='committed',next_digest=?,result_sha=?,lease_until_ms=0
    WHERE owner=? AND digest=? AND epoch=? AND previous_digest=? AND source_revision=? AND scope=? AND initiating_grant=? AND initiating_client=? AND initiating_resource=? AND fence=? AND state='running' AND lease_until_ms>${NOW} AND ${guard} AND ?>${NOW}
    AND EXISTS(SELECT 1 FROM kantent_canonical_heads h WHERE h.owner=? AND h.snapshot_digest=? AND h.source_revision=?) RETURNING result_sha`,
    j.snapshotDigest,rh,actor.ownerId,j.digest,actor.epoch,j.snapshotDigest,sourceRevision,scope,actor.grantId,actor.clientId,actor.resource,f,...scoped(actor,scope),j.name==='ai_control'?out.value.freshnessUntilMs:Number.MAX_SAFE_INTEGER,actor.ownerId,j.snapshotDigest,sourceRevision).first();
   if(!row||row.result_sha!==rh||!await auth())fail('stale-read');return result;
  },
  async commit(j,f,prepared){job(j);if(j.tag===STANDALONE)fail('standalone-preview-only');if(j.tag===PLAN)fail('plan-read-only');const b=await binding(j);if(scope!=='kantent.manage'||!Number.isSafeInteger(f)||f<1||prepared?.state!=='prepared')fail('commit-denied');
   const q=prepared.receipt,s=await verifiedSnapshotWeb(prepared.next);
   if(q?.exactApproval!==undefined||q?.weeklyStanding!==undefined)fail('untrusted-exact-receipt');
   if(j.name!==WEEKLY_EXPERT_APPROVAL&&prepared.standingReceipt!==undefined)fail('unexpected-weekly-expert-receipt');
   if(!q||q.ownerId!==actor.ownerId||q.epoch!==actor.epoch||q.jobDigest!==j.digest||q.snapshotDigest!==j.snapshotDigest||q.sourceRevision!==sourceRevision||q.nextDigest!==s.digest||s.value.ownerId!==actor.ownerId||s.value.sourceRevision!==sourceRevision||!Array.isArray(q.delta)||q.delta.length>1000)fail('commit-receipt');
   const previous=await snapshot(j.snapshotDigest),overlay=new Map(previous.entries.map(x=>[x.path,x]));
   if(j.name==='ai_control'){if(q.controlCycle!==j.controlCycle)fail('control-receipt-cycle');controlResultContract(prepared.value,j);controlDeltaContract(previous,q.delta);}
   for(const d of q.delta){const {previous:old,...entry}=d,existing=overlay.get(entry.path);
    if(existing&&!existing.deleted&&existing.sha256!==old)fail('delta-stale');overlay.set(entry.path,entry);
    if(!entry.deleted)await verifyStoredBlob(entry.sha256,entry.bytes);}
   if((await verifiedSnapshotWeb({...previous,entries:[...overlay.values()]})).digest!==s.digest)fail('delta-manifest-mismatch');
   let weeklyStanding;
   if(j.name===WEEKLY_EXPERT_APPROVAL){
    const w=prepared.standingReceipt,root='review/'+j.args.id+(j.args.language==='ru'?'':'/'+j.args.language),approvalPath=root+'/approval.json';
    const delta=q.delta.find(x=>x.path===approvalPath&&!x.deleted);
    if(!w||w.ownerId!==actor.ownerId||w.epoch!==actor.epoch||w.jobDigest!==j.digest||w.snapshotDigest!==j.snapshotDigest||w.sourceRevision!==sourceRevision||w.scope!==scope||w.fence!==f||
      w.approvalPath!==approvalPath||w.approvalSha256!==delta?.sha256||!H(w.weeklyBinding)||!H(w.evidenceDigest)||w.schedulerReceiptSha256!==b.standing.scheduler_receipt_sha||delta.previous!==null)fail('weekly-expert-receipt');
    const approval=JSON.parse(dec.decode(await get('blobs',delta.sha256,delta.bytes))),qa=approval.publicationIntent?.weeklyExpert;
    if(approval.authority!=='weekly-expert'||approval.state!=='approved-for-zernio-publishing'||approval.episodeId!==j.args.id||approval.publicationIntent?.mode!=='scheduled'||
      qa?.task!=='hsk-hafta-rejachisi'||qa.binding!==w.weeklyBinding||Date.parse(qa.startedAt)!==b.standing.started_ms||!Array.isArray(qa.gates)||qa.gates.some(g=>g.passed!==true))fail('weekly-expert-approval-file');
    const paths=new Set([approvalPath,root+'/episode.json',root+'/status.json',...approval.publicationIntent.platforms.map(t=>{
     const v=approval.platformPackages?.[t.platform]?.contentVersionId;if(typeof v!=='string'||!/^expert-[a-z0-9-]+$/.test(v))fail('weekly-expert-archive-identity');return root+'/approvals/'+v+'-'+t.platform+'.json';})]);
    if(q.delta.some(d=>d.deleted||!paths.has(d.path))||!paths.has(w.approvalPath))fail('weekly-expert-private-effects');
    await p(`INSERT INTO kantent_weekly_expert_job_candidates(owner,job_digest,fence,approval_path,approval_sha,weekly_binding,evidence_digest)
     SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM kantent_canonical_jobs WHERE owner=? AND digest=? AND state='running' AND fence=? AND ${guard})
     ON CONFLICT(owner,job_digest,fence) DO NOTHING`,actor.ownerId,j.digest,f,w.approvalPath,w.approvalSha256,w.weeklyBinding,w.evidenceDigest,actor.ownerId,j.digest,f,...scoped(actor,scope)).run();
    const candidate=await p('SELECT * FROM kantent_weekly_expert_job_candidates WHERE owner=? AND job_digest=? AND fence=?',actor.ownerId,j.digest,f).first();
    if(candidate?.approval_sha!==w.approvalSha256||candidate?.weekly_binding!==w.weeklyBinding||candidate?.evidence_digest!==w.evidenceDigest)fail('weekly-expert-candidate');
    weeklyStanding={approvalSha256:w.approvalSha256,weeklyBinding:w.weeklyBinding,schedulerReceiptSha256:w.schedulerReceiptSha256,evidenceDigest:w.evidenceDigest};
   }
   await put('snapshots',s.digest,enc.encode(JSON.stringify(s.value)));
   const result={state:'committed',value:prepared.value,receipt:weeklyStanding?{...q,weeklyStanding}:b.requestId?{...q,exactApproval:{requestId:b.requestId,actionDigest:b.actionDigest,evidenceDigest:b.evidenceDigest}}:q},raw=enc.encode(JSON.stringify(result)),rh=await hashBytes(raw);await put('receipts',rh,raw);
   const row=await p(`UPDATE kantent_canonical_jobs SET state='committed',next_digest=?,result_sha=?,lease_until_ms=0
    WHERE owner=? AND digest=? AND epoch=? AND previous_digest=? AND source_revision=? AND scope=? AND initiating_grant=? AND initiating_client=? AND initiating_resource=? AND fence=? AND state='running'
    AND tool_name=? AND approval_request_id IS ? AND approval_action_digest IS ? AND approval_evidence_digest IS ?
    AND lease_until_ms>${NOW} AND ${guard}
    AND EXISTS(SELECT 1 FROM kantent_canonical_heads h WHERE h.owner=? AND h.snapshot_digest=? AND h.source_revision=?) RETURNING result_sha`,
    s.digest,rh,actor.ownerId,j.digest,actor.epoch,j.snapshotDigest,sourceRevision,'kantent.manage',actor.grantId,actor.clientId,actor.resource,f,b.name,b.requestId,b.actionDigest,b.evidenceDigest,...scoped(actor,'kantent.manage'),actor.ownerId,j.snapshotDigest,sourceRevision).first();
   if(!row||row.result_sha!==rh||!await auth())fail('stale-commit');return result;},
  async release(j,f){job(j);if(!Number.isSafeInteger(f)||f<1)fail('release-fence');await p(`UPDATE kantent_canonical_jobs SET state='released',lease_until_ms=0 WHERE owner=? AND digest=? AND epoch=? AND previous_digest=? AND source_revision=? AND scope=? AND initiating_grant=? AND initiating_client=? AND initiating_resource=? AND fence=? AND state='running' AND ${guard}`,actor.ownerId,j.digest,actor.epoch,j.snapshotDigest,sourceRevision,scope,actor.grantId,actor.clientId,actor.resource,f,...scoped(actor,scope)).run()}
 };
}
