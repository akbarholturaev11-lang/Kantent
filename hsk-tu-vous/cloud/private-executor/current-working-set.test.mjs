import test from 'node:test';
import assert from 'node:assert/strict';
import {hashBytes,verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
import {deriveWorkingSet,verifyWorkingSet,validateDerivedWorkingSet} from './current-working-set.mjs';
import {nextSmallPack,loadSmallPack,decodeSmallPack,SMALL_PACK_BYTES} from './current-small-pack.mjs';
const enc=new TextEncoder(),hash=x=>hashBytes(enc.encode(x));
test('5198-path synthetic 2.3GB catalog: exact static, global metadata, target, reused cross-ID media and full fallback',async()=>{
 const bytes=new Map(),entries=[];
 async function text(p,obj){const b=enc.encode(JSON.stringify(obj)),sha256=await hashBytes(b);entries.push({path:p,sha256,bytes:b.length});bytes.set(sha256,b);}
 async function ref(p,size){entries.push({path:p,sha256:await hash(p),bytes:size})}
 await text('content/calendar.json',{items:[{date:'2026-12-28',id:'target'}]});
 await text('review/target/episode.json',{audioSrc:'generated/reused/voice.wav',art:'public/lesson-art/other-frame.png'});
 await text('review/target/status.json',{stage:'voice-and-captions-imported'});
 await ref('review/target/video.mp4',19*1024*1024+71);
 await ref('public/generated/reused/voice.wav',19*1024*1024+41);
 await ref('review/imported-source/audio.mp3',123456);
 await ref('review/imported-source/captions.srt',1234);
 await ref('public/lesson-art/other-frame.png',1000);
 await ref('public/branding/logo.png',1024);
 await ref('public/sfx/live/effect.wav',2048);
 await ref('.cta-voice-cache/'+'e'.repeat(64)+'/voice.wav',4096);
 for(let i=0;i<1000;i++)await text('review/other-'+i+'/status.json',{stage:'planned',i});
 for(let i=entries.length;i<5198;i++)await ref('review/other-'+i+'/video.mp4',550000);
 const manifest={version:1,ownerId:'synthetic-catalog',sourceRevision:'a'.repeat(64),entries};
 const snap=await verifiedSnapshotWeb(manifest);assert.equal(snap.value.entries.length,5198);
 assert.ok(entries.reduce((n,x)=>n+x.bytes,0)>2*1024*1024*1024);
 const job=(name,args={},tag)=>({name,args,tag,snapshotDigest:snap.digest,digest:'b'.repeat(64)});
 const derive=j=>deriveWorkingSet({manifest,job:j,readMeta:async e=>{assert.ok(bytes.has(e.sha256),'unexpected metadata ref');return bytes.get(e.sha256)}});
 const easy=job('recommend_skills'),s=await derive(easy);assert.equal(s.mode,'static');assert.equal(s.objects,0);
 const routine=job('list_planned_dates'),m=await derive(routine);assert.equal(m.mode,'metadata');assert.ok(m.paths>=1003);assert.ok(m.uniqueBytes<1024*1024);
 const target=job('get_video_status',{date:'2026-12-28'}),d=await derive(target);assert.equal(d.mode,'target');
 assert.ok(d.extras.includes('public/generated/reused/voice.wav'));const selected=await verifyWorkingSet({manifest,job:target,workingSet:d});
 assert.ok(selected.some(x=>x.path==='review/target/video.mp4'&&x.bytes>19*1024*1024));assert.ok(selected.some(x=>x.path==='public/generated/reused/voice.wav'));
 assert.ok(selected.some(x=>x.path==='public/branding/logo.png'));assert.ok(!selected.some(x=>x.path==='review/other-5197/video.mp4'));
 assert.equal((await validateDerivedWorkingSet({manifest,job:target,workingSet:d,readMeta:e=>bytes.get(e.sha256)})).length,selected.length);
 await assert.rejects(()=>verifyWorkingSet({manifest,job:target,workingSet:{...d,targets:['other-5197']}}),/current_working_set/);
 // A correctly hashed but wrongly reduced descriptor is not enough: the
 // private runner derives original dependencies independently before execution.
 const forged=await derive({...target,name:'recommend_skills'});assert.equal((await verifyWorkingSet({manifest,job:target,workingSet:forged})).length,0);
 await assert.rejects(()=>validateDerivedWorkingSet({manifest,job:target,workingSet:forged,readMeta:e=>bytes.get(e.sha256)}),/current_working_set/);
 const voice=job('generate_voice',{date:'2026-12-28',language:'ru'}),voiceSet=await derive(voice);
 assert.equal(voiceSet.mode,'target');assert.ok(voiceSet.extras.includes('public/generated/reused/voice.wav'));
 const imported=job('import_voice_artifacts',{date:'2026-12-28',language:'ru',audioPath:'review/imported-source/audio.mp3',captionsPath:'review/imported-source/captions.srt'});
 const importedSet=await derive(imported),voicePaths=await validateDerivedWorkingSet({manifest,job:imported,workingSet:importedSet,readMeta:e=>bytes.get(e.sha256)});
 assert.equal(importedSet.mode,'target');assert.ok(voicePaths.some(x=>x.path===imported.args.audioPath));assert.ok(voicePaths.some(x=>x.path===imported.args.captionsPath));
 assert.ok(!voicePaths.some(x=>x.path==='review/other-5197/video.mp4'));
 const absent=await derive({...imported,args:{...imported.args,audioPath:'review/missing/audio.mp3'}});assert.equal(absent.mode,'full');
 const fallback=await derive(job('record_zernio_publication'));assert.equal(fallback.mode,'full');assert.equal(fallback.paths,5198);
 const ambiguous=await derive(job('prepare_video_for_date',{date:'1900-01-01'}));assert.equal(ambiguous.mode,'full');
});
test('bounded small-object pack exact identities, bytes, order, tamper and no large buffering',async()=>{
 const refs=[],blobs=new Map();
 for(let i=0;i<35;i++){const b=new Uint8Array(33000).fill(i),sha256=await hashBytes(b);refs.push({sha256,bytes:b.length});blobs.set(sha256,b)}
 refs.push({sha256:'f'.repeat(64),bytes:19*1024*1024});
 const group=nextSmallPack(refs,0);assert.ok(group.length>1);assert.ok(group.reduce((n,x)=>n+x.bytes,0)<=SMALL_PACK_BYTES);
 const packed=await loadSmallPack(group,e=>blobs.get(e.sha256)),out=decodeSmallPack(packed,refs);
 assert.deepEqual(out.map(e=>e.sha256),group.map(e=>e.sha256));
 for(const e of out)assert.equal(await hashBytes(e.data),e.sha256);
 assert.throws(()=>decodeSmallPack({...packed,items:[...packed.items,{...packed.items[0]}]},refs),/current_small_pack/);
 assert.throws(()=>decodeSmallPack({...packed,items:packed.items.map((e,i)=>i===0?{...e,sha256:'c'.repeat(64)}:e)},refs),/current_small_pack/);
 assert.deepEqual(nextSmallPack(refs,refs.length-1),[]);
});
