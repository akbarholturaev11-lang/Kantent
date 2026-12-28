// Shared, environment-independent schema for the six-file historical parity rehearsal.
// A proof of historical reuse is not a proof of voice synthesis, assets inventory, or live publication.
export const REFERENCE_SOURCE='7a594c92e4e16d5ad056b58297da35a607328e49';
export const HISTORICAL_ARCHIVE='ec6afce3cc5255449b31fd53db58bdc82e830613';
export const REFERENCE_NAMES=Object.freeze(['authored.json','production-episode.json','cue-timeline.json','captions.srt','voice.mp3','video.mp4']);
const hash=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]+$/.test(x);
const int=(x,lo,hi)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const check=(ok,id)=>{if(!ok)throw Error('reference:'+id)};
export async function sha256Hex(bytes) {
  const raw=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(raw),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function decodeVerifiedReference(bytes,expected) {
  check(bytes instanceof Uint8Array&&int(bytes.byteLength,1,65536)&&hash(expected),'manifest-bytes');
  check(await sha256Hex(bytes)===expected,'manifest-sha');
  return normalizeReference(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
}
export function normalizeReference(m) {
  check(plain(m)&&m.schemaVersion===1&&m.state==='complete-private-reference-pack'&&m.sourceRevision===REFERENCE_SOURCE&&
    typeof m.sourceTreeClean==='boolean'&&m.verifiedEveryPart===true&&m.verifiedWholeMedia===true&&
    hash(m.approvalManifestSha256)&&hash(m.canonicalContentHash)&&hash(m.authoredCanonicalHash)&&
    (m.sourceTreeClean||hash(m.dirtySourceSha256))&&m.logicalFiles===6&&Array.isArray(m.files)&&m.files.length===6,'manifest');
  const byName=new Map(m.files.map(f=>[f?.name,f]));
  const first=byName.get(REFERENCE_NAMES[0]);
  const episode=/^content\/episodes\/([a-z0-9][a-z0-9-]{0,119})\.json$/.exec(first?.relativePath)?.[1];
  const prefix=/^(parity\/[a-z0-9-]{1,80}\/[a-f0-9]{64}\/)(?:authored\.json)$/.exec(first?.key)?.[1];
  check(episode&&prefix,'reference-root');
  const rel=[`content/episodes/${episode}.json`,...["production-episode.json","cue-timeline.json","captions.srt"].map(x=>`review/${episode}/instagram/${x}`),`public/generated/${episode}/instagram/voice.mp3`,`review/${episode}/instagram/video.mp4`];
  const files=REFERENCE_NAMES.map((name,i)=>{
    const f=byName.get(name);check(plain(f)&&f.relativePath===rel[i]&&int(f.bytes,1,16*1024*1024)&&hash(f.sha256),'logical-file');
    const direct=i<4;let parts;
    if(direct){
      check(!Object.hasOwn(f,'parts')&&f.key===prefix+name,'direct-object');
      parts=[{index:0,key:f.key,bytes:f.bytes,sha256:f.sha256}];
    }else{
      check(!Object.hasOwn(f,'key')&&Array.isArray(f.parts)&&int(f.parts.length,1,256),'part-list');
      const stem=name==='video.mp4'?'video':'voice';
      parts=f.parts.map((q,index)=>{
        check(plain(q)&&q.index===index&&hash(q.sha256)&&int(q.bytes,1,256*1024)&&q.key===prefix+stem+'.parts/'+String(index).padStart(4,'0')+'-'+q.sha256,'part');
        return {index,key:q.key,bytes:q.bytes,sha256:q.sha256};
      });
    }
    check(parts.reduce((sum,q)=>sum+q.bytes,0)===f.bytes,'file-byte-total');
    return {name,relativePath:rel[i],bytes:f.bytes,sha256:f.sha256,parts};
  });
  check(files.reduce((s,f)=>s+f.bytes,0)===m.totalSourceBytes&&files.reduce((s,f)=>s+f.parts.length,0)===m.storageObjectsBeforeManifest,'manifest-totals');
  return {sourceRevision:m.sourceRevision,sourceTreeClean:m.sourceTreeClean,dirtySourceSha256:m.dirtySourceSha256??null,
    totalBytes:m.totalSourceBytes,files};
}
