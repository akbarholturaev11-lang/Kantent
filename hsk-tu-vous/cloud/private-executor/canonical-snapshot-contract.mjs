import {standalonePath} from './standalone-project-contract.mjs';
import {isPinnedCurrentSourceFile} from '../../scripts/current-static-source.mjs';
// Environment-independent private snapshot contract shared by Worker and Node runner.
const HASH=/^[a-f0-9]{64}$/;
const ID=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const hex=x=>typeof x==='string'&&HASH.test(x),id=x=>typeof x==='string'&&ID.test(x);
const fail=code=>{throw Error(code)};
const compare=(a,b)=>a.path<b.path?-1:a.path>b.path?1:0;
const MAX_BYTES=512*1024*1024;
// Metadata references, not one Worker allocation. Blob transfer remains streamed.
const MAX_CATALOG_BYTES=8*1024*1024*1024;
export const ctaCachePath=x=>typeof x==='string'&&/^\.cta-voice-cache\/[a-f0-9]{64}\/(?:voice\.wav|words\.json|captions\.vtt|receipt\.json)$/.test(x);
export const dataPath=x=>x==='review/.publication-paused'||standalonePath(x)||ctaCachePath(x)||typeof x==='string'&&x.length<=450&&!isPinnedCurrentSourceFile(x)&&/^(?:content|review|public\/(?:generated|lesson-art|promo-art|promo-captures|cta|branding|sfx))\//.test(x)&&
  x.split('/').every(p=>/^[a-zA-Z0-9._-]+$/.test(p)&&p!=='.'&&p!=='..'&&!/^\.(?:git|env)(?:\.|$)/i.test(p))&&
  /\.(?:json|jsonl|txt|md|srt|vtt|mp3|wav|aac|m4a|mp4|png|jpe?g|webp|gif|svg|webm|ico|woff2?|ttf|otf)$/i.test(x);

export function normalizedSnapshot(manifest){
 if(!plain(manifest)||Object.keys(manifest).sort().join(',')!=='entries,ownerId,sourceRevision,version'||manifest.version!==1||!id(manifest.ownerId)||!hex(manifest.sourceRevision)||
   !Array.isArray(manifest.entries)||manifest.entries.length>50000)fail('snapshot-shape');
 let total=0;const seen=new Set();
 const entries=manifest.entries.map(e=>{
  if(!plain(e)||!dataPath(e.path)||seen.has(e.path))fail('snapshot-path');
  seen.add(e.path);
  if(e.deleted===true&&Object.keys(e).sort().join(',')==='deleted,path')return{path:e.path,deleted:true};
  if(Object.keys(e).sort().join(',')!=='bytes,path,sha256'||!hex(e.sha256)||!Number.isSafeInteger(e.bytes)||e.bytes<0||e.bytes>MAX_BYTES)fail('snapshot-entry');
  total+=e.bytes;if(total>MAX_CATALOG_BYTES)fail('workspace-quota');return{path:e.path,bytes:e.bytes,sha256:e.sha256};
 });
 const value={version:1,ownerId:manifest.ownerId,sourceRevision:manifest.sourceRevision,entries:entries.sort(compare)};
 return value;
}

export async function hashBytes(bytes){
 const d=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(d),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function verifiedSnapshotWeb(manifest){
 const value=normalizedSnapshot(manifest);
 return {value,digest:await hashBytes(new TextEncoder().encode(JSON.stringify(value)))};
}
