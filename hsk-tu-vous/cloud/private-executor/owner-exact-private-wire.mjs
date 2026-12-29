// Private container adapter for existing exact-owner approvals. No OAuth bearer,
// public proposal writer, provider transport or publication path.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createReadStream} from 'node:fs';
import {CAPABILITIES,lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {verifiedSnapshot,materializeCurrentWorkspace,inventoryCurrentData,callCurrentNativeStdio,projectCurrentOutput} from './canonical-workspace.mjs';
import {dataPath} from './canonical-snapshot-contract.mjs';
import {writeVerifiedFile} from './verified-file.mjs';
import {OWNER_REVIEW_CHANNEL} from './owner-review-files.mjs';
export const ownerExactNames=Object.freeze(CAPABILITIES.filter(c=>c.canonical&&c.gate==='owner-exact-approval').map(c=>c.name));
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),T=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keys=(o,ks)=>plain(o)&&Object.keys(o).sort().join(',')===ks.slice().sort().join(',');
const fail=s=>{throw Error(s)};
const resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
export function exactPrivateActor(actor,job,mode,until,now=Date.now()){
 if(!ownerExactNames.includes(job?.name)||!['candidate','execution'].includes(mode)||!keys(actor,['verified','ownerId','epoch','grantId','clientId','resource','tokenExpiryMs','deadlineMs','scopes'])||actor.verified!==true||actor.ownerId!==job.ownerId||actor.epoch!==job.epoch||actor.resource!==resource||typeof actor.grantId!=='string'||!actor.grantId||typeof actor.clientId!=='string'||!actor.clientId||!Array.isArray(actor.scopes)||!actor.scopes.includes('kantent.manage')||!Number.isSafeInteger(actor.tokenExpiryMs)||!Number.isSafeInteger(until)||actor.deadlineMs!==until||until>actor.tokenExpiryMs||until<=now)fail('exact-private-actor');
 const sel=job.exactApproval;
 if(mode==='candidate'?Object.hasOwn(job,'exactApproval'):!keys(sel,['requestId','evidenceDigest'])||!T(sel.requestId)||!H(sel.evidenceDigest))fail('exact-private-selector');
}
export async function exactPrivateEnvelope({body,job,mode,now=Date.now()}){
 if(mode==='candidate'){
  if(!keys(body,['ownerExactCandidate'])||body.ownerExactCandidate!==true||Object.hasOwn(job,'exactApproval'))fail('exact-private-candidate');
  return null;
 }
 const p=body?.ownerExactExecution;
 if(!keys(body,['ownerExactExecution'])||!keys(p,['requestId','evidenceDigest','actionDigest','requestDigest','confirmedMs'])||p.requestId!==job.exactApproval?.requestId||!T(p.requestId)||p.evidenceDigest!==job.exactApproval?.evidenceDigest||!H(p.evidenceDigest)||!H(p.requestDigest)||p.actionDigest!==await lifecycleDigest({name:job.name,ownerId:job.ownerId,payload:job.args})||!Number.isSafeInteger(p.confirmedMs)||p.confirmedMs<=0||p.confirmedMs>now)fail('exact-private-confirmation');
 return p;
}
function equalMaps(a,b){return a.size===b.size&&[...a].every(([p,x])=>x.sha256===b.get(p)?.sha256&&x.bytes===b.get(p)?.bytes)}
function candidateProjection(c,j,actionDigest,sourceRevision){
 if(!plain(c)||c.capability!==j.name||c.ownerId!==j.ownerId||c.epoch!==j.epoch||c.sourceRevision!==sourceRevision||c.snapshotDigest!==j.snapshotDigest||c.actionDigest!==actionDigest||!H(c.evidenceDigest)||!Array.isArray(c.display)||c.display.length>64||c.display.some(x=>typeof x!=='string')||JSON.stringify(c.display).length>12000)fail('exact-private-candidate-binding');
 const fields=['kind','ownerId','epoch','capability','actionDigest','evidenceDigest','sourceRevision','snapshotDigest','display','technicalVerdict','visualVerdict','presentation','allowedEffects','publicationAuthorized'];
 return Object.fromEntries(fields.filter(k=>Object.hasOwn(c,k)).map(k=>[k,c[k]]));
}
export async function prepareOwnerNativeSlot({slot:s,release:b,alive=()=>true,clock=Date.now,loadDispatch=()=>import('./current-owner-native-actions.mjs')}){
 const j=s.job,mode=s.ownerExactMode,actor=s.ownerExactActor,snap=verifiedSnapshot(s.manifest),guard=()=>{
  exactPrivateActor(actor,j,mode,s.until,clock());
  if(!alive()||s.state!=='running'||s.scope!=='kantent.manage'||!Number.isSafeInteger(s.fence)||s.fence<1||snap.digest!==j.snapshotDigest||snap.value.ownerId!==j.ownerId||snap.value.sourceRevision!==b.sourceRevision)fail('exact-private-attempt');
 };
 guard();
 const actionDigest=await lifecycleDigest({name:j.name,ownerId:j.ownerId,payload:j.args}),sourceDigest=snap.digest,jobDigest=j.digest;
 const workspace=await fs.mkdtemp(path.join(s.dir,'kantent-owner-'));
 try{
  await materializeCurrentWorkspace({workspace,sourceRoot:b.root,manifest:snap.value,workingPaths:s.workingPaths,loadBlob:async(_o,h)=>{guard();return createReadStream(path.join(s.input,h))}});
  guard();const before=await inventoryCurrentData(workspace),direct=await loadDispatch();
  const input={workspace,manifest:snap.value,job:j,actor,ownerReviewChannel:OWNER_REVIEW_CHANNEL};
  if(mode==='candidate'){
   let c,reason=null;
   try{c=await direct.loadOwnerNativeActionCandidate(input)}catch{reason='verified_candidate_evidence_unavailable'}
   guard();if(!equalMaps(before,await inventoryCurrentData(workspace)))fail('candidate-mutated-data');
   if(reason)return {state:'owner-review-blocked',jobDigest,sourceDigest,reason};
   return {state:'owner-review-candidate',jobDigest,sourceDigest,candidate:candidateProjection(c,j,actionDigest,b.sourceRevision)};
  }
  const p=await exactPrivateEnvelope({job:j,mode,body:{ownerExactExecution:s.ownerExactExecution},now:clock()});
  const expected={ownerId:j.ownerId,epoch:j.epoch,requestId:p.requestId,capability:j.name,actionDigest,evidenceDigest:p.evidenceDigest,snapshotDigest:j.snapshotDigest,sourceRevision:b.sourceRevision};
  const verifyExactOwnerProof=async q=>{guard();if(!keys(q,Object.keys(expected))||Object.entries(expected).some(([k,v])=>q[k]!==v))fail('exact-private-proof-query');return{...expected,requestDigest:p.requestDigest,confirmedMs:p.confirmedMs,verified:true}};
  const r=await direct.executeOwnerNativeAction({...input,requestId:p.requestId,verifyExactOwnerProof,callCanonical:async({workspace:w,name,args})=>{
   guard();if(w!==workspace||name!==j.name)fail('exact-private-native-identity');
   return callCurrentNativeStdio({workspace,name,args,runtime:b.runtime,language:j.args.language??'ru',timeoutMs:Math.min(60000,Math.max(1,s.until-clock()-1000))});
  }});
  guard();if(!r?.ownerProof||Object.entries({...expected,requestDigest:p.requestDigest,confirmedMs:p.confirmedMs}).some(([k,v])=>r.ownerProof[k]!==v)||!Array.isArray(r.allowedEffects)||!r.allowedEffects.length||r.allowedEffects.length>32||new Set(r.allowedEffects).size!==r.allowedEffects.length||r.allowedEffects.some(p=>!dataPath(p)))fail('exact-private-effects');
  const allowed=new Set(r.allowedEffects),after=await inventoryCurrentData(workspace),delta=[],next=new Map(snap.value.entries.map(e=>[e.path,e]));
  for(const k of new Set([...before.keys(),...after.keys()])){
   const old=before.get(k),entry=after.get(k);
   if(old?.sha256===entry?.sha256&&old?.bytes===entry?.bytes)continue;
   const orig=next.get(k);
   if(!entry||!allowed.has(k)||(old?.sha256??null)!==(orig?.deleted?null:orig?.sha256??null))fail('exact-private-delta');
   await writeVerifiedFile({file:path.join(s.output,entry.sha256),source:createReadStream(path.join(workspace,k)),bytes:entry.bytes,sha256:entry.sha256,replace:true});guard();
   delta.push({path:k,previous:old?.sha256??null,...entry});next.set(k,{path:k,...entry});
  }
  if(!delta.length)fail('exact-private-no-effect');const usage=r.usageReceipt;
  if(usage&&!delta.some(x=>x.path===usage.path&&x.previous===usage.previous&&x.sha256===usage.sha256&&x.bytes===usage.bytes))fail('exact-private-usage');
  delta.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);const n=verifiedSnapshot({...snap.value,entries:[...next.values()]});guard();
  return{state:'prepared',value:projectCurrentOutput(r.value,workspace),receipt:{version:1,ownerId:j.ownerId,jobDigest,snapshotDigest:sourceDigest,sourceRevision:b.sourceRevision,epoch:j.epoch,nextDigest:n.digest,delta},next:n.value};
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
}
