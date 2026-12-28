// Original Hafta Rejachisi standing authority, not a public caller's claim.
// The existing weekly scheduler and its server-verified run evidence own this
// path; ordinary Expert approval remains exact owner Passkey as before.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {verifiedSnapshotWeb,hashBytes} from './canonical-snapshot-contract.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),ID=x=>typeof x==='string'&&/^expert-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x),fail=()=>{throw Error('weekly_expert_standing_denied')};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const enc=new TextEncoder();
export const WEEKLY_EXPERT_APPROVAL='weekly-expert-approval-v1';
export async function weeklyExpertApprovalJob({manifest,epoch,id,language,settings}){
 const s=await verifiedSnapshotWeb(manifest);
 if(!ID(id)||!['ru','uz'].includes(language)||!Number.isSafeInteger(epoch)||epoch<0||!settings||typeof settings!=='object'||Array.isArray(settings)||!Object.keys(settings).length)fail();
 const args={id,language,settings};const toolDigest=await lifecycleDigest({name:WEEKLY_EXPERT_APPROVAL,ownerId:s.value.ownerId,payload:args});
 const digest=await hashBytes(enc.encode(JSON.stringify({toolDigest,snapshotDigest:s.digest,sourceRevision:s.value.sourceRevision,epoch})));
 return {ownerId:s.value.ownerId,epoch,name:WEEKLY_EXPERT_APPROVAL,args,snapshotDigest:s.digest,digest};
}
async function actualBytes(workspace,file){
 if(!path.isAbsolute(file)||!file.startsWith(workspace+path.sep)||await fs.realpath(file)!==file)fail();
 const h=createHash('sha256');let bytes=0;for await(const b of createReadStream(file)){bytes+=b.length;h.update(b)}
 return{path:path.relative(workspace,file).split(path.sep).join('/'),sha256:h.digest('hex'),bytes};
}
async function readJson(workspace,file){if(await fs.realpath(file)!==file||!file.startsWith(workspace+path.sep))fail();return JSON.parse(await fs.readFile(file,'utf8'))}
async function runOriginal({workspace,id,language,intent,deadlineMs}){
 if(deadlineMs<=Date.now())fail();
 const script=path.join(workspace,'scripts/approve-package.mjs');if(await fs.realpath(script)!==script)fail();
 const child=spawn(process.execPath,[script,id,JSON.stringify(intent),'--weekly-expert'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,HSK_CONTENT_LANGUAGE:language,LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:['ignore','ignore','ignore']});
 const timer=setTimeout(()=>child.kill('SIGKILL'),Math.min(45000,deadlineMs-Date.now()));
 try{await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',c=>c===0?resolve():reject(Error('weekly_original_approval_rejected')))})}finally{clearTimeout(timer)}
}
export async function prepareWeeklyExpertStandingApproval({workspace,manifest,job,fence,deadlineMs,authorize,verifyStandingRun,verifyGate,verifyAccount,clock=Date.now,invokeOriginal=runOriginal}){
 const s=await verifiedSnapshotWeb(manifest),expected=await weeklyExpertApprovalJob({manifest:s.value,epoch:job?.epoch,...job?.args});
 if(!eq(expected,job)||!Number.isSafeInteger(fence)||fence<1||!Number.isSafeInteger(deadlineMs)||deadlineMs<=clock()||
 !path.isAbsolute(workspace)||await fs.realpath(workspace)!==workspace||typeof authorize!=='function'||typeof verifyStandingRun!=='function'||typeof verifyGate!=='function'||typeof verifyAccount!=='function')fail();
 const identity={ownerId:job.ownerId,epoch:job.epoch,jobDigest:job.digest,snapshotDigest:job.snapshotDigest,sourceRevision:s.value.sourceRevision,fence,scope:'kantent.manage'};
 const guard=async()=>{if(clock()>=deadlineMs||await authorize(identity)!==true)fail()};
 await guard();
 const runQuery={...identity,task:'hsk-hafta-rejachisi',id:job.args.id,language:job.args.language};
 const run=await verifyStandingRun(runQuery);
 if(run?.verified!==true||!H(run.receiptDigest)||typeof run.runId!=='string'||!run.runId||run.runId.length>128||!Number.isFinite(Date.parse(run.startedAt))||
  Object.entries(runQuery).some(([k,v])=>run[k]!==v))fail();
 const {id,language,settings}=job.args;
 // Load the actual original, release-fingerprinted doctrine and exact current
 // workspace policy; no alternative schedule, provider or standing scope.
 const weekly=await import(pathToFileURL(path.join(workspace,'scripts/weekly-expert.mjs')).href),
  {platformPackagePaths}=await import(pathToFileURL(path.join(workspace,'scripts/platform-exports.mjs')).href),
  {withLanguage}=await import(pathToFileURL(path.join(workspace,'scripts/language-context.mjs')).href);
 const intent=weekly.weeklyExpertChecklist(workspace,id,language,settings,clock());
 const files=new Map(s.value.entries.filter(e=>!e.deleted).map(e=>[e.path,e])),packages=[];
 for(const target of intent.platforms){
  const paths=await withLanguage(language,()=>platformPackagePaths(id,target.platform));
  const p=intent.exactExpertPreview[target.platform],refs={};
  for(const k of ['video','post','captions','cover']){
   const ref=await actualBytes(workspace,paths[k]),expectedFile=files.get(ref.path);
   if(!expectedFile||expectedFile.sha256!==ref.sha256||expectedFile.bytes!==ref.bytes||ref.sha256!==p[k+'Sha256'])fail();
   refs[k]=ref;
  }
  packages.push({platform:target.platform,accountId:target.accountId,scheduledFor:target.scheduledFor,contentHash:p.contentHash,contentVersionId:p.contentVersionId,refs});
 }
 const qa=intent.weeklyExpert,proofs=[];
 for(const g of qa.gates){
  await guard();const q={...identity,runReceiptDigest:run.receiptDigest,binding:qa.binding,gate:g.name,packages};
  const proof=await verifyGate(q);
  if(proof?.verified!==true||proof?.passed!==true||!H(proof.receiptDigest)||Object.entries(q).some(([k,v])=>!eq(proof[k],v)))fail();
  proofs.push(proof.receiptDigest);
 }
 const accounts=[];
 for(const a of qa.accounts){
  await guard();const q={...identity,runReceiptDigest:run.receiptDigest,binding:qa.binding,...a};
  const r=await verifyAccount(q);
  if(r?.verified!==true||r.connected!==true||r.slotFree!==true||r.settingsVerified!==true||!H(r.receiptDigest)||
   r.platform!==a.platform||r.accountId!==a.accountId||r.scheduledFor!==a.scheduledFor||!Number.isFinite(Date.parse(r.checkedAt))||
   ['ownerId','epoch','jobDigest','snapshotDigest','sourceRevision','fence','binding','runReceiptDigest'].some(k=>r[k]!==q[k]))fail();
  accounts.push({platform:a.platform,accountId:a.accountId,scheduledFor:a.scheduledFor,checkedAt:r.checkedAt,connected:true,slotFree:true,settingsVerified:true});
  proofs.push(r.receiptDigest);
 }
 intent.weeklyExpert={...qa,startedAt:run.startedAt,reviewedAt:new Date(clock()).toISOString(),gates:qa.gates.map(g=>({...g,passed:true})),accounts};
 weekly.assertWeeklyExpert(workspace,id,language,intent,{now:clock(),approving:true});
 await guard();
 const again=await verifyStandingRun(runQuery);if(again?.verified!==true||again.receiptDigest!==run.receiptDigest||again.runId!==run.runId||again.startedAt!==run.startedAt)fail();
 // Existing original local CLI is the sole approval writer, including its
 // actual cue/live-event/audio/cover + source and reservation validation.
 await invokeOriginal({workspace,id,language,intent,deadlineMs});
 await guard();
 const folder=path.join(workspace,'review',id,...(language==='ru'?[]:[language])),file=path.join(folder,'approval.json'),approval=await readJson(workspace,file);
 if(approval.authority!=='weekly-expert'||approval.state!=='approved-for-zernio-publishing'||approval.episodeId!==id||!eq(approval.publicationIntent,intent))fail();
 const ref=await actualBytes(workspace,file);
 const allowedEffects=[ref.path,path.relative(workspace,path.join(folder,'episode.json')),path.relative(workspace,path.join(folder,'status.json')),
  ...packages.map(x=>path.relative(workspace,path.join(folder,'approvals',x.contentVersionId+'-'+x.platform+'.json')))];
 for(const p of allowedEffects)await actualBytes(workspace,path.join(workspace,p));
 // The authoritative owner store must atomically bind this verified result
 // with the existing snapshot commit; this private process cannot claim a
 // durable standing receipt or create a provider post by itself.
 return{value:{approval,approvalAuthority:'weekly-expert',publicationDispatched:false},
  allowedEffects,standingReceipt:{...identity,approvalPath:ref.path,approvalSha256:ref.sha256,weeklyBinding:qa.binding,schedulerReceiptSha256:run.receiptDigest,
   evidenceDigest:hash({identity,runReceiptDigest:run.receiptDigest,packages,proofs,binding:qa.binding,approvalSha256:ref.sha256})}};
}
