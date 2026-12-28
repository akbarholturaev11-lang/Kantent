// Source-job projection is a transport optimization only. Full authoritative
// immutable snapshot digest/CAS never changes. Unknown dependencies use full.
import {STANDALONE,standaloneProjectOf,standalonePath,standaloneSpec} from './standalone-project-contract.mjs';
import {hashBytes,verifiedSnapshotWeb,ctaCachePath} from './canonical-snapshot-contract.mjs';
import {isCurrentVoice,validateCurrentVoiceArgs} from './current-voice-operation-contract.mjs';
const enc=new TextEncoder(),H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),slug=x=>typeof x==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const metadata=/\.(?:json|jsonl|md|txt|srt|vtt)$/i;
const shared=/^public\/(?:branding|cta|sfx|lesson-art|promo-art|promo-captures)\//;
const staticOnly=new Set(['recommend_skills','check_voice_environment']);
const metaOnly=new Set(['current-preparation-plan-v1','list_planned_dates','get_voice_profile','get_content_experiments','get_platform_cta_status','get_hook_learning_status','record_cta_correction','record_hook_correction','record_cta_analytics','record_hook_analytics','get_weekly_content_plan','preview_semantic_shots']);
const metaArt=new Set([]); // Unknown cross-project promo evidence deliberately falls back to full.
const dateTargets=new Set(['get_production_plan','get_video_status','update_production_plan','register_cta_experiment','render_video_package','prepare_video_for_date','get_cta_learning_status','record_zernio_publication','import_voice_artifacts','generate_voice']);
const idTargets=new Set(['inspect_spoken_scene','inspect_export','prepare_expert_video','current-preview-v1']);
const fail=()=>{throw Error('current_working_set')};
const kind=job=>job.tag===STANDALONE||job.tag==='current-preview-v1'?job.tag:job.name;
function metadataPath(p){return p==='review/.publication-paused'||p.startsWith('content/')||metadata.test(p)&&(p.startsWith('review/')||p.startsWith('public/')||ctaCachePath(p));}
function selected(entries,mode,targets,extras=[]){
 if(!['full','static','metadata','metadata-art','target','standalone'].includes(mode)||!Array.isArray(targets)||targets.length>4||targets.some(x=>!slug(x))||new Set(targets).size!==targets.length||(['target','standalone'].includes(mode))!==Boolean(targets.length)||!Array.isArray(extras)||new Set(extras).size!==extras.length||mode!=='target'&&extras.length||extras.some(p=>typeof p!=='string'))fail();
 const extraSet=new Set(extras),available=new Set(entries.map(e=>e.path));if([...extraSet].some(p=>!available.has(p)))fail();
 if(mode==='standalone'){if(targets.length!==1||!standaloneSpec(targets[0]))fail();return entries.filter(e=>standalonePath(e.path)&&standaloneProjectOf(e.path)===targets[0]);}
 return entries.filter(x=>extraSet.has(x.path)||mode==='full'||mode!=='static'&&(metadataPath(x.path)||(mode==='metadata-art'||mode==='target')&&shared.test(x.path)||mode==='target'&&(ctaCachePath(x.path)||targets.some(id=>x.path.split('/').includes(id)))));
}
async function descriptor(manifest,job,mode,targets,extras=[]){
 const snap=await verifiedSnapshotWeb(manifest);if(snap.digest!==job.snapshotDigest||!H(job.digest))fail();
 const entries=selected(snap.value.entries,mode,targets,extras),refs=new Map();
 for(const e of entries)if(!e.deleted){if(refs.has(e.sha256)&&refs.get(e.sha256)!==e.bytes)fail();refs.set(e.sha256,e.bytes);}
 const value={version:1,mode,targets,extras,paths:entries.length,objects:refs.size,uniqueBytes:[...refs.values()].reduce((n,x)=>n+x,0),sourceDigest:snap.digest,jobDigest:job.digest};
 const digest=await hashBytes(enc.encode(JSON.stringify({value,entries})));return{...value,digest};
}
async function getMeta(manifest,p,readMeta){
 const e=manifest.entries.find(x=>x.path===p&&!x.deleted);if(!e||e.bytes>4*1024*1024)return null;
 const raw=await readMeta(e);if(!(raw instanceof Uint8Array)||raw.byteLength!==e.bytes||await hashBytes(raw)!==e.sha256)fail();
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
}
// Include exact cross-episode reused media referenced by target source/working
// JSON. Never resolve a path not already in the owner-pinned catalog. Excess
// or ambiguous metadata falls back to full rather than losing quality.
async function references(snap,targets,readMeta){
 const entries=new Map(snap.entries.map(x=>[x.path,x])),extra=new Set(),seen=new Set(),queue=[];
 for(const e of snap.entries){
  if(e.deleted||!e.path.endsWith('.json'))continue;
  const target=targets.some(id=>e.path.split('/').includes(id)||e.path.split('/').at(-1).startsWith(id+'.'));
  if(target||/^content\/(?:locales\/(?:ru|tg|uz)\/)?(?:voice-profile|expert-voice-profile|cta-lab)\.json$/.test(e.path))queue.push(e.path);
 }
 function resolve(value){
  if(typeof value!=='string'||value.length>500||/^https?:|^file:|^s3:|^r2:/i.test(value))return;
  const clean=value.replace(/\\/g,'/'),suffix=clean.includes('/hsk-tu-vous/')?clean.slice(clean.lastIndexOf('/hsk-tu-vous/')+'/hsk-tu-vous/'.length):clean.replace(/^\/+/,'');
  for(const p of [clean,suffix,'public/'+suffix]){
   if(entries.has(p)&&!entries.get(p).deleted){extra.add(p);if(p.endsWith('.json')&&!seen.has(p))queue.push(p);return}
  }
 }
 function walk(value){if(typeof value==='string')resolve(value);else if(Array.isArray(value))for(const x of value)walk(x);else if(value&&typeof value==='object')for(const x of Object.values(value))walk(x);}
 while(queue.length){
  const p=queue.shift();if(seen.has(p))continue;seen.add(p);
  if(seen.size>128||JSON.stringify([...extra]).length>48000)return null;
  const e=entries.get(p);if(!e||e.bytes>4*1024*1024)return null;
  const raw=await readMeta(e);if(!(raw instanceof Uint8Array)||raw.byteLength!==e.bytes||await hashBytes(raw)!==e.sha256)fail();
  try{walk(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)))}catch{return null}
 }
 return [...extra].sort();
}
export async function deriveWorkingSet({manifest,job,readMeta}){
 const name=kind(job),a=job.args??{},snap=(await verifiedSnapshotWeb(manifest)).value;
 let mode='full',targets=[];
 if(name===STANDALONE){if(!standaloneSpec(job.project))fail();mode='standalone';targets=[job.project];}
 else if(staticOnly.has(name))mode='static';
 else if(metaOnly.has(name)||name==='get_cta_learning_status'&&!a.date)mode='metadata';
 else if(metaArt.has(name))mode='metadata-art';
 else if(idTargets.has(name)){
  const id=job.tag==='current-preview-v1'?job.id:name==='prepare_expert_video'?a.contentId:a.id;
  if(slug(id)){mode='target';targets=[id]}
 }else if(dateTargets.has(name)&&a.slot!=='expert'){
  // Same exact calendar ID as original getCalendarItemByDate. Missing or
  // ambiguous source means full restore, never a guessed wrong episode.
  const c=await getMeta(snap,'content/calendar.json',readMeta);
  const rows=Array.isArray(c?.items)?c.items.filter(r=>r?.date===a.date):[];
  if(rows.length===1&&slug(rows[0].id)){mode='target';targets=[rows[0].id]}
 }
 if(mode==='target'){
  const extras=await references(snap,targets,readMeta);if(extras===null)return descriptor(snap,job,'full',[]);
  if(isCurrentVoice(name)){
   try{validateCurrentVoiceArgs(name,a)}catch{return descriptor(snap,job,'full',[])}
   if(name==='import_voice_artifacts'){
    for(const p of [a.audioPath,a.captionsPath]){
     if(!snap.entries.some(e=>e.path===p&&!e.deleted))return descriptor(snap,job,'full',[]);
     if(!extras.includes(p))extras.push(p);
    }
    extras.sort();
   }
  }
  return descriptor(snap,job,mode,targets,extras);
 }
 return descriptor(snap,job,mode,targets);
}
export async function verifyWorkingSet({manifest,job,workingSet}){
 const d=await descriptor(manifest,job,workingSet?.mode,workingSet?.targets,workingSet?.extras);
 if(JSON.stringify(d)!==JSON.stringify(workingSet))fail();
 return selected((await verifiedSnapshotWeb(manifest)).value.entries,d.mode,d.targets,d.extras);
}
export async function validateDerivedWorkingSet({manifest,job,workingSet,readMeta}){
 const d=await deriveWorkingSet({manifest,job,readMeta});if(JSON.stringify(d)!==JSON.stringify(workingSet))fail();return verifyWorkingSet({manifest,job,workingSet});
}
