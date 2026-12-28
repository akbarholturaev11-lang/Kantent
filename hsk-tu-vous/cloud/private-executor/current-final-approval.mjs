// Private owner preview adapter. Caller can request original operation/args,
// never assert technical/visual PASS, choose paths, or mint Passkey evidence.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
import {exactTechnicalReview,ownerReviewItem,OWNER_REVIEW_CHANNEL} from './owner-review-files.mjs';
import {FINAL_USAGE_PATH,finalUsageBefore,verifyFinalUsageAppend} from './current-final-usage.mjs';
const H=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s),ticket=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s),sha=x=>createHash('sha256').update(x).digest('hex');
const fail=s=>{throw Error(s)},exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function stable(o){if(Array.isArray(o))return o.map(stable);if(o&&typeof o==='object')return Object.fromEntries(Object.keys(o).sort().map(k=>[k,stable(o[k])]));return o}
const canon=o=>JSON.stringify(stable(o));const own=(ob,k)=>Object.hasOwn(ob,k);
async function preview(workspace,id,language,intent){
 const bin=path.join(workspace,'scripts/approve-package.mjs');if(await fs.realpath(bin)!==bin)fail('final-source-link');
 const child=spawn(process.execPath,[bin,id,JSON.stringify(intent),'--private-final-preview'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,HSK_CONTENT_LANGUAGE:language,LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:['ignore','pipe','ignore']});
 let buf='',n=0;const timer=setTimeout(()=>child.kill('SIGKILL'),45000);
 try{return await new Promise((resolve,reject)=>{child.on('error',()=>reject(Error('final-canonical-preflight')));child.stdout.on('data',b=>{n+=b.length;if(n>100000)child.kill('SIGKILL');else buf+=b.toString('utf8')});child.once('close',c=>{try{if(c!==0||n>100000)fail('final-canonical-preflight');resolve(JSON.parse(buf))}catch{reject(Error('final-canonical-preflight'))}})})}finally{clearTimeout(timer)}
}
export async function loadFinalPackageCandidate({workspace,manifest,ownerId,epoch,capability,args,actionDigest,snapshotDigest,sourceRevision,verifyPresentedQA,ownerReviewChannel}){
 const expert=capability==='approve_expert_video_package';if(!expert&&capability!=='approve_video_package')fail('final-action');
 if(!args||Object.keys(args).some(k=>!(expert?['contentId','language','publicationIntent','exactExpertPreview']:['date','language','publicationIntent']).includes(k)))fail('final-args');
 const snap=await verifiedSnapshotWeb(manifest),entries=new Map(snap.value.entries.map(e=>[e.path,e]));
 if(snap.digest!==snapshotDigest||snap.value.ownerId!==ownerId||sourceRevision!==snap.value.sourceRevision||!Number.isSafeInteger(epoch)||epoch<0||actionDigest!==await lifecycleDigest({ownerId,name:capability,payload:args})||
  !path.isAbsolute(workspace)||await fs.realpath(workspace)!==workspace||(typeof verifyPresentedQA!=='function'&&ownerReviewChannel!==OWNER_REVIEW_CHANNEL))fail('final-candidate-binding');
 const lang=expert?args.language:args.language??'ru';if(!['ru','tg','uz'].includes(lang))fail('final-language');
 let id=expert?args.contentId:null;
 if(expert){if(typeof id!=='string'||!/^expert-[a-z0-9-]+$/.test(id))fail('final-expert-id')}
 else{
  if(typeof args.date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(args.date))fail('final-date');
  const lib=await import(pathToFileURL(path.join(workspace,'scripts/lib.mjs')).href);
  const {withLanguage}=await import(pathToFileURL(path.join(workspace,'scripts/language-context.mjs')).href);
  id=await withLanguage(lang,async()=>(await lib.getCalendarItemByDate(args.date)).id);
 }
 if(typeof id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||!args.publicationIntent)fail('final-id');
 const usage=await finalUsageBefore(workspace,snap.value);
 const intent=expert?{...args.publicationIntent,exactExpertPreview:args.exactExpertPreview}:args.publicationIntent;
 if(!['now','scheduled'].includes(intent.mode)||intent.timezone!=='Asia/Shanghai'||Object.keys(args.publicationIntent).some(k=>!['mode','timezone','platforms','scheduledFor'].includes(k)))fail('final-intent');
 const c=await preview(workspace,id,lang,intent),kind=expert?'final-expert-platform-package-v1':'final-platform-package-v1';
 if(c.kind!==kind||c.id!==id||c.language!==lang||c.publicationAuthorized!==false||!H(c.contentHash)||!Array.isArray(c.packages)||c.packages.length!==intent.platforms.length||!c.packages.length||c.packages.length>5)fail('final-preview-mismatch');
 if(!Array.isArray(c.sourceRefs)||c.sourceRefs.length!==2||c.sourceRefs.some(f=>{const e=entries.get(f.path);return !e||e.deleted||e.sha256!==f.sha256||e.bytes!==f.bytes}))fail('final-package-source-not-bound');
 const display=['Exact final package: '+id+' ('+lang+'). This approval does NOT publish.'],receipts=[],presentation=[];let needsReview=false;
 for(const p of c.packages){const dest=intent.platforms.find(t=>t.platform===p.platform&&t.accountId===p.accountId&&t.accountName===p.accountName);
  if(!dest||!H(p.contentHash))fail('final-destination');
  for(const [role,f] of Object.entries(p.files)){
   if(!['video','post','captions','cover'].includes(role))fail('final-role');
   const e=entries.get(f.path);if(!e||e.deleted||!H(f.sha256)||e.sha256!==f.sha256||e.bytes!==f.bytes||e.bytes<1)fail('final-archive-receipt');
  }
  if(!p.files.video||!p.files.post||!p.files.captions)fail('final-media');
  const bind={ownerId,epoch,actionDigest,snapshotDigest,sourceRevision,contentHash:p.contentHash,platform:p.platform,accountId:p.accountId,
    mediaDigest:sha(canon(p.files)),targetDigest:sha(canon(dest))};
  // Trusted presentation/QA adapter must attest the actual selected files and
  // same requested destination. A Boolean supplied by the agent is useless.
  const q=typeof verifyPresentedQA==='function'?await verifyPresentedQA(bind):await exactTechnicalReview(workspace,bind,p.files);
  const staged=q?.visualVerdict==='AWAITING_OWNER_REVIEW'&&q?.exactMediaPresented===false;needsReview||=staged;
  for(const [role,file] of Object.entries(p.files))presentation.push(ownerReviewItem(role,p.platform,file));
  if(!q||!H(q.receiptDigest)||q.technicalVerdict!=='PASS'||(!staged&&(q.visualVerdict!=='PASS'||q.exactMediaPresented!==true))||q.fullDecode!==true||Object.entries(bind).some(([k,v])=>q[k]!==v))fail('final-independent-qa-required');
  receipts.push(q.receiptDigest);
  display.push(p.platform+' • '+p.accountName+' ('+p.accountId+') • '+(dest.scheduledFor??intent.scheduledFor??'now'),dest.caption,
   'Settings: '+JSON.stringify(dest.instagramSettings??dest.youtubeSettings??dest.tiktokSettings??{}),
   'Video SHA-256: '+p.files.video.sha256+'; post: '+p.files.post.sha256+'; captions: '+p.files.captions.sha256+(p.files.cover?'; cover: '+p.files.cover.sha256:''));
 }
 // The authentic stdio tool calls runScript -> measured -> one bounded
 // local usage row after approval. Bind that single expected side effect
 // and its exact prior snapshot identity, not a generic journal permission.
 if(c.allowedEffects.includes(FINAL_USAGE_PATH))fail('final-usage-effect-duplicate');
 const allowedEffects=[...c.allowedEffects,FINAL_USAGE_PATH].sort();
 const evidenceDigest=sha(canon({version:1,capability,actionDigest,snapshotDigest,sourceRevision,packages:c.packages,sourceRefs:c.sourceRefs,receipts,intent,allowedEffects,usageBefore:usage.sha256}));
 return{kind,capability,actionDigest,snapshotDigest,sourceRevision,evidenceDigest,ownerId,epoch,display,allowedEffects,usageBeforeSha256:usage.sha256,
   technicalVerdict:'PASS',visualVerdict:needsReview?'AWAITING_OWNER_REVIEW':'PASS',presentation,publicationAuthorized:false};
}
export async function executeFinalPackageApproval({candidateInput,requestId,verifyExactOwnerProof,callCanonical}){
 if(!ticket(requestId)||typeof verifyExactOwnerProof!=='function'||typeof callCanonical!=='function')fail('final-owner-proof-required');
 const c=await loadFinalPackageCandidate(candidateInput),query={ownerId:c.ownerId,epoch:c.epoch,requestId,capability:c.capability,actionDigest:c.actionDigest,evidenceDigest:c.evidenceDigest,snapshotDigest:c.snapshotDigest,sourceRevision:c.sourceRevision};
 const verify=async()=>{const p=await verifyExactOwnerProof(query);if(p?.verified!==true||!H(p.requestDigest)||!Number.isSafeInteger(p.confirmedMs)||p.confirmedMs>Date.now()||Object.entries(query).some(([k,v])=>p[k]!==v))fail('final-owner-proof-invalid');return p};
 const before=await verify(),usage=await finalUsageBefore(candidateInput.workspace,candidateInput.manifest),startedMs=Date.now();
 if(usage.sha256!==c.usageBeforeSha256)fail('final-usage-effect-invalid');
 const result=await callCanonical({workspace:candidateInput.workspace,name:c.capability,args:candidateInput.args});
 const after=await verify(),completedMs=Date.now();
 if(before.requestDigest!==after.requestDigest||before.confirmedMs!==after.confirmedMs)fail('final-owner-proof-changed');
 const approvals=Array.isArray(result?.approvals)?result.approvals:result?.approval?[result.approval]:[];
 if(!approvals.length||approvals.some(a=>a.state!=='approved-for-zernio-publishing'))fail('final-native-approval-failed');
 const id=result.contentId??approvals[0].episodeId,language=candidateInput.args.language??'ru';
 if(typeof id!=='string'||approvals.some(a=>a.episodeId!==id)||c.capability==='approve_expert_video_package'&&id!==candidateInput.args.contentId)fail('final-native-approval-identity');
 const usageReceipt=await verifyFinalUsageAppend({root:candidateInput.workspace,before:usage,id,language,startedMs,completedMs});
 return{value:{...result,published:false},ownerProof:{...query,requestDigest:before.requestDigest,confirmedMs:before.confirmedMs},allowedEffects:c.allowedEffects,usageReceipt,publicationAuthorized:false};
}
