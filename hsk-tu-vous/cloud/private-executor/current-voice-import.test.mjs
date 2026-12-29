import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {prepareCurrentVoiceImport,verifyVoiceImportSource} from './current-voice-import.mjs';
import {canonicalJob} from './canonical-workspace.mjs';
import {verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),revision='b'.repeat(64),releaseCommit='a'.repeat(40),ownerId='fixture-owner',date='2027-01-04';
const hash=b=>createHash('sha256').update(b).digest('hex');
const proof=async q=>({...q,verified:true,sourceVersionVerified:true,scopes:['kantent.manage']});
const gitProof=async q=>({kind:'github-main-source-readback',releaseCommit:q.releaseCommit,releaseDigest:q.releaseDigest,snapshotDigest:q.snapshotDigest,remoteBranchSha:q.releaseCommit,remoteMainSha:q.releaseCommit,branch:'main',checkedAtMs:Date.now(),mainAncestorVerified:true});
const vttTime=ms=>new Date(ms).toISOString().slice(11,23);
async function fixture(t,{badCaptions=false,protectedStage=false,wavSrt=false}={}){
 const workspace=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-current-voice-import-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));
 for(const dir of ['scripts','content','src'])await fs.cp(path.join(source,dir),path.join(workspace,dir),{recursive:true});
 await fs.symlink(await fs.realpath(path.join(source,'node_modules')),path.join(workspace,'node_modules'),'dir');
 const lib=await import(pathToFileURL(path.join(workspace,'scripts/lib.mjs')).href),{item,episode}=await lib.getRunEpisodeByDate(date),id=item.id,review='review/'+id,folder=review+'/voice-imports/synthetic-fixture';
 episode.voiceTextHash=lib.narrationHash(episode);await lib.writeJson(path.join(workspace,review,'episode.json'),episode);
 if(protectedStage)await lib.writeStatus(id,{stage:'owner-approved-for-zernio-publishing'});
 const audioPath=folder+'/voice.'+(wavSrt?'wav':'mp3'),captionsPath=folder+'/captions.'+(wavSrt?'srt':'vtt');
 await fs.mkdir(path.join(workspace,folder),{recursive:true});
 const words=episode.scenes.flatMap(s=>s.narration.trim().split(/\s+/)),step=300,voiceDuration=(words.length*step+300)/1000;
 execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','sine=frequency=440:duration='+voiceDuration,'-ar','24000','-ac','1',...(wavSrt?['-c:a','pcm_s16le']:['-b:a','128k','-c:a','libmp3lame']),path.join(workspace,audioPath)]);
 const w=badCaptions?['tampered',...words.slice(1)]:words;
 const vtt=wavSrt?w.map((word,i)=>(i+1)+'\n'+vttTime(i*step).replace('.',',')+' --> '+vttTime(i*step+250).replace('.',',')+'\n'+word).join('\n\n')+'\n':'WEBVTT\n\n'+w.map((word,i)=>vttTime(i*step)+' --> '+vttTime(i*step+250)+'\n'+word).join('\n\n')+'\n';
 await fs.writeFile(path.join(workspace,captionsPath),vtt);
 const entries=[];for(const p of [review+'/episode.json',review+'/status.json',audioPath,captionsPath]){const b=await fs.readFile(path.join(workspace,p));entries.push({path:p,sha256:hash(b),bytes:b.length})}
 const manifest={version:1,ownerId,sourceRevision:revision,entries},args={date,language:'ru',audioPath,captionsPath},job=await canonicalJob({name:'import_voice_artifacts',args,manifest,epoch:1});
 const input={workspace,job,manifest,releaseCommit,authorize:proof,verifyGitHubSource:gitProof};
 return{workspace,manifest,job,input,review,id,words,episode,audioPath,captionsPath};
}
test('actual canonical import of synthetic MP3/VTT exact word cues into private draft, no provider or publish',async t=>{
 const f=await fixture(t),out=await prepareCurrentVoiceImport(f.input);
 assert.equal(out.value.status.stage,'voice-and-captions-imported');assert.equal(out.value.voiceTextHash,f.episode.voiceTextHash);assert.equal(out.value.providerRequests,0);assert.equal(out.value.publicationAuthorized,false);assert.equal(out.value.captionCount,f.words.length);
 assert.equal(out.value.status.sourceRevision.branchSafety,'cloud-private-voice-import-source-attested');assert.equal(out.value.status.sourceRevision.dirtySourceSha256,f.job.snapshotDigest);
 assert.equal(out.value.audioSha256,f.manifest.entries.find(e=>e.path===f.audioPath).sha256);assert.equal(out.value.captionsSha256,f.manifest.entries.find(e=>e.path===f.captionsPath).sha256);
 assert.equal(out.allowedEffects.length,4);assert.ok(out.allowedEffects.every(p=>p.startsWith(f.review+'/')||p.startsWith('public/generated/'+f.id+'/')));
 const ep=JSON.parse(await fs.readFile(path.join(f.workspace,f.review,'episode.json'),'utf8'));assert.equal(ep.captionSource,'gemini-word-timestamps');assert.equal(ep.audioSha256,out.value.audioSha256);assert.ok(ep.scenes.every(x=>x.durationFrames>0&&x.endMs>x.startMs));assert.equal(ep.publishingStatus,'pending-owner-review');
 const audio=await fs.readFile(path.join(f.workspace,'public',ep.audioSrc));assert.equal(hash(audio),out.value.audioSha256);
 assert.ok(!JSON.stringify(out).includes(f.workspace));
});
test('bad transcript, wrong owner, stale/nonmatching source proof and protected review rejected',async t=>{
 const x=await fixture(t,{badCaptions:true});await assert.rejects(()=>prepareCurrentVoiceImport(x.input),/Subtitr matni/);
 const y=await fixture(t,{protectedStage:true});await assert.rejects(()=>prepareCurrentVoiceImport(y.input),/protected-stage/);
 await assert.rejects(()=>prepareCurrentVoiceImport({...x.input,authorize:async q=>({...await proof(q),ownerId:'other'})}),/owner-proof/);
 await assert.rejects(()=>prepareCurrentVoiceImport({...x.input,verifyGitHubSource:async q=>({...await gitProof(q),checkedAtMs:Date.now()-600000})}),/proof-stale/);
 await assert.rejects(()=>prepareCurrentVoiceImport({...x.input,verifyGitHubSource:async q=>({...await gitProof(q),snapshotDigest:'f'.repeat(64)})}),/proof-stale/);
 const args={...x.job.args,audioPath:'../voice.mp3'},job={...x.job,args};await assert.rejects(()=>prepareCurrentVoiceImport({...x.input,job}),/voice-import-input/);
});

test('actual original generate_voice reuses exact imported synthetic take through native stdio; new provider request denied',async t=>{
 const f=await fixture(t),out=await prepareCurrentVoiceImport(f.input);
 const {prepareCurrentVoiceReuse}=await import('./current-voice-import.mjs');
 const entries=new Map(f.manifest.entries.map(e=>[e.path,e]));
 for(const p of out.allowedEffects){const b=await fs.readFile(path.join(f.workspace,p));entries.set(p,{path:p,bytes:b.length,sha256:hash(b)})}
 const manifest={...f.manifest,entries:[...entries.values()]},args={date,language:'ru',forceNewTake:false},job=await canonicalJob({name:'generate_voice',args,manifest,epoch:1});
 const callCanonical=async({workspace,name,args})=>{
  const child=spawn(process.execPath,['scripts/mcp-server.mjs'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:['pipe','pipe','pipe']});
  child.stderr.resume();const lines=createInterface({input:child.stdout});let seq=0;const pending=new Map();
  lines.on('line',line=>{const m=JSON.parse(line);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}});
  const rpc=(method,params)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')});
  const timer=setTimeout(()=>{for(const p of pending.values())p.reject(Error('native stdio timeout'));child.kill('SIGKILL')},15000);
  try{await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'synthetic-voice-reuse',version:'1'}});child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');const r=await rpc('tools/call',{name,arguments:args});if(r.isError)throw Error(r.content[0].text);return r.structuredContent??JSON.parse(r.content[0].text)}finally{clearTimeout(timer);child.stdin.end();child.kill('SIGKILL');lines.close()}
 };
 const input={workspace:f.workspace,manifest,job,authorize:proof,callCanonical};
 const r=await prepareCurrentVoiceReuse(input);assert.equal(r.value.reusedImportedVoice,true);assert.equal(r.value.providerRequests,0);assert.deepEqual(r.allowedEffects,[]);assert.equal(r.value.publicationAuthorized,false);
 const newJob=await canonicalJob({name:'generate_voice',args:{...args,forceNewTake:true},manifest,epoch:1});
 await assert.rejects(()=>prepareCurrentVoiceReuse({...input,job:newJob,callCanonical:()=>{throw Error('provider must not run')}}),/new-take-not-authorized/);
});

test('actual canonical WAV/SRT import preserves both original byte hashes',async t=>{const f=await fixture(t,{wavSrt:true});const out=await prepareCurrentVoiceImport(f.input);assert.equal(out.value.audioSha256,f.manifest.entries.find(e=>e.path===f.audioPath).sha256);assert.equal(out.value.captionsSha256,f.manifest.entries.find(e=>e.path===f.captionsPath).sha256);assert.equal(out.value.providerRequests,0);assert.ok(out.allowedEffects.some(x=>x.endsWith('/voice.wav')));assert.ok(out.allowedEffects.some(x=>x.endsWith('/gemini-word-timestamps.srt')));});
