import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {canonicalJob,prepareCanonicalTask} from './canonical-workspace.mjs';
import {readArtifacts,validateReadArtifactBytes} from './canonical-media-contract.mjs';
import {sceneReadArtifacts} from './canonical-media-qa.mjs';
import {compileCueTimeline} from '../../scripts/compile-cue-timeline.mjs';
import {narrationHash} from '../../scripts/lib.mjs';
import {expertSourceIdentity} from '../../scripts/expert-source.mjs';
import {recordExpertVoiceChoice,authorizeExpertAudition} from '../../scripts/expert-audition.mjs';
import {resolveExpertCandidate} from '../../scripts/expert-voice.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const revision='b'.repeat(64),ownerId='fixture-owner',epoch=1,hash=x=>createHash('sha256').update(x).digest('hex');
const json=async p=>JSON.parse(await fs.readFile(path.join(root,p),'utf8'));
const proof=async q=>({...q,verified:true,scopes:['kantent.read']});
const ff=(...args)=>execFileSync('ffmpeg',['-v','error','-nostdin',...args],{stdio:'pipe'});
async function fixture(t){
 const local=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-current-media-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const manifest={version:1,ownerId,sourceRevision:revision,entries:[]},blobs=new Map();
 const add=(p,x)=>{const b=Buffer.isBuffer(x)?x:Buffer.from(typeof x==='string'?x:JSON.stringify(x));const h=hash(b);manifest.entries.push({path:p,bytes:b.length,sha256:h});blobs.set(h,b);return b};
 const run=async(name,args)=>{const job=await canonicalJob({name,args,manifest,epoch});return prepareCanonicalTask({job,manifest,sourceRoot:root,sourceRevision:revision,scratch:local,authorize:proof,loadBlob:async(_o,h)=>blobs.get(h),storeBlob:async({ownerId,sha256,bytes})=>{blobs.set(sha256,bytes);return{ownerId,sha256,bytes:bytes.length}}})};
 return {local,manifest,blobs,add,run};
}
test('missing verified owner inputs are explicit unavailable, not synthetic success',async t=>{
 const f=await fixture(t);
 for(const [name,args] of [['inspect_export',{id:'synthetic-fixture',language:'ru'}],['inspect_spoken_scene',{id:'synthetic-fixture',language:'ru',query:'слово'}],['get_expert_voice_sample',{language:'ru'}]]){
  const out=await f.run(name,args);assert.equal(out.state,'verified');assert.equal(out.value.mediaAvailable,false);assert.ok(out.value.missing.length);assert.equal(out.value.publicationAuthorized,false);
 }
});
test('actual canonical inspect_export and scene no-bound-event from isolated synthetic audio/video package',async t=>{
 const f=await fixture(t),id='synthetic-fixture',base='review/'+id;
 const audio=path.join(f.local,'voice.mp3'),video=path.join(f.local,'video.mp4');
 ff('-f','lavfi','-i','sine=frequency=440:duration=1','-c:a','libmp3lame',audio);
 ff('-f','lavfi','-i','color=c=blue:s=1080x1920:r=30:d=1','-f','lavfi','-i','sine=frequency=440:duration=1','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac','-shortest',video);
 const a=f.add('public/generated/'+id+'/voice.mp3',await fs.readFile(audio)),v=f.add(base+'/video.mp4',await fs.readFile(video));
 const identity={id,language:'ru',type:'lesson',sourceHash:hash('synthetic-fixture'),platform:'instagram',videoSha256:hash(v)};
 const episode={id,date:'2026-01-01',languageCode:'ru-RU',motionDesign:true,motionDesignStyle:'le-context-v1',captionSource:'gemini-word-timestamps',
  scenes:[{id:'lesson',kind:'example',narration:'всё хорошо',startMs:0,endMs:1000,durationFrames:30,motionBeats:[{id:'all',kind:'meaning',cueText:'всё'}]}],
  captions:[{text:'все',startMs:100,endMs:300},{text:'хорошо',startMs:400,endMs:800}],
  audioSrc:'generated/'+id+'/voice.mp3',audioSha256:hash(a),contentIdentity:identity};
 episode.voiceTextHash=narrationHash(episode);
 f.add(base+'/episode.json',episode);f.add(base+'/content-identity.json',identity);f.add(base+'/cue-timeline.json',compileCueTimeline(episode,{presentationPolicy:(await json('content/visual-system.json')).lessonPresentation}));
 const out=await f.run('inspect_export',{id,language:'ru'});assert.equal(out.state,'verified');assert.equal(out.value.id,id);assert.equal(out.value.words,2);assert.deepEqual(out.value.stale,[]);assert.equal(out.value.publicationAuthorized,false);
 const scene=await f.run('inspect_spoken_scene',{id,language:'ru',query:'хорошо'});assert.equal(scene.state,'verified');assert.equal(scene.value.reason,'no-bound-event');assert.equal(scene.value.mediaAvailable,false);assert.deepEqual(scene.artifacts,[]);
});
test('actual canonical Expert preserved audition has exact synthetic MP3/VTT hashes, no provider',async t=>{
 const f=await fixture(t),calendar=await json('content/calendar.json'),id=calendar.expertQueue.items[0].id,source=await json('content/episodes/'+id+'.json'),primary=await json('content/voice-profile.json');
 const policy=(await json('content/creative-formats.json')).expertPolicy,date='2026-12-02T00:00:00Z';
 const choice=recordExpertVoiceChoice({scope:'expert',locale:'ru-RU',status:'unselected'},'ru',{ownerWording:'synthetic fixture only',voiceName:'OtherVoice',provider:primary.provider,ttsModel:primary.ttsModel});
 const candidate=resolveExpertCandidate(choice,primary,'ru'),profile=authorizeExpertAudition(choice,primary,'ru',id,policy,{source:'synthetic fixture',finding:'synthetic only',checkedAt:date,configHash:candidate.configHash},'synthetic fixture',date);
 f.add('content/voice-profile.json',primary);f.add('content/expert-voice-profile.json',profile);
 const folder='review/'+id+'/gemini-production/2026-12-02T00-00-00-000Z',file=path.join(f.local,'voice.mp3');
 ff('-f','lavfi','-i','sine=frequency=440:duration=1','-c:a','libmp3lame',file);
 const audio=await fs.readFile(file),vtt='WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nслово\n',voiceTextHash=narrationHash(source);
 const episode={...source,contentIdentity:expertSourceIdentity(source,'ru'),voiceLocale:'ru-RU',voiceProfileId:profile.profileId,voiceProvider:profile.provider,voiceTextHash,audioSrc:'generated/'+id+'/voice.mp3',audioSha256:hash(audio),captionSource:'gemini-word-timestamps',captions:[{text:'слово',startMs:0,endMs:1000}]};
 const metadata={production:true,status:'ready-for-owner-audition',sampleOnly:true,episodeId:id,episodeNarrationHash:voiceTextHash,voiceProfileId:profile.profileId,languageCode:profile.locale,provider:profile.provider,ttsModel:profile.ttsModel,transcriptionModel:profile.transcriptionModel,voice:profile.voiceName,apiTransport:profile.transport,ttsTransport:profile.transport,transcriptionTransport:profile.transport,captionWordCount:1,mp3Sha256:hash(audio),captionsSha256:hash(vtt)};
 f.add(folder+'/voice.mp3',audio);f.add(folder+'/captions.vtt',vtt);f.add(folder+'/metadata.json',metadata);f.add('public/'+episode.audioSrc,audio);f.add('review/'+id+'/gemini-word-timestamps.vtt',vtt);f.add('review/'+id+'/episode.json',episode);
 const out=await f.run('get_expert_voice_sample',{language:'ru'});assert.equal(out.state,'verified');assert.equal(out.value.mediaAvailable,true);assert.equal(out.value.audioSha256,hash(audio));assert.equal(out.value.captionsSha256,hash(vtt));
 assert.equal(out.artifacts.length,2);for(const e of out.artifacts){assert.equal(e.origin,'snapshot');assert.ok(validateReadArtifactBytes(e,f.blobs.get(e.sha256)));}
});
test('bounded derived frame proof verifies exact hashes, dimensions, paired views and rejects unrelated effects',async t=>{
 const f=await fixture(t),folder='review/.ai-control/frames/'+hash('fixture')+'/take-1',base=path.join(f.local,folder);await fs.mkdir(base,{recursive:true});
 const after=new Map(),before=new Map(),files={},metrics={voice:{ok:true},master:{ok:true}};
 for(const [view,size] of [['full','1080x1920'],['phone','270x480']]){
  const name='f-1-'+view+'.png',p=path.join(base,name);ff('-f','lavfi','-i','color=c=blue:s='+size,'-frames:v','1','-threads','1',p);const b=await fs.readFile(p);after.set(folder+'/'+name,{sha256:hash(b),bytes:b.length});files[name]=hash(b);
 }
 const p=folder+'/proof.json',b=Buffer.from(JSON.stringify({files,metrics}));await fs.writeFile(path.join(f.local,p),b);after.set(p,{sha256:hash(b),bytes:b.length});
 const value={folder,evidence:hash('synthetic'),requiresModelReview:true,frames:[1],metrics},context={entries:new Map(),usageBefore:Buffer.alloc(0)},job={name:'inspect_spoken_scene',ownerId,args:{language:'ru'}};
 const input={workspace:f.local,job,value,context,before,after,storeBlob:async({ownerId,sha256,bytes})=>({ownerId,sha256,bytes:bytes.length})};
 const refs=await sceneReadArtifacts(input);assert.equal(refs.length,2);assert.ok(refs.every(x=>x.origin==='derived'&&!x.path));assert.throws(()=>readArtifacts(job.name,[refs[0]]));assert.throws(()=>validateReadArtifactBytes(refs[0],new Uint8Array(refs[0].bytes)));
 await assert.rejects(()=>sceneReadArtifacts({...input,after:new Map([...after,['review/other/status.json',{bytes:1,sha256:hash('x')} ]])}),/unexpected-qa-effect/);
});

test('actual canonical scene extraction on synthetic valid 2026-12-07 live-event fixture, full/phone evidence',async t=>{
 const f=await fixture(t),id='synthetic-live-fixture',base='review/'+id;
 const audio=path.join(f.local,'voice.mp3'),video=path.join(f.local,'video.mp4');
 ff('-f','lavfi','-i','sine=frequency=440:duration=2','-c:a','libmp3lame',audio);
 ff('-f','lavfi','-i','color=c=blue:s=1080x1920:r=30:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-shortest',video);
 const a=f.add('public/generated/'+id+'/voice.mp3',await fs.readFile(audio)),v=f.add(base+'/video.mp4',await fs.readFile(video));
 const identity={id,language:'ru',type:'lesson',sourceHash:hash('synthetic-live-fixture'),platform:'instagram',videoSha256:hash(v)};
 const episode={id,date:'2026-12-07',languageCode:'ru-RU',motionDesign:true,motionDesignStyle:'le-context-v1',captionSource:'gemini-word-timestamps',
  scenes:[{id:'lesson',kind:'example',narration:'Телефон звонит',startMs:0,endMs:2000,durationFrames:60}],
  captions:[{text:'Телефон',startMs:100,endMs:600},{text:'звонит',startMs:800,endMs:1300}],
  audioSrc:'generated/'+id+'/voice.mp3',audioSha256:hash(a),contentIdentity:identity};
 episode.voiceTextHash=narrationHash(episode);
 const {lessonTextHash}=await import('../../scripts/live-event-render.mjs');
 const plan={schemaVersion:1,episodeId:id,language:'ru-RU',lessonTextHash:lessonTextHash(episode),cover:{kicker:'Телефон звонит',title:'ТЕЛЕФОН',hanzi:['电话'],mood:'dark',cast:{id:'panda',mood:'wrong'},stage:{type:'phone',call:true}},scenes:{lesson:[{cue:'Телефон',mood:'dark',headline:'Телефон звонит',highlight:'звонит',stage:{type:'phone',call:true},steps:[{cue:'звонит',set:{ring:true},sfx:'ring'}]}]},cta:[]};
 f.add('content/live-events/'+id+'.ru.json',plan);f.add(base+'/episode.json',episode);f.add(base+'/content-identity.json',identity);f.add(base+'/cue-timeline.json',compileCueTimeline(episode,{presentationPolicy:(await json('content/visual-system.json')).lessonPresentation}));
 const out=await f.run('inspect_spoken_scene',{id,language:'ru',query:'Телефон'});assert.equal(out.state,'verified');assert.equal(out.value.mediaAvailable,true);assert.equal(out.value.requiresModelReview,true);assert.equal(out.value.publicationAuthorized,false);assert.ok(out.artifacts.length>=2);for(const e of out.artifacts)assert.ok(validateReadArtifactBytes(e,f.blobs.get(e.sha256)));
});
