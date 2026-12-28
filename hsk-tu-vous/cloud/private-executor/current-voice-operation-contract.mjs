// Shared Worker/runner canonical voice operation scope. No external provider
// decision from tool arguments. Existing private snapshot CAS remains authority.
import {dataPath,ctaCachePath} from './canonical-snapshot-contract.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),ID=x=>typeof x==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const LANG=['ru','tg','uz'],DATE=/^\d{4}-\d{2}-\d{2}$/,TAKE=/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;
export const CURRENT_VOICE_NAMES=Object.freeze(['import_voice_artifacts','generate_voice']);
export const isCurrentVoice=name=>CURRENT_VOICE_NAMES.includes(name);
const fail=x=>{throw Error(x)};
export function validateCurrentVoiceArgs(name,a){
 if(!isCurrentVoice(name)||!a||typeof a!=='object'||Array.isArray(a)||!DATE.test(a.date??'')||!LANG.includes(a.language))fail('current-voice-args');
 if(name==='import_voice_artifacts'){
  if(Object.keys(a).sort().join(',')!=='audioPath,captionsPath,date,language'||!dataPath(a.audioPath)||!dataPath(a.captionsPath)||!/\.(mp3|wav)$/.test(a.audioPath)||!/\.(srt|vtt)$/.test(a.captionsPath))fail('current-voice-artifact-args');
 }else if(Object.keys(a).some(k=>!['date','language','forceNewTake'].includes(k))||a.forceNewTake!==undefined&&typeof a.forceNewTake!=='boolean')fail('current-voice-generate-args');
 return a;
}
export function voiceScopeFromCalendar(job,calendar,manifest){
 validateCurrentVoiceArgs(job.name,job.args);
 const rows=calendar?.items?.filter(x=>x.date===job.args.date);
 if(!Array.isArray(rows)||rows.length!==1||!ID(rows[0].id)||rows[0].status!=='planned')fail('current-voice-calendar');
 const id=rows[0].id,lang=job.args.language,promo=manifest.entries.some(e=>!e.deleted&&e.path==='content/promos/'+id+'.json');
 const review=promo?'review/promos/'+id+'/'+lang:'review/'+id+(lang==='ru'?'':'/'+lang);
 const generated=promo?'public/generated/promos/'+id+'/'+lang:'public/generated/'+(lang==='ru'?'':lang+'/')+id;
 const profile=(lang==='ru'?'content/':'content/locales/'+lang+'/')+'voice-profile.json';
 return{id,lang,review,generated,profile};
}
export function importVoicePaths(job,scope){
 return[scope.review+'/episode.json',scope.review+'/status.json',scope.review+'/gemini-word-timestamps'+job.args.captionsPath.slice(job.args.captionsPath.lastIndexOf('.')),
  scope.generated+'/voice'+job.args.audioPath.slice(job.args.audioPath.lastIndexOf('.'))];
}
function freshTakePath(p,scope){
 if(!p.startsWith(scope.review+'/gemini-production/'))return false;
 const r=p.slice((scope.review+'/gemini-production/').length).split('/');
 if(r.length<2||!TAKE.test(r[0])||r.some(x=>!x||x.startsWith('.')||/(?:approval|publication|credential|secret|token|\.env)/i.test(x)))return false;
 // Only canonical audio/timing/metadata/checkpoint diagnostic files, no
 // rendered video, image, script or arbitrary code. Same selected take.
 return /\.(?:wav|mp3|srt|vtt|json|txt)$/.test(r.at(-1));
}
export function voiceEffectAllowed({job,scope,value,p,before,after}){
 if(!dataPath(p)||!after)return false; // no destructive deletion in this lane
 if(value?.state==='blocked'||value?.reusedImportedVoice===true)return false;
 if(job.name==='import_voice_artifacts')return importVoicePaths(job,scope).includes(p);
 if(!['prepared-fresh-voice','voice-held-preserve-checkpoint'].includes(value?.state))return false;
 if(ctaCachePath(p))return !before;
 if(p==='review/.ai-control/provider-usage.jsonl'||p==='review/.ai-control/usage.jsonl')return true;
 if(p===scope.profile)return value.sampleProfile===scope.profile;
 if([scope.review+'/episode.json',scope.review+'/status.json',scope.review+'/tts-input.txt',scope.review+'/gemini-word-timestamps.vtt',scope.review+'/gemini-word-timestamps.srt',
  scope.generated+'/voice.mp3',scope.generated+'/voice.wav'].includes(p))return true;
 return freshTakePath(p,scope);
}
export function verifyVoiceOperationDelta({job,scope,snapshot,next,out,freshEnabled=false}){
 const v=out?.value,q=out?.receipt,old=new Map(snapshot.entries.map(e=>[e.path,e])),result=new Map(next.entries.map(e=>[e.path,e]));
 if(!q||!Array.isArray(q.delta)||!v||v.publicationAuthorized!==false||v.episodeId!==scope.id||v.language!==scope.lang)fail('current-voice-receipt');
 if(v.state==='blocked'||v.reusedImportedVoice===true){
  if(q.delta.length||q.nextDigest!==job.snapshotDigest||v.providerRequests!==0)fail('current-voice-readonly-effect');
  return true;
 }
 if(job.name==='import_voice_artifacts'){
  const a=old.get(job.args.audioPath),c=old.get(job.args.captionsPath),paths=importVoicePaths(job,scope);
  if(!a||a.deleted||!c||c.deleted||v.voiceReused!==true||v.providerRequests!==0||v.audioSha256!==a.sha256||v.captionsSha256!==c.sha256||
   result.get(paths[2])?.sha256!==c.sha256||result.get(paths[3])?.sha256!==a.sha256||!result.has(paths[0])||!result.has(paths[1]))fail('current-voice-import-receipt');
 }else if(!freshEnabled||!H(v.takeDigest)||!['prepared-fresh-voice','voice-held-preserve-checkpoint'].includes(v.state))fail('current-voice-fresh-receipt');
 if(q.delta.some(e=>e.deleted||!voiceEffectAllowed({job,scope,value:v,p:e.path,before:old.get(e.path)?.deleted?undefined:old.get(e.path),after:e})))fail('current-voice-delta-scope');
 // New CTA cache entry must be complete, never overwrite existing records.
 const dirs=new Set(q.delta.filter(e=>ctaCachePath(e.path)).map(e=>e.path.split('/').slice(0,2).join('/')));
 for(const dir of dirs)for(const n of ['voice.wav','words.json','captions.vtt','receipt.json'])if(!q.delta.some(e=>e.path===dir+'/'+n&&!e.deleted)||old.has(dir+'/'+n))fail('current-voice-cache-incomplete');
 return true;
}
