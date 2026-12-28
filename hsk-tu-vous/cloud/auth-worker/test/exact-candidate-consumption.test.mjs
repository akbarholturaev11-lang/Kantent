import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {verifiedSnapshotWeb,hashBytes} from '../../private-executor/canonical-snapshot-contract.mjs';
import {stageOwnerExactApproval,confirmOwnerExactApproval,verifiedOwnerExactApproval} from '../src/owner-exact-approval.mjs';
import {CAPABILITIES,lifecycleDigest} from '../../../scripts/cloud-lifecycle-registry.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const ownerId='kantent_owner',release='a'.repeat(64),resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const enc=new TextEncoder(),evidence='e'.repeat(64);
const expectedGates=CAPABILITIES.filter(c=>c.canonical&&c.gate==='owner-exact-approval').map(c=>c.name).sort();
test('migration gate set matches original canonical exact-approval inventory',async()=>{
 const s=await fs.readFile(path.join(root,'cloud/migrations/0008_exact_candidate_consumption.sql'),'utf8');
 const list=s.match(/NEW\.tool_name IN\(([^)]+)\)/)[1].split(',').map(x=>x.replaceAll("'","")).sort();
 assert.deepEqual(list,expectedGates);
});
test('actual Workerd D1/R2 exact proof admission, retry, atomic rollback/consume and immutable receipt replay',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'kantent-exact-consumption-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'exact-consumption-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',f),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture','fixture').run();
 const expiry=Date.now()+600000;
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:owner.oauth.scopes};
 const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:release});
 const initial={version:1,ownerId,sourceRevision:release,entries:[]},prev=await store.seed(initial);
 const env={JOBS:db,KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:release};
 const name='promote_cta_pattern',args={candidateFormatId:'synthetic-fixture',changedVariable:'wording',evidenceReadbackIds:['cta-readback-0001'],ownerWording:'Synthetic proposal only'};
 async function job(name,args,snapshotDigest=prev,exactApproval){
  const toolDigest=await lifecycleDigest({name,ownerId,payload:args}),digest=await hashBytes(enc.encode(JSON.stringify({toolDigest,snapshotDigest,sourceRevision:release,epoch:1})));
  return {ownerId,epoch:1,name,args,snapshotDigest,digest,...(exactApproval?{exactApproval}:{})};
 }
 const cand=async q=>({...q,kind:'verified-cta-pattern-readback-v1',evidenceDigest:evidence,display:['Synthetic exact approval only']});
 const ticket=await stageOwnerExactApproval({env,owner,capability:name,args,snapshotDigest:prev,loadVerifiedCandidate:cand});
 const proof={requestId:ticket.requestId,evidenceDigest:evidence},j=await job(name,args,prev,proof);
 await assert.rejects(()=>store.claim({...j,exactApproval:undefined}),/exact-approval-required/);
 assert.equal((await store.claim(j)).state,'blocked'); // pending ticket is not confirmed
 const fake='w'.repeat(43);
 assert.equal((await store.claim(await job(name,args,prev,{requestId:fake,evidenceDigest:evidence}))).state,'blocked');
 // Local fixture only: insert the consumed WebAuthn challenge row representing
 // the already-tested actual owner-passkey route. No assertion about live owner.
 const challenge='x'.repeat(43);
 await db.prepare("INSERT INTO kantent_owner_challenges(id,kind,expires_ms)VALUES(?,'consent',?)").bind(challenge,expiry).run();
 const confirmed=await confirmOwnerExactApproval(env,{requestId:ticket.requestId,requestDigest:ticket.requestDigest,epoch:1,challengeId:challenge},expiry);
 assert.ok(confirmed);
 const read=()=>db.prepare('SELECT consumed_job_digest,consumed_ms FROM kantent_owner_exact_approvals WHERE request_id=?').bind(ticket.requestId).first();
 assert.equal((await read()).consumed_job_digest,null);
 assert.equal((await store.claim(await job(name,{...args,ownerWording:'different'},prev,proof))).state,'blocked');
 assert.equal((await store.claim(await job(name,args,prev,{...proof,evidenceDigest:'f'.repeat(64)}))).state,'blocked');
 await assert.rejects(async()=>store.claim(await job('record_cta_correction',{rule:'fake'},prev,proof)),/unexpected-exact-approval/);
 const claim=await store.claim(j);assert.equal(claim.state,'claimed');
 await store.release(j,claim.fence);assert.equal((await read()).consumed_job_digest,null);
 const retry=await store.claim(j);assert.equal(retry.state,'claimed');assert.equal(retry.fence,claim.fence+1);
 const body=enc.encode('{"fixture":"private-owner-policy-only"}'),sha=await hashBytes(body);
 await store.putJobBlob(j,retry.fence,{ownerId,sha256:sha,bytes:body});
 const entry={path:'content/cta-lab.json',sha256:sha,bytes:body.length},next={...initial,entries:[entry]};
 const n=(await verifiedSnapshotWeb(next)).digest;
 const prepared={state:'prepared',value:{fixture:'no actual approval or publication'},receipt:{version:1,ownerId,epoch:1,jobDigest:j.digest,snapshotDigest:prev,sourceRevision:release,nextDigest:n,delta:[{...entry,previous:null}]},next};
 // Force a later statement trigger to abort the commit; the exact proof update
 // and head/job changes must all roll back together.
 await db.prepare("CREATE TRIGGER synthetic_force_rollback AFTER UPDATE OF state ON kantent_canonical_jobs WHEN NEW.state='committed' BEGIN SELECT RAISE(ABORT,'fixture_commit_abort'); END").run();
 await assert.rejects(()=>store.commit(j,retry.fence,prepared),/fixture_commit_abort/);
 assert.equal((await read()).consumed_job_digest,null);assert.equal((await store.current()).digest,prev);
 assert.equal((await store.status(j)).state,'running');
 await db.prepare('DROP TRIGGER synthetic_force_rollback').run();
 const result=await store.commit(j,retry.fence,prepared);
 assert.equal(result.state,'committed');assert.equal(result.receipt.exactApproval.requestId,ticket.requestId);
 assert.equal((await read()).consumed_job_digest,j.digest);assert.equal((await store.current()).digest,n);
 assert.deepEqual((await store.claim(j)).result.receipt,result.receipt);
 assert.equal((await store.claim(await job(name,args,n,proof))).state,'blocked');
 assert.equal(await verifiedOwnerExactApproval({env,owner,requestId:ticket.requestId,capability:name,args,snapshotDigest:prev,evidenceDigest:evidence}),null);
});
