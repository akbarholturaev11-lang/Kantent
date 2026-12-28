import test from 'node:test';import assert from 'node:assert/strict';
import {planArchiveImport,planVerifiedArchive} from './canonical-archive-import.mjs';
import {hashBytes} from './canonical-snapshot-contract.mjs';
const enc=new TextEncoder(),H=s=>hashBytes(enc.encode(s)),rev='f'.repeat(40),uz='e'.repeat(40),gr='d'.repeat(40),releaseRevision='b'.repeat(64),ownerId='synthetic_owner';
async function fixture(){
 const tree=(id,sourceRevision)=>({id,sourceRevision}),tr=[tree('primary',rev),tree('uzbek',uz),tree('growth-ci',gr)];
 const file=async(tree,path,content,bytes=content.length)=>({tree,sourceRevision:tr.find(t=>t.id===tree).sourceRevision,tier:'A',locale:'unspecified',path:'hsk-tu-vous/'+path,bytes,sha256:await H(content)});
 const files=await Promise.all([file('primary','content/calendar.json','primary'),file('uzbek','content/calendar.json','old-do-not-replace'),
 file('primary','public/branding/hsk-ai-logo-1024.png','logo'),file('primary','public/sfx/live/manifest.json','sfx'),file('primary','content/visual-system.json','stale-image-policy'),
 file('uzbek','review/other/uz/captions.srt','uniq'),file('primary','review/one/video.mp4','same-large',300*1024*1024),
 file('primary','review/two/video.mp4','same-large',300*1024*1024),file('growth-ci','public/generated/third/audio.wav','audio')]);
 const shared=files.filter(f=>f.path.includes('/public/branding/')||f.path.includes('/public/sfx/')).map(f=>({path:f.path.slice(12),bytes:f.bytes,sha256:f.sha256}));
 const keyid=await H('original-owner-journal'),m={version:1,sourceManifestSha256:keyid,trees:tr,files},raw=enc.encode(JSON.stringify(m)),archiveSha=await hashBytes(raw);
 const selection={tree:'primary',sourceRevision:rev,locales:['ru-RU','tg-TJ','uz-UZ'],episodeIds:[],workingSet:'active-archive',supplements:[{tree:'uzbek',sourceRevision:uz},{tree:'growth-ci',sourceRevision:gr}],sharedAssetsManifestSha256:await H(JSON.stringify(shared))};
 const bucket={get:async k=>k==='archive/v1/snapshots/'+keyid+'/manifest.json'?{size:raw.length,arrayBuffer:async()=>raw.buffer}:null};
 return {bucket,ownerId,releaseRevision,archiveSha,archiveKeyId:keyid,selection,m};
}
test('owner-pinned index key is not its content hash; current source wins and other versions remain in immutable archive',async()=>{
 const f=await fixture(),q=await planArchiveImport(f);assert.notEqual(f.archiveKeyId,f.archiveSha);
 assert.equal(q.plan.shadowedCount,1);assert.ok(q.manifest.entries.some(e=>e.path==='review/other/uz/captions.srt'));assert.ok(q.manifest.entries.some(e=>e.path==='public/generated/third/audio.wav'));
 assert.equal(q.manifest.entries.find(e=>e.path==='content/calendar.json').sha256,await H('primary'));
 assert.ok(!q.manifest.entries.some(e=>e.path==='content/visual-system.json'));assert.equal(q.manifest.entries.filter(e=>e.sha256===undefined).length,0);
 assert.ok(q.manifest.entries.reduce((n,e)=>n+e.bytes,0)>512*1024**2);assert.equal(q.objects.filter(o=>o.bytes===300*1024**2).length,1);
 await assert.rejects(()=>planArchiveImport({...f,archiveSha:'a'.repeat(64)}),/integrity/);
 await assert.rejects(()=>planArchiveImport({...f,archiveKeyId:'a'.repeat(64)}),/missing/);
 await assert.rejects(()=>planVerifiedArchive({...f,m:{...f.m,sourceManifestSha256:'a'.repeat(64)}}),/archive-manifest/);
 await assert.rejects(()=>planVerifiedArchive({...f,selection:{...f.selection,supplements:[{tree:'growth-ci',sourceRevision:uz}]}}),/archive-manifest/);
});
test('different sizes for the same content hash and duplicate records within one source are rejected',async()=>{
 const f=await fixture();
 await assert.rejects(()=>planVerifiedArchive({...f,m:{...f.m,files:[...f.m.files,f.m.files[0]]}}),/selected-path/);
 const files=structuredClone(f.m.files);files.find(f=>f.path.endsWith('two/video.mp4')).bytes--;
 await assert.rejects(()=>planVerifiedArchive({...f,m:{...f.m,files}}),/archive-digest-size/);
});