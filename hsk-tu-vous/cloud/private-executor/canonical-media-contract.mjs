// Shared bounded owner-private media evidence contract. No general blob read.
import {dataPath} from './canonical-snapshot-contract.mjs';
export const MEDIA_READS=Object.freeze(['inspect_export','inspect_spoken_scene','get_expert_voice_sample']);
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const TAKE='[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9]{3}Z';
const EXPERT=new RegExp('^review/expert-[a-z0-9]+(?:-[a-z0-9]+)*(?:/(?:tg|uz))?/gemini-production/'+TAKE+'/(voice\\.mp3|captions\\.vtt)$');
const FRAME=/^review\/\.ai-control\/frames\/[a-f0-9]{64}\/take-[a-z0-9]+\/f-(\d+)-(full|phone)\.png$/i;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const fail=()=>{throw Error('invalid-read-media-artifact')};
const base=['origin','role','sha256','bytes','mimeType'];
function keys(x,wanted){return Object.keys(x).sort().join(',')===[...wanted].sort().join(',')}
export function normalizeReadArtifact(name,a){
 if(!plain(a)||!H(a.sha256)||!Number.isSafeInteger(a.bytes)||a.bytes<1)fail();
 const common={origin:a.origin,role:a.role,sha256:a.sha256,bytes:a.bytes,mimeType:a.mimeType};
 if(name==='get_expert_voice_sample'){
  if(!keys(a,[...base,'path'])||a.origin!=='snapshot'||!dataPath(a.path)||!EXPERT.test(a.path))fail();
  const audio=a.role==='expert-audio'&&a.path.endsWith('/voice.mp3')&&a.mimeType==='audio/mpeg'&&a.bytes<=4*1024*1024;
  const captions=a.role==='expert-captions'&&a.path.endsWith('/captions.vtt')&&a.mimeType==='text/vtt'&&a.bytes<=256*1024;
  if(!audio&&!captions)fail();return{...common,path:a.path};
 }
 if(name==='inspect_spoken_scene'){
  if(a.role!=='scene-frame'||a.mimeType!=='image/png'||a.bytes>4*1024*1024||!Number.isSafeInteger(a.frame)||a.frame<0||a.frame>108000||!['full','phone'].includes(a.view))fail();
  if(a.origin==='snapshot'){
   const m=typeof a.path==='string'&&FRAME.exec(a.path);
   if(!keys(a,[...base,'frame','view','path'])||!m||!dataPath(a.path)||Number(m[1])!==a.frame||m[2]!==a.view)fail();
   return{...common,frame:a.frame,view:a.view,path:a.path};
  }
  if(a.origin!=='derived'||!keys(a,[...base,'frame','view']))fail();
  return{...common,frame:a.frame,view:a.view};
 }
 fail();
}
export function readArtifacts(name,value=[]){
 if(!Array.isArray(value)||value.length>12)fail();
 if(!MEDIA_READS.includes(name)||name==='inspect_export'){if(value.length)fail();return[]}
 const rows=value.map(a=>normalizeReadArtifact(name,a));let total=0;
 const seen=new Set();
 for(const a of rows){
  const k=name==='inspect_spoken_scene'?a.frame+':'+a.view:a.role;
  if(seen.has(k))fail();seen.add(k);total+=a.bytes;
 }
 if(total>24*1024*1024)fail();
 if(name==='get_expert_voice_sample'&&rows.length!==0&&rows.length!==2)fail();
 if(name==='inspect_spoken_scene'){
  const frames=new Set(rows.map(a=>a.frame));if(frames.size>6||[...frames].some(f=>!seen.has(f+':full')||!seen.has(f+':phone')))fail();
 }
 return rows;
}

// Lightweight transport-level signature checks; the canonical Node handler
// independently verifies media/proof and computes the content hash.
export function validateReadArtifactBytes(a,b){
 if(!(b instanceof Uint8Array)||b.length!==a.bytes)fail();
 if(a.mimeType==='image/png'){
  const d=new DataView(b.buffer,b.byteOffset,b.byteLength),dims=a.view==='full'?[1080,1920]:[270,480];
  if(b.length<=33||d.getUint32(0)!==0x89504e47||d.getUint32(4)!==0x0d0a1a0a||d.getUint32(12)!==0x49484452||d.getUint32(16)!==dims[0]||d.getUint32(20)!==dims[1])fail();
 }else if(a.mimeType==='audio/mpeg'){
  if(b.length<4||!(b[0]===73&&b[1]===68&&b[2]===51||b[0]===255&&(b[1]&224)===224))fail();
 }else if(a.mimeType==='text/vtt'){
  if(!/^WEBVTT(?:\r?\n|$)/.test(new TextDecoder('utf-8',{fatal:true}).decode(b)))fail();
 }else fail();
 return b;
}
