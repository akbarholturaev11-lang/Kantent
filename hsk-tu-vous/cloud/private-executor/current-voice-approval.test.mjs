import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {loadCurrentVoiceCandidate,executeCurrentVoiceApproval} from './current-voice-approval.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),ownerId='fixture-owner',sourceRevision='a'.repeat(64),epoch=1,requestId='z'.repeat(43),hash=b=>createHash('sha256').update(b).digest('hex');
const confirmedMs=Date.now(),ownerProof=async q=>({...q,verified:true,requestDigest:hash('synthetic-confirmed-exact-action'),confirmedMs});
const presentation=async q=>({...q,verified:true,receiptDigest:hash('synthetic-private-audition-presentation')});
const provider=async q=>({...q,verified:true,receiptDigest:hash('synthetic-verified-provider-fixture-only')});
async function callCanonical({workspace,name,args}){
 const child=spawn(process.execPath,['scripts/mcp-server.mjs'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:['pipe','pipe','pipe']});child.stderr.resume();
 const lines=createInterface({input:child.stdout});let seq=0;const pending=new Map();
 lines.on('line',line=>{const m=JSON.parse(line);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}});
 const rpc=(method,params)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')});
 const timer=setTimeout(()=>{for(const p of pending.values())p.reject(Error('native stdio timeout'));child.kill('SIGKILL')},15000);
 try{await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'synthetic-owner-voice',version:'1'}});child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');const r=await rpc('tools/call',{name,arguments:args});if(r.isError)throw Error(r.content[0].text);return r.structuredContent??JSON.parse(r.content[0].text)}finally{clearTimeout(timer);child.stdin.end();child.kill('SIGKILL');lines.close()}
}
async function fixture(t){
 const workspace=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-voice-approval-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));
 for(const dir of ['scripts','content','src'])await fs.cp(path.join(source,dir),path.join(workspace,dir),{recursive:true});
 await fs.symlink(await fs.realpath(path.join(source,'node_modules')),path.join(workspace,'node_modules'),'dir');
 const touched=new Set(),put=async(p,data)=>{const f=path.join(workspace,p);await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,Buffer.isBuffer(data)?data:typeof data==='string'?data:JSON.stringify(data));touched.add(p)};
 const read=async p=>JSON.parse(await fs.readFile(path.join(workspace,p),'utf8'));
 const lib=await import(pathToFileURL(path.join(workspace,'scripts/lib.mjs')).href),expert=await import(pathToFileURL(path.join(workspace,'scripts/expert-audition.mjs')).href),voice=await import(pathToFileURL(path.join(workspace,'scripts/expert-voice.mjs')).href);
 const candidate=async(capability,args,extra={})=>{
  const paths=new Set([...touched,args.language==='ru'?'content/voice-profile.json':'content/locales/'+args.language+'/voice-profile.json']);
  if(['record_expert_voice_choice','authorize_expert_voice_sample','approve_expert_voice_sample'].includes(capability)){paths.add(args.language==='ru'?'content/expert-voice-profile.json':'content/locales/'+args.language+'/expert-voice-profile.json')}
  const entries=[];for(const p of paths){const b=await fs.readFile(path.join(workspace,p));entries.push({path:p,sha256:hash(b),bytes:b.length})}
  const manifest={version:1,ownerId,sourceRevision,entries},s=await verifiedSnapshotWeb(manifest),actionDigest=await lifecycleDigest({name:capability,ownerId,payload:args});
  return{workspace,manifest,ownerId,epoch,capability,args,actionDigest,snapshotDigest:s.digest,sourceRevision,...extra}
 };
 return{workspace,put,read,touched,lib,expert,voice,candidate};
}
async function execute(input,verifyExactOwnerProof=ownerProof){return executeCurrentVoiceApproval({candidateInput:input,requestId,verifyExactOwnerProof,callCanonical})}
test('actual original Expert record candidate and exact pending model decision; agent words without signed proof denied',async t=>{
 const f=await fixture(t),primary=await f.read('content/voice-profile.json');
 await f.put('content/expert-voice-profile.json',{scope:'expert',locale:'ru-RU',status:'unselected'});
 const args={language:'ru',ownerWording:'Synthetic fixture candidate only',voiceName:'OtherVoice',provider:primary.provider,ttsModel:primary.ttsModel};
 const input=await f.candidate('record_expert_voice_choice',args),c=await loadCurrentVoiceCandidate(input);assert.equal(c.kind,'exact-expert-voice-candidate-v1');assert.ok(c.display.some(x=>x.includes('OtherVoice')));
 await assert.rejects(()=>execute(input,async q=>({...await ownerProof(q),evidenceDigest:'0'.repeat(64)})),/proof-invalid/);
 const r=await execute(input);assert.equal(r.value.profile.status,'selected-unverified');assert.equal(r.value.publicationAuthorized,false);assert.deepEqual(r.allowedEffects,['content/expert-voice-profile.json']);
 const tg=await f.read('content/locales/tg/voice-profile.json');await f.put('content/locales/tg/voice-profile.json',{...tg,status:'pending-owner-approval',modelDecisionRequired:true});
 const model=await f.candidate('approve_voice_model_for_sample',{language:'tg',confirmation:'Tasdiqlayman',ttsModel:tg.ttsModel});const m=await execute(model);assert.equal(m.value.profile.modelDecisionRequired,false);assert.equal(m.value.profile.modelDecision.ttsModel,tg.ttsModel);assert.equal(m.value.publicationAuthorized,false);
});
test('actual original designated Expert sample authorization requires independent provider receipt',async t=>{
 const f=await fixture(t),primary=await f.read('content/voice-profile.json'),id='expert-real-conversation';
 const choice=f.expert.recordExpertVoiceChoice({scope:'expert',locale:'ru-RU',status:'unselected'},'ru',{ownerWording:'Synthetic fixture',voiceName:'OtherVoice',provider:primary.provider,ttsModel:primary.ttsModel});
 await f.put('content/expert-voice-profile.json',choice);const sourceEpisode=await f.lib.getEpisode(id,{seed:true,requireEditorialReview:true});f.touched.add('review/'+id+'/episode.json');
 const candidate=f.voice.resolveExpertCandidate(choice,primary,'ru'),args={language:'ru',episodeId:id,ownerWording:'Synthetic fixture',evidence:{source:'synthetic test-only source',finding:'synthetic test only; no provider contacted',checkedAt:'2026-12-28T00:00:00Z',configHash:candidate.configHash}};
 const input=await f.candidate('authorize_expert_voice_sample',args);await assert.rejects(()=>loadCurrentVoiceCandidate(input),/provider-evidence-required/);
 const r=await execute({...input,verifyProviderEvidence:provider});assert.equal(r.value.profile.status,'pending-owner-approval');assert.equal(r.value.profile.sampleEpisodeId,id);assert.equal(r.value.publicationAuthorized,false);
});
test('actual original kept Expert sample approval binds audio/captions and separate presentation receipt',async t=>{
 const f=await fixture(t),primary=await f.read('content/voice-profile.json'),id='expert-real-conversation',policy=(await f.read('content/creative-formats.json')).expertPolicy;
 const choice=f.expert.recordExpertVoiceChoice({scope:'expert',locale:'ru-RU',status:'unselected'},'ru',{ownerWording:'Synthetic fixture',voiceName:'OtherVoice',provider:primary.provider,ttsModel:primary.ttsModel});
 const config=f.voice.resolveExpertCandidate(choice,primary,'ru'),profile=f.expert.authorizeExpertAudition(choice,primary,'ru',id,policy,{source:'synthetic fixture',finding:'synthetic fixture',checkedAt:'2026-12-28T00:00:00Z',configHash:config.configHash},'synthetic fixture');
 await f.put('content/expert-voice-profile.json',profile);const {episode}=await f.lib.getEpisode(id,{seed:true,requireEditorialReview:true});
 const audioFile=path.join(f.workspace,'synthetic.mp3');execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','sine=frequency=440:duration=1','-c:a','libmp3lame',audioFile]);const audio=await fs.readFile(audioFile),vtt='WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nслово\n';
 const voiceTextHash=f.lib.narrationHash(episode),folder='review/'+id+'/gemini-production/2026-12-28T00-00-00-000Z';
 Object.assign(episode,{voiceLocale:'ru-RU',voiceProfileId:profile.profileId,voiceProvider:profile.provider,voiceTextHash,audioSrc:'generated/'+id+'/voice.mp3',audioSha256:hash(audio),captionSource:'gemini-word-timestamps',captions:[{text:'слово',startMs:0,endMs:1000}]});
 const meta={production:true,status:'ready-for-owner-audition',sampleOnly:true,episodeId:id,episodeNarrationHash:voiceTextHash,voiceProfileId:profile.profileId,languageCode:profile.locale,provider:profile.provider,ttsModel:profile.ttsModel,transcriptionModel:profile.transcriptionModel,voice:profile.voiceName,apiTransport:profile.transport,ttsTransport:profile.transport,transcriptionTransport:profile.transport,captionWordCount:1,mp3Sha256:hash(audio),captionsSha256:hash(vtt)};
 await f.put(folder+'/voice.mp3',audio);await f.put(folder+'/captions.vtt',vtt);await f.put(folder+'/metadata.json',meta);await f.put('public/'+episode.audioSrc,audio);await f.put('review/'+id+'/gemini-word-timestamps.vtt',vtt);await f.put('review/'+id+'/episode.json',episode);
 const args={language:'ru',confirmation:'Tasdiqlayman',ownerWording:'Synthetic exact sample only',audioSha256:hash(audio),captionsSha256:hash(vtt)},input=await f.candidate('approve_expert_voice_sample',args);
 await assert.rejects(()=>loadCurrentVoiceCandidate(input),/presentation-required/);
 const r=await execute({...input,verifyAuditionPresentation:presentation});assert.equal(r.value.profile.status,'approved');assert.equal(r.value.profile.approval.audioSha256,hash(audio));assert.equal(r.value.publicationAuthorized,false);
});
test('actual original primary voice profile approval with exact preserved sample proof',async t=>{
 const f=await fixture(t),p=await f.read('content/voice-profile.json'),folder='review/synthetic-primary-sample/gemini-production/2026-12-28T00-00-00-000Z',audioFile=path.join(f.workspace,'synthetic.mp3');
 execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','sine=frequency=440:duration=1','-c:a','libmp3lame',audioFile]);
 const audio=await fs.readFile(audioFile),vtt='WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nслово\n';
 const next={...p,status:'pending-owner-approval',modelDecisionRequired:false,sampleAudio:folder+'/voice.mp3',sampleCaptions:folder+'/captions.vtt'};
 await f.put('content/voice-profile.json',next);await f.put(next.sampleAudio,audio);await f.put(next.sampleCaptions,vtt);await f.put(folder+'/metadata.json',{sampleOnly:true,status:'ready-for-owner-audition',provider:p.provider,ttsModel:p.ttsModel,voice:p.voiceName});
 const input=await f.candidate('approve_voice_profile',{language:'ru',confirmation:'Tasdiqlayman'},{verifyAuditionPresentation:presentation}),r=await execute(input);
 assert.equal(r.value.profile.status,'approved');assert.equal(r.value.publicationAuthorized,false);
});

test('expert candidate cannot overlay or alter pinned creative policy',async t=>{const f=await fixture(t);await f.put('content/expert-voice-profile.json',{scope:'expert',locale:'ru-RU',status:'unselected'});const input=await f.candidate('record_expert_voice_choice',{language:'ru',ownerWording:'sample',voiceName:'Sample'});const original=await f.read('content/creative-formats.json');await f.put('content/creative-formats.json',{...original,extra:'not pinned'});await assert.rejects(()=>loadCurrentVoiceCandidate(input),/voice-candidate-material-(hash|size)/);await assert.rejects(()=>f.candidate('record_expert_voice_choice',input.args),/snapshot-path/);});
