// Node-only current native media QA adapter. The canonical MCP handler
// remains the authority for scene/cue/voice validation. Here we constrain
// private snapshot material and derived read effects, not production.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {dataPath} from './canonical-snapshot-contract.mjs';
import {readArtifacts,MEDIA_READS} from './canonical-media-contract.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ID=/^[a-z0-9][a-z0-9-]{0,119}$/;
const LANG=['ru','tg','uz'],PLAT=['instagram','youtube','facebook','tiktok','threads'];
const USAGE='review/.ai-control/usage.jsonl';
const FOLDER=/^review\/\.ai-control\/frames\/[a-f0-9]{64}\/take-[a-z0-9]+$/i;
const FILE=/^(f-(\d+)-(full|phone)\.png|proof\.json)$/;
const fail=x=>{throw Error(x)};
const matches=(x,y)=>x?.sha256===y?.sha256&&x?.bytes===y?.bytes;
const snapshotMap=manifest=>new Map(manifest.entries.filter(e=>!e.deleted).map(e=>[e.path,e]));
async function optionalBytes(file,max){
 const s=await fs.lstat(file).catch(e=>{if(e.code==='ENOENT')return null;throw e});
 if(!s)return null;
 if(!s.isFile()||s.isSymbolicLink()||s.size>max)fail('media-material-too-large-or-link');
 return fs.readFile(file);
}
const blocked=(reason,missing=[])=>({reason,missing,publicationAuthorized:false,mediaAvailable:false});
export async function prepareMediaRead(workspace,manifest,job){
 if(!MEDIA_READS.includes(job.name))return null;
 const entries=snapshotMap(manifest),has=p=>dataPath(p)&&entries.has(p);
 const args=job.args??{},language=args.language??'ru';
 if(!LANG.includes(language))fail('media-language');
 const missing=[],need=p=>{if(!has(p))missing.push(p)};
 if(job.name==='get_expert_voice_sample'){
  const content=language==='ru'?'content':'content/locales/'+language;
  const profilePath=content+'/expert-voice-profile.json';
  need(profilePath);need(content+'/voice-profile.json');
  if(missing.length)return{blocked:blocked('verified-expert-profile-unavailable',missing)};
  const profile=JSON.parse((await optionalBytes(path.join(workspace,profilePath),1024*1024)).toString('utf8'));
  if(!/^expert-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(profile.sampleEpisodeId??''))return{blocked:blocked('expert-voice-sample-not-selected')};
  const review='review/'+profile.sampleEpisodeId+(language==='ru'?'':'/'+language);
  need(review+'/episode.json');need(review+'/gemini-word-timestamps.vtt');
  need('public/generated/'+(language==='ru'?'':language+'/')+profile.sampleEpisodeId+'/voice.mp3');
  // Canonical handler selects and validates the exact kept take and metadata.
  if(missing.length)return{blocked:blocked('verified-expert-audition-unavailable',missing)};
  return{entries};
 }
 const id=args.id,platform=job.name==='inspect_export'?(args.platform??'instagram'):'instagram';
 if(typeof id!=='string'||!ID.test(id)||!PLAT.includes(platform)||!LANG.includes(args.language))fail('media-scope');
 const promo='review/promos/'+id,exists=await fs.lstat(path.join(workspace,promo)).then(s=>s.isDirectory()&&!s.isSymbolicLink()).catch(e=>{if(e.code==='ENOENT')return false;throw e});
 const base=exists?promo+'/'+language:'review/'+id+(language==='ru'?'':'/'+language);
 const dir=base+(platform==='instagram'?'':'/'+platform);
 for(const n of ['episode.json','cue-timeline.json','content-identity.json','video.mp4'])need(dir+'/'+n);
 if(missing.length)return{blocked:blocked('verified-media-package-unavailable',missing)};
 const episode=JSON.parse((await optionalBytes(path.join(workspace,dir,'episode.json'),4*1024*1024)).toString('utf8'));
 if(typeof episode.audioSrc!=='string'||!episode.audioSrc.startsWith('generated/')||!dataPath('public/'+episode.audioSrc))fail('media-audio-path');
 need('public/'+episode.audioSrc);
 if(missing.length)return{blocked:blocked('verified-voice-unavailable',missing)};
 const usageBefore=job.name==='inspect_spoken_scene'?await optionalBytes(path.join(workspace,USAGE),8*1024*1024):null;
 return{entries,usageBefore:usageBefore??Buffer.alloc(0)};
}
function png(bytes,view){
 const dims=view==='full'?[1080,1920]:[270,480];
 return bytes.length>33&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR'&&bytes.readUInt32BE(16)===dims[0]&&bytes.readUInt32BE(20)===dims[1];
}
async function exactFile(workspace,rel,entry,max){
 if(!dataPath(rel)||!entry||entry.bytes>max)fail('media-artifact-bound');
 const p=path.join(workspace,rel),s=await fs.lstat(p);
 if(!s.isFile()||s.isSymbolicLink()||s.size!==entry.bytes||!((await fs.realpath(p)).startsWith(workspace+path.sep)))fail('media-artifact-path');
 const bytes=await fs.readFile(p);
 if(bytes.length!==entry.bytes||sha(bytes)!==entry.sha256)fail('media-artifact-bytes');
 return bytes;
}
function mp3(b){return b.length>=4&&(b.subarray(0,3).toString('ascii')==='ID3'||b[0]===0xff&&(b[1]&0xe0)===0xe0);}
export async function expertReadArtifacts(workspace,context,value){
 const list=[];
 for(const [role,p,h,mime,max] of [
  ['expert-audio',value.sampleAudio,value.audioSha256,'audio/mpeg',4*1024*1024],
  ['expert-captions',value.sampleCaptions,value.captionsSha256,'text/vtt',256*1024]
 ]){
  const entry=context.entries.get(p);
  if(!entry||entry.sha256!==h)fail('expert-artifact-not-in-owner-snapshot');
  const b=await exactFile(workspace,p,entry,max);
  if(role==='expert-audio'?!mp3(b):!/^WEBVTT(?:\r?\n|$)/.test(b.toString('utf8')))fail('expert-artifact-format');
  list.push({origin:'snapshot',role,sha256:h,bytes:entry.bytes,mimeType:mime,path:p});
 }
 if(!context.entries.has(value.metadataPath))fail('expert-metadata-not-in-owner-snapshot');
 return readArtifacts('get_expert_voice_sample',list);
}
async function verifyUsage(workspace,context,job){
 const after=await optionalBytes(path.join(workspace,USAGE),8*1024*1024),before=context.usageBefore;
 if(!after||after.length<=before.length||!after.subarray(0,before.length).equals(before))fail('unexpected-qa-usage-effect');
 const suffix=after.subarray(before.length).toString('utf8');
 const rows=suffix.trimEnd().split('\n');
 if(rows.length!==1)fail('unexpected-qa-usage-effect');
 const row=JSON.parse(rows[0]);
 const keys=['at','operation','language','job','ok','reused','durationMs','ownerMs','questions','waitMs','inputTokens','cachedTokens','outputTokens','spend'];
 if(Object.keys(row).sort().join()!==keys.sort().join()||row.operation!=='scene'||row.language!==job.args.language||!H(row.job)||typeof row.ok!=='boolean'||typeof row.reused!=='boolean'||!Number.isFinite(row.durationMs)||row.durationMs<0||
   ['ownerMs','questions','waitMs','inputTokens','cachedTokens','outputTokens','spend'].some(k=>row[k]!==null))fail('unexpected-qa-usage-effect');
}
export async function sceneReadArtifacts({workspace,context,job,value,before,after,storeBlob}){
 const added=new Map();let usageChanged=false;
 for(const p of new Set([...before.keys(),...after.keys()])){
  const a=before.get(p),b=after.get(p);if(matches(a,b))continue;
  if(p===USAGE){if(!b)fail('unexpected-qa-effect');usageChanged=true;continue}
  const dir=path.posix.dirname(p),name=path.posix.basename(p);
  if(a||!b||!FOLDER.test(dir)||!FILE.test(name)||b.bytes>4*1024*1024)fail('unexpected-qa-effect');
  added.set(p,b);
 }
 if(usageChanged)await verifyUsage(workspace,context,job);
 const groups=new Set([...added.keys()].map(p=>path.posix.dirname(p)));
 if(groups.size>1||added.size>13)fail('unexpected-qa-effect');
 if(!value.folder){
  // seenEvidence can legitimately generate an identical private proof before
  // returning unchanged; discard those exact derived outputs, never persist.
  if(added.size&&!value.unchanged)fail('unexpected-qa-effect');
  if(added.size){const folder=[...groups][0];if(!added.has(folder+'/proof.json'))fail('missing-qa-proof');}
  return[];
 }
 const folder=value.folder;
 if(typeof folder!=='string'||!FOLDER.test(folder)||groups.size&&![...groups].includes(folder)||!H(value.evidence)||value.requiresModelReview!==true||
   !Array.isArray(value.frames)||value.frames.length<1||value.frames.length>6||new Set(value.frames).size!==value.frames.length||
   value.frames.some(n=>!Number.isSafeInteger(n)||n<0||n>108000))fail('invalid-qa-result');
 const expected=value.frames.flatMap(frame=>['full','phone'].map(view=>({frame,view,name:'f-'+frame+'-'+view+'.png'})));
 const proofRel=folder+'/proof.json',proofEntry=after.get(proofRel);
 const proof=JSON.parse((await exactFile(workspace,proofRel,proofEntry,256*1024)).toString('utf8'));
 if(!proof.files||!proof.metrics||JSON.stringify(proof.metrics)!==JSON.stringify(value.metrics)||
   Object.keys(proof.files).sort().join()!==expected.map(r=>r.name).sort().join())fail('invalid-qa-proof');
 if(added.size&&[...added.keys()].some(p=>p!==proofRel&&!expected.some(e=>p===folder+'/'+e.name)))fail('unexpected-qa-effect');
 const list=[];
 for(const e of expected){
  const rel=folder+'/'+e.name,entry=after.get(rel);
  if(!entry||proof.files[e.name]!==entry.sha256)fail('qa-proof-hash');
  const b=await exactFile(workspace,rel,entry,4*1024*1024);
  if(!png(b,e.view))fail('qa-frame-format');
  const common={role:'scene-frame',sha256:entry.sha256,bytes:entry.bytes,mimeType:'image/png',frame:e.frame,view:e.view};
  if(matches(context.entries.get(rel),entry)){list.push({origin:'snapshot',...common,path:rel});continue}
  if(!added.has(rel)||typeof storeBlob!=='function')fail('private-qa-blob-receipt-required');
  const receipt=await storeBlob({ownerId:job.ownerId,sha256:entry.sha256,bytes:b});
  if(receipt?.ownerId!==job.ownerId||receipt?.sha256!==entry.sha256||receipt?.bytes!==entry.bytes)fail('private-qa-blob-receipt-invalid');
  list.push({origin:'derived',...common});
 }
 return readArtifacts(job.name,list);
}
