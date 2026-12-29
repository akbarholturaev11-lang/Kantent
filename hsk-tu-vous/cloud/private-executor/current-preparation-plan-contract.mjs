// Internal plan job is not an additional public MCP capability.
import {verifiedSnapshotWeb,hashBytes} from './canonical-snapshot-contract.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x),slug=x=>typeof x==='string'&&/^expert-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x),lang=x=>['ru','tg','uz'].includes(x);
const enc=new TextEncoder();
export const PLAN='current-preparation-plan-v1';
const fail=()=>{throw Error('current_preparation_plan')};
export function batchRequest(name,args){
 if(!args||typeof args!=='object'||Array.isArray(args)||!['prepare_today_video','prepare_video_for_date','prepare_expert_video'].includes(name))fail();
 const permitted=name==='prepare_today_video'?['language','slot','instagramKeywordReview']:name==='prepare_video_for_date'?['date','language','slot','instagramKeywordReview']:['contentId','language'];
 if(Object.keys(args).some(k=>!permitted.includes(k))||args.language!==undefined&&args.language!=='all'&&!lang(args.language)||
  args.instagramKeywordReview!==undefined&&typeof args.instagramKeywordReview!=='boolean'||args.slot!==undefined&&!(name==='prepare_today_video'?['all','primary','expert']:['primary','expert']).includes(args.slot)||
  name==='prepare_video_for_date'&&!date(args.date)||name==='prepare_expert_video'&&!slug(args.contentId)||args.slot==='expert'&&args.instagramKeywordReview===true)fail();
 return {name,args:Object.fromEntries(Object.entries(args).sort(([a],[b])=>a<b?-1:a>b?1:0))};
}
export function needsPreparationBatch(name,args){
 return name==='prepare_today_video'||(['prepare_video_for_date','prepare_expert_video'].includes(name)&&(!args?.language||args.language==='all'));
}
export async function batchPlanJobWeb({manifest,epoch,request,selectionAtMs}){
 const snap=await verifiedSnapshotWeb(manifest),r=batchRequest(request.name,request.args);
 if(!Number.isSafeInteger(epoch)||epoch<0||!Number.isSafeInteger(selectionAtMs)||selectionAtMs<1)fail();
 const value={tag:PLAN,name:PLAN,ownerId:snap.value.ownerId,epoch,sourceRevision:snap.value.sourceRevision,snapshotDigest:snap.digest,request:r,selectionAtMs};
 return {...value,digest:await hashBytes(enc.encode(JSON.stringify(value)))};
}
export function checkedPlan(value,job){
 if(!value||value.tag!==PLAN||value.jobDigest!==job.digest||value.snapshotDigest!==job.snapshotDigest||value.selectionAtMs!==job.selectionAtMs||!Array.isArray(value.requestedLanguages)||!value.requestedLanguages.length||value.requestedLanguages.length>3||new Set(value.requestedLanguages).size!==value.requestedLanguages.length||value.requestedLanguages.some(x=>!lang(x))||!Array.isArray(value.steps)||value.steps.length>15||!Array.isArray(value.notes)||value.notes.length>20||value.publicationAuthorized!==false)fail();
 const requested=job.request.args,seen=new Set();
 for(const step of value.steps){
   if(!step||!['lesson','advertisement','series-part','expert','primary'].includes(step.format)||!['prepare_video_for_date','prepare_expert_video'].includes(step.name)||!lang(step.args?.language)||!value.requestedLanguages.includes(step.args.language)||requested.language&&requested.language!=='all'&&requested.language!==step.args.language)fail();
   if(step.name==='prepare_video_for_date'){
     if(!date(step.args.date)||step.args.slot!==undefined||Object.keys(step.args).some(k=>!['date','language','instagramKeywordReview'].includes(k)))fail();
     if(job.request.name==='prepare_video_for_date'&&step.args.date!==requested.date)fail();
   }else if(!slug(step.args.contentId)||Object.keys(step.args).some(k=>!['contentId','language'].includes(k))||job.request.name==='prepare_expert_video'&&step.args.contentId!==requested.contentId)fail();
   const id=JSON.stringify([step.name,step.args.date??step.args.contentId,step.args.language]);if(seen.has(id))fail();seen.add(id);
 }
 return value;
}
export const batchDigest=async ({request,ownerId,epoch,sourceDigest,sourceRevision,selectionAtMs})=>{if(!H(sourceDigest)||!H(sourceRevision))fail();return hashBytes(enc.encode(JSON.stringify({tag:'current-preparation-batch-v1',request,ownerId,epoch,sourceDigest,sourceRevision,selectionAtMs})))};
