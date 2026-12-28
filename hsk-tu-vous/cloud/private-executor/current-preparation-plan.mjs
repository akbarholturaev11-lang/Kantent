// Private, immutable, source-pinned planner; original selectors only.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {materializeCurrentWorkspace,verifiedSnapshot} from './canonical-workspace.mjs';
import {batchPlanJobWeb,checkedPlan,PLAN} from './current-preparation-plan-contract.mjs';
export async function runPreparationPlan({job,manifest,release,scratch=os.tmpdir(),loadBlob,workingPaths}){
 const expected=await batchPlanJobWeb({manifest,epoch:job.epoch,request:job.request,selectionAtMs:job.selectionAtMs});
 if(JSON.stringify(expected)!==JSON.stringify(job)||release?.sourceRevision!==job.sourceRevision||verifiedSnapshot(manifest).digest!==job.snapshotDigest)throw Error('preparation_plan_source');
 const workspace=await fs.mkdtemp(path.join(scratch,'kantent-preparation-plan-'));
 try{
  await materializeCurrentWorkspace({workspace,sourceRoot:release.root,manifest,loadBlob,workingPaths});
  const read=async p=>JSON.parse(await fs.readFile(path.join(workspace,p),'utf8'));
  const load=n=>import(pathToFileURL(path.join(workspace,'scripts',n)).href);
  const [{requestedLanguages},{confirmedPublishedInAllLanguages},{resolveTodayVideo},{resolveTodayAllFormats,splitExpertLanguages},{readExpertPreflight}]=await Promise.all(
   ['bilingual-production.mjs','published-evidence.mjs','resolve-production-date.mjs','today-formats.mjs','expert-format.mjs'].map(load));
  const {name,args}=job.request,languages=requestedLanguages(args.language??'all'),now=new Date(job.selectionAtMs),calendar=await read('content/calendar.json');
  const steps=[],notes=[];
  const primary=(date,format='primary',keyword=args.instagramKeywordReview??false)=>{for(const language of languages)steps.push({format,name:'prepare_video_for_date',args:{date,language,instagramKeywordReview:keyword}})};
  async function expert(selector,requested=languages,format='expert'){
    if(!requested.length)return;
    let preflight;try{preflight=await readExpertPreflight(workspace,selector,requested,{now});}catch{notes.push({format,stage:'expert-source-preflight-blocked',languages:requested});return;}
    // Original Expert readiness, not independent per-language guessing. A real
    // editorial/voice/publication gate is preserved exactly as a note.
    if(!['expert-audition-required','expert-voice-approved'].includes(preflight.stage)){notes.push({format,stage:preflight.stage,contentId:preflight.contentId??null,date:preflight.date??null,languages:requested,nextAgentAction:preflight.nextAgentAction??null});return;}
    for(const language of requested)steps.push({format,name:'prepare_expert_video',args:{contentId:preflight.contentId,language}});
  }
  if(name==='prepare_expert_video')await expert(args.contentId);
  else if(name==='prepare_video_for_date'){if(args.slot==='expert')await expert(args.date);else primary(args.date);}
  else{
   const slot=args.slot??'all';
   const runExpert=async selector=>{const {active,paused}=splitExpertLanguages(workspace,languages);for(const p of paused)notes.push({format:'expert',stage:'paused',language:p.language,status:p.status,reason:p.reason});await expert(selector,active)};
   if(slot==='expert')await runExpert('today');
   else if(slot==='primary'){
    try{const p=resolveTodayVideo(calendar,now,{confirmedPublishedEpisodeIds:confirmedPublishedInAllLanguages(languages)});notes.push({format:'primary',stage:'selected',selectedDate:p.selectedDate,requestedDate:p.requestedDate,selection:p.selection});primary(p.selectedDate);}
    catch(e){if(e?.code!=='AUTHORING_REQUIRED')throw e;notes.push({format:'primary',stage:'authoring-required',date:e.authoring?.date??null,nextAgentAction:e.message});}
   }else{
    const plan=resolveTodayAllFormats(calendar,now,{confirmedPublishedEpisodeIds:confirmedPublishedInAllLanguages(languages)});
    for(const item of plan.slots){
     if(item.format==='expert'){await runExpert(item.contentId??'today');continue}
     if(item.status!=='ready-to-prepare'){notes.push({format:item.format,stage:'authoring-required',date:item.date??null,reason:item.reason??null,authoring:item.authoring??[]});continue}
     for(const d of item.dates)primary(d,item.format,item.format==='lesson'?(args.instagramKeywordReview??false):false);
    }
   }
  }
  const value=checkedPlan({tag:PLAN,jobDigest:job.digest,snapshotDigest:job.snapshotDigest,selectionAtMs:job.selectionAtMs,requestedLanguages:languages,steps,notes,publicationAuthorized:false},job);
  return{state:'verified',sourceDigest:job.snapshotDigest,jobDigest:job.digest,value};
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
}
