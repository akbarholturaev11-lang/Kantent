// Real private D1 charge-avoidance journal. The existing canonical job, owner
// grant, source head, scope, fence and deadline are checked atomically before
// reserve/complete/refuse. No external provider call in this module.
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),fail=x=>{throw Error(x)};
const NOW="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const guard=`EXISTS(SELECT 1 FROM kantent_canonical_jobs j
 JOIN kantent_canonical_heads h ON h.owner=j.owner AND h.source_revision=j.source_revision AND h.snapshot_digest=j.previous_digest
 JOIN kantent_owner o ON o.id=j.owner AND o.active=1 AND o.consent_epoch=j.epoch
 JOIN kantent_owner_grants g ON g.owner=o.id AND g.id=j.initiating_grant AND g.client_id=j.initiating_client AND g.resource=j.initiating_resource
 WHERE j.owner=? AND j.digest=? AND j.source_revision=? AND j.previous_digest=? AND j.epoch=? AND j.scope='kantent.manage'
 AND j.fence=? AND j.state='running' AND j.lease_until_ms>${NOW}
 AND j.initiating_grant=? AND j.initiating_client=? AND j.initiating_resource=?
 AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL AND g.expires_ms>${NOW}
 AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage')
 AND ?>${NOW} AND ?>${NOW} AND ?>${NOW})`;
export function createVoiceProviderJournal({db,actor,job,fence,sourceRevision}){
 if(!db||actor?.verified!==true||!actor.scopes?.includes('kantent.manage')||job?.name!=='generate_voice'||job.ownerId!==actor.ownerId||job.epoch!==actor.epoch||
  !H(job.digest)||!H(job.snapshotDigest)||!H(sourceRevision)||!Number.isSafeInteger(fence)||fence<1||!Number.isSafeInteger(actor.tokenExpiryMs)||!Number.isSafeInteger(actor.deadlineMs))fail('voice-journal-context');
 const p=(sql,...args)=>db.prepare(sql).bind(...args);
 const active=authority=>[job.ownerId,job.digest,sourceRevision,job.snapshotDigest,job.epoch,fence,actor.grantId,actor.clientId,actor.resource,actor.tokenExpiryMs,actor.deadlineMs,authority.expiresMs];
 function bind(a,request){
  if(!a||a.ownerId!==job.ownerId||a.epoch!==job.epoch||a.jobDigest!==job.digest||a.snapshotDigest!==job.snapshotDigest||a.sourceRevision!==sourceRevision||a.fence!==fence||
   a.grantId!==actor.grantId||a.clientId!==actor.clientId||a.resource!==actor.resource||a.method!==request.method||a.bodySha256!==request.bodySha256||
   ![a.takeDigest,a.stepDigest,a.profileDigest,a.narrationHash,a.planDigest,a.routeVerificationDigest,a.existingProviderAccountDigest].every(H)||
   !Number.isSafeInteger(a.expiresMs)||a.expiresMs>actor.deadlineMs||!Number.isSafeInteger(request.bytes)||request.bytes<1)fail('voice-journal-binding');
 }
 const get=(a)=>p(`SELECT * FROM kantent_voice_provider_steps WHERE owner=? AND take_digest=? AND step_digest=? AND ${guard}`,job.ownerId,a.takeDigest,a.stepDigest,...active(a)).first();
 function describeOld(old,a,request){
  if(!old)return null;
  if(old.method!==a.method||old.body_sha!==a.bodySha256||old.request_bytes!==request.bytes||old.profile_digest!==a.profileDigest||old.narration_hash!==a.narrationHash||old.provider_account_digest!==a.existingProviderAccountDigest)fail('voice-journal-prior-route-mismatch');
  if(old.state==='complete')return{state:'replay',receiptSha256:old.receipt_sha,responseSha256:old.response_sha,responseBytes:old.response_bytes};
  return{state:'blocked',reason:old.state==='refused'?'voice-provider-refused-no-auto-retry':'voice-provider-dispatch-uncertain-no-auto-retry'};
 }
 return{
  async existing(a,request){bind(a,request);return describeOld(await get(a),a,request)},
  async stillAuthorized(a,request){bind(a,request);return!!await p('SELECT 1 ok WHERE '+guard,...active(a)).first()},
  async reserve(a,request){
   bind(a,request);
   const row=await p(`INSERT INTO kantent_voice_provider_steps(owner,take_digest,step_digest,method,body_sha,request_bytes,profile_digest,narration_hash,provider_account_digest,route_verification_digest,plan_digest,budget_digest,max_charge_micros,reserved_job,reserved_fence,epoch,originating_grant,originating_client,originating_resource,state,reserved_ms)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'dispatching',${NOW} WHERE ${guard} AND (?=0 OR ?+COALESCE((SELECT SUM(max_charge_micros) FROM kantent_voice_provider_steps WHERE owner=? AND provider_account_digest=? AND budget_digest=?),0)<=?) ON CONFLICT(owner,take_digest,step_digest) DO NOTHING RETURNING state`,
    job.ownerId,a.takeDigest,a.stepDigest,a.method,a.bodySha256,request.bytes,a.profileDigest,a.narrationHash,a.existingProviderAccountDigest,a.routeVerificationDigest,a.planDigest,a.existingBudgetDigest??null,a.maxAdditionalCostMicros??0,job.digest,fence,job.epoch,actor.grantId,actor.clientId,actor.resource,...active(a),a.maxAdditionalCostMicros??0,a.maxAdditionalCostMicros??0,job.ownerId,a.existingProviderAccountDigest,a.existingBudgetDigest??null,a.existingBudgetMicros??0).first();
   if(row?.state==='dispatching')return{state:'reserved'};
   const old=await get(a);
   if(!old)return{state:'blocked',reason:'voice-provider-owner-stale'};
   return describeOld(old,a,request);
  },
  async complete(a,request,{receiptSha256,responseSha256,responseBytes}){
   bind(a,request);if(!H(receiptSha256)||!H(responseSha256)||!Number.isSafeInteger(responseBytes)||responseBytes<1)fail('voice-journal-receipt');
   const row=await p(`UPDATE kantent_voice_provider_steps SET state='complete',finished_ms=${NOW},receipt_sha=?,response_sha=?,response_bytes=?
    WHERE owner=? AND take_digest=? AND step_digest=? AND state='dispatching' AND reserved_job=? AND reserved_fence=? AND epoch=? AND originating_grant=? AND originating_client=? AND originating_resource=? AND ${guard} RETURNING receipt_sha`,
    receiptSha256,responseSha256,responseBytes,job.ownerId,a.takeDigest,a.stepDigest,job.digest,fence,job.epoch,actor.grantId,actor.clientId,actor.resource,...active(a)).first();
   if(row?.receipt_sha!==receiptSha256)fail('voice-journal-completion-unverified');
   return{state:'complete',receiptSha256,responseSha256,responseBytes};
  },
  async mark(a,request,state){
   bind(a,request);if(!['uncertain','refused'].includes(state))fail('voice-journal-state');
   const row=await p(`UPDATE kantent_voice_provider_steps SET state=?,finished_ms=${NOW} WHERE owner=? AND take_digest=? AND step_digest=? AND state='dispatching'
    AND reserved_job=? AND reserved_fence=? AND epoch=? AND originating_grant=? AND originating_client=? AND originating_resource=? AND ${guard} RETURNING state`,
    state,job.ownerId,a.takeDigest,a.stepDigest,job.digest,fence,job.epoch,actor.grantId,actor.clientId,actor.resource,...active(a)).first();
   // If the grant/head expired a dispatching row remains a permanent HOLD,
   // not an available retry. The exact private output may be reconciled later.
   return row?.state===state?{state}:{state:'dispatching'};
  }
 };
}
