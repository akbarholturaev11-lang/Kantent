import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import {execFileSync} from 'node:child_process';import {fileURLToPath} from 'node:url';import {Miniflare} from 'miniflare';
import {fixture,id,sha} from '../../private-executor/current-weekly-expert-fixture.mjs';
import {prepareWeeklyExpertStandingApproval,weeklyExpertApprovalJob} from '../../private-executor/current-weekly-expert-approval.mjs';
import {stageWeeklyExpertAuthority} from '../../private-executor/weekly-expert-authority.mjs';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {verifiedSnapshotWeb} from '../../private-executor/canonical-snapshot-contract.mjs';
import {issuePublicationMedia,servePublicationMedia,refreshWeeklyPublicationAccount} from '../../integrations/current-publication-media.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),ownerId='kantent_owner',resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
test('actual D1 CAS + original native weekly standing approval and private approved-media handoff, no individual Passkey or provider call',async t=>{
 // D1 evaluates capability expiry against real UTC. Use a future Sunday
 // for this synthetic grant so the real SQL expiry check stays active.
 const sunday=new Date();
 sunday.setUTCDate(sunday.getUTCDate()+7-sunday.getUTCDay());
 sunday.setUTCHours(6,58,0,0);
 const f=await fixture(t,sunday.getTime()),manifest={...f.manifest,ownerId},revision=manifest.sourceRevision,now=f.now;
 const mf=new Miniflare({workers:[{config:{name:'kantent-weekly-local',compatibilityDate:'2026-12-17',manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},env:{JOBS:{type:'d1',id:'weekly-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const file of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql','0013_cloud_publication_media_capabilities.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',file),'utf8')).replace(/^--.*$/gm,'');for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const expiry=now+45*60000;
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture-credential','fixture-public').run();
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('standing-fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'standing-fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'standing-fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:owner.oauth.scopes};
 const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision,leaseMs:600000});
 for(const e of manifest.entries){const b=await fs.readFile(path.join(f.w,e.path));assert.equal(sha(b),e.sha256);await store.putBlob({ownerId,sha256:e.sha256,bytes:new Uint8Array(b)})}
 const prev=await store.seed(manifest),job=await weeklyExpertApprovalJob({manifest,epoch:1,id,language:'ru',settings:f.settings});
 assert.equal(prev,job.snapshotDigest);await assert.rejects(()=>store.claim(job),/standing-not-verified/);
 const run=async q=>({...q,verified:true,receiptDigest:sha('synthetic original scheduler run test only'),runId:'synthetic-weekly-original-run',startedAt:new Date(now-56*60000).toISOString()});
 await assert.rejects(()=>stageWeeklyExpertAuthority({db,actor,manifest,job,clock:()=>now,verifyStandingRun:async()=>({verified:false})}));
 assert.equal((await stageWeeklyExpertAuthority({db,actor,manifest,job,clock:()=>now,verifyStandingRun:run})).state,'authorized');
 const claim=await store.claim(job);assert.equal(claim.state,'claimed');
 const authorize=async q=>q.ownerId===ownerId&&q.jobDigest===job.digest&&q.snapshotDigest===prev&&q.fence===claim.fence&&q.scope==='kantent.manage';
 const verifyGate=async q=>({...q,verified:true,passed:true,receiptDigest:sha(JSON.stringify(q))}),verifyAccount=async q=>({...q,verified:true,connected:true,slotFree:true,settingsVerified:true,checkedAt:new Date(now-1000).toISOString(),receiptDigest:sha(JSON.stringify(q))});
 const clockFile=path.join(f.w,'fixture-clock.cjs');await fs.writeFile(clockFile,'const R=Date;class D extends R{constructor(...a){super(...(a.length?a:['+now+']))}static now(){return '+now+'}};global.Date=D;');
 const invokeOriginal=async({workspace,id,language,intent})=>execFileSync(process.execPath,['--require',clockFile,'scripts/approve-package.mjs',id,JSON.stringify(intent),'--weekly-expert'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,HSK_CONTENT_LANGUAGE:language,LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:'pipe'});
 const result=await prepareWeeklyExpertStandingApproval({workspace:f.w,manifest,job,fence:claim.fence,deadlineMs:now+60000,authorize,verifyStandingRun:run,verifyGate,verifyAccount,clock:()=>now,invokeOriginal});
 const overlay=new Map(manifest.entries.map(e=>[e.path,e])),delta=[];
 for(const rel of result.allowedEffects){const raw=await fs.readFile(path.join(f.w,rel)),entry={path:rel,sha256:sha(raw),bytes:raw.length},old=overlay.get(rel);
  if(old?.sha256===entry.sha256)continue;await store.putJobBlob(job,claim.fence,{ownerId,sha256:entry.sha256,bytes:new Uint8Array(raw)});delta.push({...entry,previous:old?.sha256??null});overlay.set(rel,entry);}
 const next=await verifiedSnapshotWeb({...manifest,entries:[...overlay.values()]}),prepared={state:'prepared',value:result.value,standingReceipt:result.standingReceipt,next:next.value,receipt:{version:1,ownerId,epoch:1,jobDigest:job.digest,snapshotDigest:prev,sourceRevision:revision,nextDigest:next.digest,delta}};
 await assert.rejects(()=>store.commit(job,claim.fence,{...prepared,standingReceipt:{...prepared.standingReceipt,schedulerReceiptSha256:'f'.repeat(64)}}),/weekly-expert-receipt/);
 await db.prepare("CREATE TRIGGER fixture_weekly_rollback AFTER UPDATE OF state ON kantent_canonical_jobs WHEN NEW.state='committed' BEGIN SELECT RAISE(ABORT,'fixture_weekly_rollback'); END").run();
 await assert.rejects(()=>store.commit(job,claim.fence,prepared),/fixture_weekly_rollback/);assert.equal((await store.current()).digest,prev);assert.equal(await db.prepare('SELECT * FROM kantent_weekly_expert_approval_receipts').first(),null);
 await db.prepare('DROP TRIGGER fixture_weekly_rollback').run();const done=await store.commit(job,claim.fence,prepared);assert.equal(done.state,'committed');assert.equal(done.receipt.weeklyStanding.schedulerReceiptSha256,result.standingReceipt.schedulerReceiptSha256);
 const standing=await db.prepare('SELECT * FROM kantent_weekly_expert_approval_receipts').first();assert.equal(standing.approval_sha,result.standingReceipt.approvalSha256);assert.equal((await store.current()).digest,next.digest);
 assert.equal(await db.prepare('SELECT * FROM kantent_owner_exact_approvals').first(),null);
 const map=manifest.entries.find(e=>e.path==='content/publication-destinations.json'),env={JOBS:db,ARTIFACTS:bucket,KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,KANTENT_ZERNIO_DESTINATIONS_SHA256:map.sha256,KANTENT_PUBLICATION_MEDIA_ENABLED:'1'};
 const target=result.value.approval.publicationIntent.platforms.find(p=>p.platform==='instagram');
 const mediaArgs={approvalJobDigest:job.digest,language:'ru',platform:target.platform,accountId:target.accountId,role:'video'};
 await assert.rejects(()=>issuePublicationMedia({env,owner,deadline:expiry,args:mediaArgs})); // a future approval is not live authority today
 const later=now+31*60000;
 t.mock.method(Date,'now',()=>later);
 await assert.rejects(()=>issuePublicationMedia({env,owner,deadline:expiry,args:mediaArgs,weeklyClock:()=>later}));
 const verifyProviderAccountSlot=async q=>({...q,verified:true,connected:true,slotFree:true,settingsVerified:true,checkedAt:new Date(later-1000).toISOString(),receiptDigest:sha('actual test-only refreshed provider evidence')});
 await assert.rejects(()=>refreshWeeklyPublicationAccount({env,owner,deadline:expiry,args:mediaArgs,clock:()=>later,verifyProviderAccountSlot:async q=>({...await verifyProviderAccountSlot(q),slotFree:false})}));
 const refresh=await refreshWeeklyPublicationAccount({env,owner,deadline:expiry,args:mediaArgs,clock:()=>later,verifyProviderAccountSlot});assert.equal(refresh.state,'verified-current-weekly-account-refresh');
 const handoff=await issuePublicationMedia({env,owner,deadline:expiry,args:mediaArgs,weeklyClock:()=>later});
 assert.equal(handoff.approvalAuthority,'weekly-expert');assert.equal(handoff.publicationDispatched,false);
 const media=await servePublicationMedia(new Request(handoff.mediaUrl),env);assert.equal(media.status,200);assert.equal(sha(Buffer.from(await media.arrayBuffer())),handoff.sha256);
});
