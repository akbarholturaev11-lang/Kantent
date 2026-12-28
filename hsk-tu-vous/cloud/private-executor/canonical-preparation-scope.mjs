// Derive exact mutable package scope from the same canonical selectors used
// by the native tools (not from tool output or caller filesystem names).
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {ctaCachePath} from './canonical-snapshot-contract.mjs';
const slug=x=>typeof x==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const protectedStages=/owner-approved|zernio-|published|scheduled|publication/i;
const forbiddenArtifact=/\/(?:approval|publication)(?:[._-]|\/)/i;
const externalRefs=new Set(['published','scheduled','processing','pending','partial']);
const read=async f=>JSON.parse(await fs.readFile(f,'utf8'));
const optional=async f=>read(f).catch(e=>{if(e.code==='ENOENT')return null;throw e});
export async function preparationScope(workspace,job){
 const load=name=>import(pathToFileURL(path.join(workspace,'scripts',name)).href);
 const cal=await read(path.join(workspace,'content/calendar.json'));
 const [{requestedLanguages},{confirmedPublishedInAllLanguages,confirmedPublishedFor},{resolveTodayVideo},{resolveTodayAllFormats,splitExpertLanguages},{readExpertPreflight},{generatedVoicePath,isPromoId,languageSettings}]=await Promise.all(
 ['bilingual-production.mjs','published-evidence.mjs','resolve-production-date.mjs','today-formats.mjs','expert-format.mjs','language-context.mjs'].map(load));
 const names=job.name==='render_video_package'?requestedLanguages(job.args.language??'ru'):requestedLanguages(job.args.language??'all'),selected=new Map();
 const add=(id,languages)=>{if(!slug(id))return;for(const lang of languages)selected.set(id+':'+lang,{id,lang});};
 function date(value){const item=cal.items.find(i=>i.date===value);if(item&&item.status!=='cancelled'&&item.status!=='published')add(item.id,names);}
 async function expert(selector,languages=names){if(!languages.length)return;const p=await readExpertPreflight(workspace,selector,languages);if(['expert-audition-required','expert-voice-approved'].includes(p.stage))add(p.contentId,languages);}
 const slot=job.args.slot??(job.name==='prepare_today_video'?'all':'primary');
 if(job.name==='prepare_expert_video')await expert(job.args.contentId);
 else if(job.name==='prepare_video_for_date'&&slot==='expert')await expert(job.args.date);
 else if(job.name==='render_video_package'||job.name==='prepare_video_for_date')date(job.args.date);
 else if(job.name==='prepare_today_video'){
  const active=splitExpertLanguages(workspace,names).active;
  if(slot==='expert')await expert('today',active);
  else if(slot==='primary'){try{date(resolveTodayVideo(cal,new Date(),{confirmedPublishedEpisodeIds:confirmedPublishedInAllLanguages(names)}).selectedDate)}catch(e){if(e?.code!=='AUTHORING_REQUIRED')throw e}}
  else {
   const plan=resolveTodayAllFormats(cal,new Date(),{confirmedPublishedEpisodeIds:confirmedPublishedInAllLanguages(names)});
   for(const item of plan.slots)if(item.format==='expert')await expert(item.contentId??'today',active);else if(item.status==='ready-to-prepare')for(const d of item.dates)date(d);
  }
 }
 const scopes=[],ledgers=new Set();
 for(const {id,lang} of selected.values()){
  const review=isPromoId(id)?'review/promos/'+id+'/'+lang:'review/'+id+(lang==='ru'?'':'/'+lang),generated='public/'+generatedVoicePath(id,lang);
  const status=await optional(path.join(workspace,review,'status.json')),episode=await optional(path.join(workspace,review,'episode.json'));
  if(protectedStages.test(status?.stage??'')||externalRefs.has(episode?.publishingStatus)||episode?.publishingStatus==='approved'||confirmedPublishedFor(id,undefined,lang).length||
    await optional(path.join(workspace,review,'approval.json')))continue;
  scopes.push({review,generated,id,lang});ledgers.add(path.relative(workspace,languageSettings(lang).ctaLabPath).split(path.sep).join('/'));
 }
 // No source code, authored calendar, provider or approval/publication evidence
 // may mutate. Existing CTA cache bytes are immutable; new complete entries
 // come from existing original checksummed offline extraction only.
 return (p,before,after)=>{
  if(p==='review/.ai-control/usage.jsonl')return !!after;
  if(ledgers.has(p))return !!after;
  if(ctaCachePath(p))return !before&&!!after;
  if(forbiddenArtifact.test(p))return false;
  return scopes.some(({review,generated,id,lang})=>{
   if(['review/motion-kit-tests/'+id+'/'+lang+'/brief.json','review/sound-design-tests/'+id+'/'+lang+'/brief.json'].includes(p))return !!after;
   if(p.startsWith(generated+'/'))return true;
   if(!p.startsWith(review+'/'))return false;
   if(lang==='ru'&&/^\/(?:tg|uz)\//.test(p.slice(review.length)))return false;
   return true;
  });
 };
}
