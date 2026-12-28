// Transport-independent composition of the eight existing exact-owner native
// actions. The private controller supplies verified actor, lease, workspace,
// and authoritative proof callback. D1 consumes proof/commits effects; this
// module only prepares the same disposable workspace and never publishes.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {loadCurrentVoiceCandidate,executeCurrentVoiceApproval} from './current-voice-approval.mjs';
import {loadFinalPackageCandidate,executeFinalPackageApproval} from './current-final-approval.mjs';
import {ownerAnalyticsLedger} from '../../scripts/owner-analytics-contract.mjs';
const VOICE=Object.freeze(['approve_voice_profile','approve_voice_model_for_sample','record_expert_voice_choice','authorize_expert_voice_sample','approve_expert_voice_sample']);
const FINAL=Object.freeze(['approve_video_package','approve_expert_video_package']);
export const OWNER_NATIVE_ACTION_NAMES=Object.freeze([...VOICE,...FINAL,'promote_cta_pattern']);
export const isOwnerNativeAction=name=>OWNER_NATIVE_ACTION_NAMES.includes(name);
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),id=x=>typeof x==='string'&&x.length>0&&x.length<=512,ticket=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x),sha=x=>createHash('sha256').update(x).digest('hex'),fail=x=>{throw Error(x)};
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function active(actor,job){
 if(!actor||actor.verified!==true||actor.ownerId!==job?.ownerId||actor.epoch!==job?.epoch||
 !Array.isArray(actor.scopes)||!actor.scopes.includes('kantent.manage')||
 !id(actor.grantId)||!id(actor.clientId)||!id(actor.resource)||!Number.isSafeInteger(actor.deadlineMs)||!Number.isSafeInteger(actor.tokenExpiryMs)||
 actor.deadlineMs>actor.tokenExpiryMs||Date.now()>=actor.deadlineMs)fail('owner-native-grant-unverified');
}
async function bind(input){
 const {workspace,manifest,job,actor}=input;
 if(!isOwnerNativeAction(job?.name)||!path.isAbsolute(workspace)||await fs.realpath(workspace)!==workspace)fail('owner-native-action');
 active(actor,job);
 const snap=await verifiedSnapshotWeb(manifest);
 if(snap.value.ownerId!==job.ownerId||job.snapshotDigest!==snap.digest||!Number.isSafeInteger(job.epoch)||job.epoch<0)fail('owner-native-snapshot-binding');
 const actionDigest=await lifecycleDigest({name:job.name,ownerId:job.ownerId,payload:job.args}),sourceRevision=snap.value.sourceRevision;
 if(job.digest!==sha(JSON.stringify({toolDigest:actionDigest,snapshotDigest:snap.digest,sourceRevision,epoch:job.epoch})))fail('owner-native-job-digest');
 return{workspace,manifest:snap.value,ownerId:job.ownerId,epoch:job.epoch,capability:job.name,args:job.args,actionDigest,snapshotDigest:snap.digest,sourceRevision,
 verifyProviderEvidence:input.verifyProviderEvidence,verifyAuditionPresentation:input.verifyAuditionPresentation,verifyPresentedQA:input.verifyPresentedQA,ownerReviewChannel:input.ownerReviewChannel};
}
// Original CTA domain import is deliberately delayed until the restored job
// workspace has its real publication destinations and language materials.
async function ctaMaterial(b,job){
 const rel=ownerAnalyticsLedger(job.name,job.args),e=b.manifest.entries.find(x=>x.path===rel&&!x.deleted),file=path.join(b.workspace,rel);
 if(!e||e.bytes<1||e.bytes>32*1024*1024||await fs.realpath(file)!==file)fail('owner-native-cta-material');
 const st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size!==e.bytes)fail('owner-native-cta-material');
 const before=await fs.readFile(file);if(sha(before)!==e.sha256)fail('owner-native-cta-hash');
 const mod=p=>import(pathToFileURL(path.join(b.workspace,p)).href);
 const [domain,original]=await Promise.all([mod('scripts/owner-analytics-actions.mjs'),mod('scripts/cta-lab.mjs')]);
 const ledger=await original.readCtaLab(file);
 if(!equal(ledger,JSON.parse(before.toString('utf8')))||sha(await fs.readFile(file))!==e.sha256)fail('owner-native-cta-material-changed');
 const context={snapshotDigest:b.snapshotDigest,sourceRevision:b.sourceRevision,language:job.args.language??'ru'};
 return {domain,original,ledger,context,rel,file,beforeSha:e.sha256};
}
function candidateBinding(c,b){
 if(!c||c.ownerId!==b.ownerId||c.epoch!==b.epoch||c.capability!==b.capability||c.actionDigest!==b.actionDigest||
 c.snapshotDigest!==b.snapshotDigest||c.sourceRevision!==b.sourceRevision||!H(c.evidenceDigest)||!Array.isArray(c.allowedEffects)||!c.allowedEffects.length||
 !Array.isArray(c.presentation)||c.publicationAuthorized!==false)fail('owner-native-candidate-binding');
 return c;
}
async function candidate(input,b){
 let c;
 if(VOICE.includes(b.capability))c=await loadCurrentVoiceCandidate(b);
 else if(FINAL.includes(b.capability))c=await loadFinalPackageCandidate(b);
 else{
  const m=await ctaMaterial(b,input.job);
  c={...await m.domain.ownerAnalyticsPromotionCandidate({job:input.job,ledger:m.ledger,sourceRevision:b.sourceRevision,context:m.context}),capability:b.capability,
  allowedEffects:[m.rel],presentation:[],publicationAuthorized:false};
 }
 active(input.actor,input.job);
 return candidateBinding(c,b);
}
export async function loadOwnerNativeActionCandidate(input){
 const b=await bind(input);return candidate(input,b);
}
// Return only the exact proof already verified by the controller. Never mint
// a grant, substitute an approval, or accept a proof/ticket from action args.
export async function executeOwnerNativeAction(input){
 const b=await bind(input),{job,actor}=input,a=job.exactApproval;
 if(!a||!ticket(a.requestId)||!H(a.evidenceDigest)||typeof input.verifyExactOwnerProof!=='function')fail('owner-native-exact-proof-required');
 const c=await candidate(input,b);
 if(c.evidenceDigest!==a.evidenceDigest)fail('owner-native-candidate-changed');
 const query={ownerId:b.ownerId,epoch:b.epoch,requestId:a.requestId,capability:b.capability,actionDigest:b.actionDigest,evidenceDigest:c.evidenceDigest,snapshotDigest:b.snapshotDigest,sourceRevision:b.sourceRevision};
 let first;
 const verify=async q=>{
  active(actor,job);
  if(Object.keys(query).some(k=>q[k]!==query[k])||Object.keys(q).some(k=>!Object.hasOwn(query,k)))fail('owner-native-proof-query');
  const p=await input.verifyExactOwnerProof(query);
  active(actor,job);
  if(p?.verified!==true||!H(p.requestDigest)||!Number.isSafeInteger(p.confirmedMs)||p.confirmedMs>Date.now()||p.confirmedMs<0||Object.entries(query).some(([k,v])=>p[k]!==v))fail('owner-native-proof-invalid');
  // If verifier exposes origin, require the same current grant/client/resource.
  for(const k of ['grantId','clientId','resource'])if(Object.hasOwn(p,k)&&p[k]!==actor[k])fail('owner-native-proof-origin');
  if(first&&(first.requestDigest!==p.requestDigest||first.confirmedMs!==p.confirmedMs))fail('owner-native-proof-changed');
  first??={...query,requestDigest:p.requestDigest,confirmedMs:p.confirmedMs};
  return{...first,verified:true};
 };
 await verify(query);
 let out;
 if(b.capability==='promote_cta_pattern'){
  const m=await ctaMaterial(b,job);
  const prepared=await m.domain.prepareOwnerAnalytics({job,sourceRevision:b.sourceRevision,ledger:m.ledger,context:m.context,ownerProof:first});
  if(prepared.ledgerPath!==m.rel||sha(await fs.readFile(m.file))!==m.beforeSha)fail('owner-native-cta-effect');
  await verify(query);
  const saved=await m.original.writeCtaLab(prepared.draft,m.file);if(prepared.validateSaved(saved)!==true)fail('owner-native-cta-effect');
  await verify(query);
  out={value:prepared.value,allowedEffects:[m.rel],ownerProof:first,publicationAuthorized:false};
 }else{
  if(typeof input.callCanonical!=='function')fail('owner-native-canonical-call-required');
  const callCanonical=async q=>{
   if(q.workspace!==b.workspace||q.name!==b.capability||!equal(q.args,b.args))fail('owner-native-canonical-call-binding');
   await verify(query);return input.callCanonical(q);
  };
  const execute=VOICE.includes(b.capability)?executeCurrentVoiceApproval:executeFinalPackageApproval;
  out=await execute({candidateInput:b,requestId:a.requestId,verifyExactOwnerProof:verify,callCanonical});
 }
 await verify(query);
 if(!out||!equal(out.allowedEffects,c.allowedEffects)||!out.ownerProof||Object.entries(first).some(([k,v])=>out.ownerProof[k]!==v))fail('owner-native-output-binding');
 return{...out,candidate:{kind:c.kind,capability:c.capability,actionDigest:c.actionDigest,evidenceDigest:c.evidenceDigest,snapshotDigest:c.snapshotDigest,sourceRevision:c.sourceRevision},ownerProof:first,publicationAuthorized:false};
}
