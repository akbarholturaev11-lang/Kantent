import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {prepareWeeklyExpertStandingApproval,weeklyExpertApprovalJob} from './current-weekly-expert-approval.mjs';
import {fixture,id,epoch,sha} from './current-weekly-expert-fixture.mjs';
test('original weekly standing route runs genuine native --weekly-expert approval with isolated scheduled-run, QA and account fixture; no individual passkey',async t=>{
 const f=await fixture(t),now=f.now,job=await weeklyExpertApprovalJob({manifest:f.manifest,epoch,id,language:'ru',settings:f.settings}),fence=1;
 const authorize=async q=>q.jobDigest===job.digest&&q.ownerId===job.ownerId&&q.scope==='kantent.manage'&&q.snapshotDigest===job.snapshotDigest&&q.fence===fence;
 const verifyStandingRun=async q=>({...q,verified:true,receiptDigest:sha('synthetic scheduled fixture only'),runId:'synthetic-weekly-run',startedAt:'2026-12-27T06:02:00Z'});
 const verifyGate=async q=>({...q,verified:true,passed:true,receiptDigest:sha(JSON.stringify(q))});
 const verifyAccount=async q=>({...q,verified:true,connected:true,slotFree:true,settingsVerified:true,checkedAt:new Date(now-1000).toISOString(),receiptDigest:sha(JSON.stringify(q))});
 // Fixture-only clock for exercising the *unchanged* original Sunday run
 // at its synthetic time; production adapter never injects clocks into CLI.
 const clockFile=path.join(f.w,'fixture-clock.cjs');
 await fs.writeFile(clockFile,'const R=Date;class D extends R{constructor(...a){super(...(a.length?a:['+now+']))}static now(){return '+now+'}};global.Date=D;');
 let calls=0;
 const invokeOriginal=async({workspace,id,language,intent})=>{
  calls++;
  execFileSync(process.execPath,['--require',clockFile,'scripts/approve-package.mjs',id,JSON.stringify(intent),'--weekly-expert'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,HSK_CONTENT_LANGUAGE:language,LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:'pipe'});
 };
 const q={workspace:f.w,manifest:f.manifest,job,fence,deadlineMs:now+60000,authorize,verifyStandingRun,verifyGate,verifyAccount,clock:()=>now,invokeOriginal};
 await assert.rejects(()=>prepareWeeklyExpertStandingApproval({...q,verifyStandingRun:async()=>({verified:false})}));
 await assert.rejects(()=>prepareWeeklyExpertStandingApproval({...q,verifyGate:async()=>({verified:false})}));
 await assert.rejects(()=>prepareWeeklyExpertStandingApproval({...q,verifyAccount:async a=>({...await verifyAccount(a),slotFree:false})}));
 assert.equal(calls,0);
 const r=await prepareWeeklyExpertStandingApproval(q);assert.equal(calls,1);assert.equal(r.value.approval.authority,'weekly-expert');assert.equal(r.value.publicationDispatched,false);assert.equal(r.standingReceipt.weeklyBinding,r.value.approval.publicationIntent.weeklyExpert.binding);
 assert(r.allowedEffects.every(p=>p.startsWith('review/'+id+'/')));
});
