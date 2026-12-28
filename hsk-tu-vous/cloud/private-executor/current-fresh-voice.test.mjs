import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {deriveFreshVoiceEvidence,launchCurrentFreshVoice} from './current-fresh-voice.mjs';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),H=x=>createHash('sha256').update(x).digest('hex'),ownerId='fixture-owner',sourceRevision=H('fixture release');
const profile={profileId:'synthetic-profile',locale:'ru-RU',provider:'openrouter-fish-audio',ttsModel:'fish-audio/s3-pro:free',voiceName:'SyntheticVoice',transcriptionModel:'gemini-3.5-transcribe',spokenStyle:'',outputFormat:'MP3',mp3BitrateKbps:128,sampleRateHz:24000,channels:1,transport:'openrouter',status:'approved'};
const episode={id:'synthetic-fixture',languageCode:'ru-RU',scenes:[{id:'lesson',narration:'Синтетическая проверка.'},{id:'cta',kind:'cta',narration:'Подпишитесь.'}]},review='review/'+episode.id;
const cacheProof=async q=>({...q,verified:true,syncComplete:true});
async function fixture(t){
 const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-fresh-voice-plan-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));
 await fs.cp(path.join(source,'scripts'),path.join(workspace,'scripts'),{recursive:true});await fs.cp(path.join(source,'content'),path.join(workspace,'content'),{recursive:true});await fs.symlink(await fs.realpath(path.join(source,'node_modules')),path.join(workspace,'node_modules'),'dir');
 const file=path.join(workspace,'synthetic.wav');execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','sine=frequency=440:duration=1','-ar','24000','-ac','1','-c:a','pcm_s16le',file]);const wav=await fs.readFile(file),cache=await import(pathToFileURL(path.join(workspace,'scripts/cta-voice-cache.mjs')).href);
 const key=await cache.saveCtaVoice(path.join(workspace,'.cta-voice-cache'),{text:episode.scenes.at(-1).narration,profile,transport:'openrouter',wav,words:[{text:'Подпишитесь.',start_offset:'0s',end_offset:'0.9s'}],source:{episodeId:'synthetic-source',wavSha256:H(wav)}});
 const entries=[];const add=async p=>{const b=await fs.readFile(path.join(workspace,p));entries.push({path:p,bytes:b.length,sha256:H(b)})};
 for(const n of ['voice.wav','words.json','captions.vtt','receipt.json'])await add('.cta-voice-cache/'+key+'/'+n);
 const manifest={version:1,ownerId,sourceRevision,entries};return{workspace,manifest,wav,add,key};
}
test('actual original CTA cache read and checkpoint first-take evidence, unchanged canonical root cache path',async t=>{
 const f=await fixture(t),input={workspace:f.workspace,manifest:f.manifest,episode,profile,review,verifyCacheCompleteness:cacheProof};
 const out=await deriveFreshVoiceEvidence(input);assert.equal(out.cacheProof.exactCachedCta,true);assert.equal(out.cacheProof.files,4);assert.equal(out.expectedMode,'continuous-with-cached-cta');assert.equal(out.priorTakeProof.state,'first-take');
 await assert.rejects(()=>deriveFreshVoiceEvidence({...input,verifyCacheCompleteness:async q=>({...await cacheProof(q),syncComplete:false})}),/completeness-unverified/);
 await fs.writeFile(path.join(f.workspace,'.cta-voice-cache',f.key,'voice.wav'),Buffer.from('tampered'));
 await assert.rejects(()=>deriveFreshVoiceEvidence(input),/snapshot-material-mismatch/);
});
test('older exact synthetic saved take without valid checkpoint is blocked; default provider launch hard off',async t=>{
 const f=await fixture(t),folder=review+'/gemini-production/2026-12-28T00-00-00-000Z';await fs.mkdir(path.join(f.workspace,folder),{recursive:true});
 const meta={production:true,status:'imported',episodeId:episode.id,apiTransport:'openrouter',narrationTextHash:H(episode.scenes.map(s=>s.narration.trim()).join(' ').replace(/\s+/gu,' ').trim()),ttsGenerationMode:'continuous-pilot',ttsChunkCount:1,voiceProfileId:profile.profileId,languageCode:profile.locale,provider:profile.provider,ttsModel:profile.ttsModel,transcriptionModel:profile.transcriptionModel,voice:profile.voiceName,apiTransport:'openrouter',ttsTransport:'openrouter',transcriptionTransport:'whisper'};
 await fs.writeFile(path.join(f.workspace,folder,'metadata.json'),JSON.stringify(meta));await fs.writeFile(path.join(f.workspace,folder,'voice.wav'),f.wav);await f.add(folder+'/metadata.json');await f.add(folder+'/voice.wav');
 await assert.rejects(()=>deriveFreshVoiceEvidence({workspace:f.workspace,manifest:f.manifest,episode,profile,review,verifyCacheCompleteness:cacheProof}),/old-take-needs-reconciliation/);
 await assert.rejects(()=>launchCurrentFreshVoice({}),/not-enabled/);
});
