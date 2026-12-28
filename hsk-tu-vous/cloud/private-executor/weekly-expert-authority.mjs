// Existing scheduled agent's trusted server callback only. Not exposed as
// an MCP operation; an ordinary client cannot assert run or standing proof.
import {weeklyExpertApprovalJob} from './weekly-expert-contract.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),fail=()=>{throw Error('weekly_expert_standing_denied')};
export async function stageWeeklyExpertAuthority({db,actor,manifest,job,verifyStandingRun,clock=Date.now}){
 const expected=await weeklyExpertApprovalJob({manifest,epoch:job.epoch,...job.args});
 if(JSON.stringify(expected)!==JSON.stringify(job)||actor?.verified!==true||actor.ownerId!==job.ownerId||actor.epoch!==job.epoch||!actor.scopes?.includes('kantent.manage')||
  !Number.isSafeInteger(actor.deadlineMs)||!Number.isSafeInteger(actor.tokenExpiryMs)||actor.deadlineMs<=clock()||typeof verifyStandingRun!=='function')fail();
 const q={ownerId:job.ownerId,epoch:job.epoch,jobDigest:job.digest,snapshotDigest:job.snapshotDigest,sourceRevision:manifest.sourceRevision,task:'hsk-hafta-rejachisi',id:job.args.id,language:job.args.language};
 const proof=await verifyStandingRun(q),started=Date.parse(proof?.startedAt),expires=Math.min(actor.deadlineMs,actor.tokenExpiryMs);
 if(proof?.verified!==true||!H(proof.receiptDigest)||typeof proof.runId!=='string'||!proof.runId||proof.runId.length>128||!Number.isFinite(started)||started>clock()||
  new Date(started+8*3600000).getUTCDay()!==0||Object.entries(q).some(([k,v])=>proof[k]!==v)||expires<=clock())fail();
 const row=await db.prepare(`INSERT INTO kantent_weekly_expert_job_authorizations(owner,job_digest,epoch,source_revision,source_snapshot,grant_id,grant_client,grant_resource,run_id,scheduler_receipt_sha,started_ms,expires_ms)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM kantent_owner o JOIN kantent_owner_grants g ON g.owner=o.id JOIN kantent_canonical_heads h ON h.owner=o.id
 WHERE o.id=? AND o.active=1 AND o.consent_epoch=? AND g.id=? AND g.client_id=? AND g.resource=? AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL
 AND g.expires_ms>CAST(unixepoch('subsec')*1000 AS INTEGER) AND ?>CAST(unixepoch('subsec')*1000 AS INTEGER)
 AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage') AND h.source_revision=? AND h.snapshot_digest=?)
 ON CONFLICT(owner,job_digest) DO NOTHING RETURNING scheduler_receipt_sha`).bind(job.ownerId,job.digest,job.epoch,manifest.sourceRevision,job.snapshotDigest,
 actor.grantId,actor.clientId,actor.resource,proof.runId,proof.receiptDigest,started,expires,job.ownerId,job.epoch,actor.grantId,actor.clientId,actor.resource,expires,manifest.sourceRevision,job.snapshotDigest).first();
 if(row?.scheduler_receipt_sha===proof.receiptDigest)return{state:'authorized',proof};
 const prior=await db.prepare(`SELECT scheduler_receipt_sha,run_id FROM kantent_weekly_expert_job_authorizations WHERE owner=? AND job_digest=? AND epoch=? AND source_revision=? AND source_snapshot=?
 AND grant_id=? AND grant_client=? AND grant_resource=? AND expires_ms>CAST(unixepoch('subsec')*1000 AS INTEGER)`).bind(job.ownerId,job.digest,job.epoch,manifest.sourceRevision,job.snapshotDigest,actor.grantId,actor.clientId,actor.resource).first();
 if(prior?.scheduler_receipt_sha!==proof.receiptDigest||prior?.run_id!==proof.runId)fail();
 return{state:'authorized',proof};
}
