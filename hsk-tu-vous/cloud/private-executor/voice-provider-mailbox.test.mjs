import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {fork} from 'node:child_process';
import {createPrivateVoiceMailbox,verifyCanonicalPrivateVoicePlan} from './voice-provider-mailbox.mjs';
import {canonicalVoiceTake,canonicalVoiceProfileDigest} from '../../scripts/voice-provider-contract.mjs';
import {createContinuousTtsChunks} from '../../scripts/continuous-tts-plan.mjs';
import {canonicalSpokenTtsText} from '../../scripts/voice-provider-pronunciation.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),H=x=>createHash('sha256').update(x).digest('hex');
const profile={profileId:'synthetic-profile',locale:'ru-RU',provider:'openrouter-fish-audio',ttsModel:'fish-audio/s3-pro:free',voiceName:'SyntheticVoice',transcriptionModel:'gemini-3.5-transcribe',spokenStyle:'',outputFormat:'MP3',mp3BitrateKbps:128,sampleRateHz:24000,channels:1,transport:'openrouter',status:'approved'};
const episode={id:'synthetic-fixture',languageCode:'ru-RU',scenes:[{id:'lesson',narration:'HSK AI — синтетическая проверка.'},{id:'cta',kind:'cta',narration:'Подпишитесь.'}]};
const take=canonicalVoiceTake({ownerId:'fixture-owner',episodeId:episode.id,locale:episode.languageCode,profileDigest:canonicalVoiceProfileDigest(profile),narrationHash:H(episode.scenes.map(s=>s.narration.trim()).join('\n\n')+'\n'),transport:'openrouter'});
const ctx=()=>({jobDigest:H('synthetic job'),snapshotDigest:H('synthetic snapshot'),releaseDigest:H('synthetic release'),releaseCommit:'a'.repeat(40),fence:1,deadlineMs:Date.now()+60000,take});
const cacheProof={verified:true,cacheManifestDigest:H('synthetic complete cache'),syncComplete:true,exactCachedCta:false},priorTakeProof={verified:true,evidenceDigest:H('synthetic prior-take'),state:'first-take'};
const plan={mode:'continuous-pilot',narrationHash:take.narrationHash,chunks:createContinuousTtsChunks(episode).map(c=>({sceneIds:c.sceneIds,textSha256:H(canonicalSpokenTtsText(c.text,profile.locale,true))}))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('actual forked child IPC invokes original canonical TTS parser using local synthetic receipt; no real provider or key',async t=>{
 const workspace=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-private-voice-ipc-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));
 const fixture=path.join(workspace,'fixture.mjs'),context=ctx();
 // Exact original provider helper with a synthetic response verified by the
 // private mailbox. Child has no actual provider credentials or fetch route.
 await fs.writeFile(fixture,`import {privateVoiceBrokerClient} from ${JSON.stringify(pathToFileURL(path.join(root,'scripts/private-voice-broker-client.mjs')).href)};\nimport {synthesizeOpenRouterWav} from ${JSON.stringify(pathToFileURL(path.join(root,'scripts/openrouter-voice.mjs')).href)};\nimport {createHash} from 'node:crypto';\nconst c=privateVoiceBrokerClient({workspace:process.cwd()});\nawait c.sourceProof();c.assertProfile(${JSON.stringify(profile)},${JSON.stringify(episode.id)},${JSON.stringify(episode.languageCode)});await c.commitCanonicalPlan(${JSON.stringify(plan)});\nconst wav=await synthesizeOpenRouterWav({apiKey:c.apiKey,model:${JSON.stringify(profile.ttsModel)},voice:${JSON.stringify(profile.voiceName)},text:${JSON.stringify(canonicalSpokenTtsText(createContinuousTtsChunks(episode)[0].text,profile.locale,true))},fetchImpl:c.fetch});\nprocess.send({kind:'synthetic-result',bytes:wav.length,pcmSha:createHash('sha256').update(wav.subarray(44)).digest('hex')},()=>c.close());\n`);
 const child=fork(fixture,[],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,KANTENT_PRIVATE_VOICE_IPC:'1',KANTENT_PRIVATE_VOICE_CONTEXT:JSON.stringify(context)},stdio:['ignore','ignore','pipe','ipc']});
 t.after(()=>{if(child.exitCode===null)child.kill('SIGKILL')});let stderr='';child.stderr.on('data',b=>{stderr+=b.toString()});
 const box=createPrivateVoiceMailbox({workspace,context,child,verifySourceProof:async({mode})=>({localHeadSha:context.releaseCommit,dirtySourceSha256:context.snapshotDigest,releaseDigest:context.releaseDigest,branchSafety:'cloud-private-voice-'+mode+'-source-attested',publicationAuthorized:false,verifiedAt:new Date().toISOString()}),verifyCanonicalPlan:async p=>verifyCanonicalPrivateVoicePlan({context,episode,profile,cacheProof,priorTakeProof,plan:p})});
 const result=new Promise((resolve,reject)=>{child.on('message',m=>{if(m?.kind==='synthetic-result')resolve(m)});child.on('exit',code=>{if(code!==0)reject(Error('fixture child exited '+code+' '+stderr.slice(-1000)))})});
 let pending;for(let i=0;i<100;i++){pending=box.next();if(pending)break;await sleep(30)}
 assert.ok(pending,'expected fixed provider step');assert.equal(pending.request.textSha256,plan.chunks[0].textSha256);
 const opened=await box.openRequest(pending.step.stepDigest),raw=new Uint8Array(await new Response(opened.stream).arrayBuffer());assert.equal(H(raw),pending.request.bodySha256);
 const parsed=JSON.parse(new TextDecoder().decode(raw));assert.equal(parsed.voice,profile.voiceName);assert.equal(Object.hasOwn(parsed,'apiKey'),false);
 const pcm=new Uint8Array(48000);for(let i=0;i<pcm.length;i+=2)pcm[i]=i/2%201;
 const receipt={stepDigest:pending.step.stepDigest,receiptSha256:H('synthetic local fixture receipt'),responseSha256:H(pcm),responseBytes:pcm.byteLength,contentType:'audio/pcm;rate=24000;channels=1'};
 await box.deliver({...receipt,stream:new Response(pcm).body});const out=await result;assert.equal(out.pcmSha,H(pcm));assert.equal(out.bytes,pcm.byteLength+44);assert.equal(box.next(),null);
});
test('verified preserved CTA cache allows body only, altered plan and unverified cache/first-take proof denied',()=>{
 const context=ctx(),p={mode:'continuous-with-cached-cta',narrationHash:take.narrationHash,chunks:[...createContinuousTtsChunks({...episode,scenes:[episode.scenes[0]]}),...createContinuousTtsChunks({...episode,scenes:[episode.scenes[1]]})].map(c=>({sceneIds:c.sceneIds,textSha256:H(canonicalSpokenTtsText(c.text,profile.locale,true))}))};
 const cache={...cacheProof,exactCachedCta:true},base={context,episode,profile,cacheProof:cache,priorTakeProof,plan:p};
 const verified=verifyCanonicalPrivateVoicePlan(base);assert.deepEqual(verified.allowedTtsTextHashes,[p.chunks[0].textSha256]);
 assert.throws(()=>verifyCanonicalPrivateVoicePlan({...base,plan:{...p,chunks:[...p.chunks].reverse()}}),/plan-mismatch/);
 assert.throws(()=>verifyCanonicalPrivateVoicePlan({...base,cacheProof:{...cache,syncComplete:false}}),/plan-evidence/);
 assert.throws(()=>verifyCanonicalPrivateVoicePlan({...base,priorTakeProof:{...priorTakeProof,state:'uncertain'}}),/plan-evidence/);
});
