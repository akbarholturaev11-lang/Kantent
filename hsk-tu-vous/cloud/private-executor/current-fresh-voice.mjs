// Private native fresh/resume voice entry point for the original canonical
// generator. Only the same current job supervisor may call it; existing
// reverse mailbox routes carry fixed steps to the Worker broker. No secrets,
// external fetch, arbitrary shell or actual provider activation here.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fork} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {canonicalVoiceTake,canonicalVoiceProfileDigest} from '../../scripts/voice-provider-contract.mjs';
import {createPrivateVoiceMailbox,verifyCanonicalPrivateVoicePlan} from './voice-provider-mailbox.mjs';
import {verifiedSnapshotWeb,dataPath} from './canonical-snapshot-contract.mjs';
import {verifyVoiceImportSource} from './current-voice-import.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),G=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x),SHA=x=>createHash('sha256').update(x).digest('hex'),fail=x=>{throw Error(x)};
const CACHE=/^\.cta-voice-cache\/[a-f0-9]{64}\/(?:voice\.wav|words\.json|captions\.vtt|receipt\.json)$/;
const TAKE=/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;
const STAGES=['planned','plan-ready','plan-edited','cta-registered','gemini-voice-generating','gemini-voice-blocked','voice-and-captions-imported'];
const mod=(root,p)=>import(pathToFileURL(path.join(root,p)).href);
async function digestFile(p){const h=createHash('sha256');let bytes=0;for await(const b of createReadStream(p)){bytes+=b.length;h.update(b)}return{sha256:h.digest('hex'),bytes}}
async function inventory(workspace,relative){
 const files=[];
 async function walk(p){
  const full=path.join(workspace,p),items=await fs.readdir(full,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return[];throw e});
  for(const x of items){const rel=p+'/'+x.name,f=path.join(workspace,rel);
   if(x.isSymbolicLink()||(!x.isDirectory()&&!x.isFile()))fail('voice-plan-unexpected-link');
   if(x.isDirectory())await walk(rel);else files.push({path:rel,...await digestFile(f)});
  }
 }
 await walk(relative);return files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
function exactEntries(files,manifest,scope){
 const entries=manifest.entries.filter(e=>scope(e.path)&&!e.deleted).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 if(files.length!==entries.length||files.some((f,i)=>f.path!==entries[i].path||f.sha256!==entries[i].sha256||f.bytes!==entries[i].bytes))fail('voice-plan-snapshot-material-mismatch');
 return entries;
}
export async function deriveFreshVoiceEvidence({workspace,manifest,episode,profile,review,verifyCacheCompleteness,transport=profile.transport??"openrouter"}){
 // Original canonical cache location and exact verified bytes; no new or
 // reencoded voice. Completeness of archive selection is an independent
 // operator proof, not merely "directory exists".
 if(typeof verifyCacheCompleteness!=='function')fail('voice-cache-completeness-required');
 const cacheFiles=await inventory(workspace,'.cta-voice-cache');
 if(cacheFiles.some(e=>!CACHE.test(e.path)))fail('voice-cache-path');
 const exactCache=exactEntries(cacheFiles,manifest,p=>CACHE.test(p)),cacheManifestDigest=SHA(JSON.stringify(exactCache));
 const cacheProof=await verifyCacheCompleteness({ownerId:manifest.ownerId,sourceRevision:manifest.sourceRevision,cacheManifestDigest,files:exactCache.length});
 if(cacheProof?.verified!==true||cacheProof.syncComplete!==true||cacheProof.cacheManifestDigest!==cacheManifestDigest||cacheProof.ownerId!==manifest.ownerId||cacheProof.sourceRevision!==manifest.sourceRevision||cacheProof.files!==exactCache.length)fail('voice-cache-completeness-unverified');
 const production=review+'/gemini-production',takeFiles=await inventory(workspace,production);
 exactEntries(takeFiles,manifest,p=>p.startsWith(production+'/'));
 const checkpoints=await mod(workspace,'scripts/voice-checkpoint.mjs'),cache=await mod(workspace,'scripts/cta-voice-cache.mjs'),continuous=await mod(workspace,'scripts/continuous-tts-plan.mjs');
 const narration=episode.scenes.map(s=>s.narration.trim()).join(' ').replace(/\s+/gu,' ').trim(),narrationTextHash=SHA(narration),ending=episode.scenes.at(-1)?.kind==='cta'?episode.scenes.at(-1):null;
 const priorTakes=await fs.readdir(path.join(workspace,production)).catch(e=>{if(e.code==='ENOENT')return[];throw e});
 let cached=profile.status==='approved'&&ending?await cache.findCtaVoiceForTake(path.join(workspace,'.cta-voice-cache'),ending.narration,profile,[],transport):null,matchedCache=!!cached;
 // Exact canonical legacy checkpoint/chunk compatibility rule, preserving
 // existing approved cache and avoiding a second purchase of an older take.
 if(cached&&priorTakes.some(n=>/^\d{4}-/u.test(n))){
  const plans=await Promise.all(priorTakes.filter(n=>/^\d{4}-/u.test(n)).map(async n=>{if(!TAKE.test(n))fail('voice-plan-take-name');try{return JSON.parse(await fs.readFile(path.join(workspace,production,n,'metadata.json'),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}}));
  if(plans.some(p=>p?.narrationTextHash===narrationTextHash&&p.reusedCtaVoiceKey!==cached.key))cached=null;
 }
 // Do not revoice a kept approved ending just because a legacy checkpoint
 // used another mode. If that older checkpoint is usable, it is a resume,
 // not a fresh purchase. Otherwise require manual reconciliation.
 const mode=cached?'continuous-with-cached-cta':'continuous-pilot',chunks=cached?[...continuous.createContinuousTtsChunks({...episode,scenes:episode.scenes.slice(0,-1)}),...continuous.createContinuousTtsChunks({...episode,scenes:[ending]})]:continuous.createContinuousTtsChunks(episode,{expectedNarration:narration});
 const expected={episodeId:episode.id,platform:null,apiTransport:transport,narrationTextHash,ttsGenerationMode:mode,ttsChunkCount:chunks.length};
 const cp=await checkpoints.findReusableVoiceCheckpoint({productionRoot:path.join(workspace,production),profile,expected});
 const old=cp?[]:await checkpoints.findUnresumableSavedTakes({productionRoot:path.join(workspace,production),profile,expected});
 if(!cp){
  // Historical Mac attempt with a recorded sent request but no preserved
  // audio is not proof of no charge; require reconciliation, not fresh TTS.
  for(const folder of priorTakes.filter(n=>TAKE.test(n))){
   let saved;for(const name of ['checkpoint.json','metadata.json']){try{saved=JSON.parse(await fs.readFile(path.join(workspace,production,folder,name),'utf8'));break}catch(e){if(e.code!=='ENOENT')throw e}}
   if(saved?.production===true&&saved.episodeId===episode.id&&saved.narrationTextHash===narrationTextHash&&saved.voiceProfileId===profile.profileId&&Number(saved.ttsRequestCount)>0)fail('voice-old-take-needs-reconciliation-do-not-buy');
  }
 }
 if(old.length||matchedCache&&!cached&&!cp)fail('voice-old-take-needs-reconciliation-do-not-buy');
 // Any unresolved same-take provider response with no recorded audio is also
 // guarded by the durable Worker journal; never infer permission from absence.
 const priorTakeProof={verified:true,state:cp?'verified-resume':'first-take',evidenceDigest:SHA(JSON.stringify({takeFiles,expected,checkpoint:cp?{folder:cp.folderName,validChunkCount:cp.validChunkCount}:null}))};
 return{cacheProof:{...cacheProof,exactCachedCta:!!cached},priorTakeProof,expectedMode:mode,resumeFolder:cp?.folderName??null};
}
export async function launchCurrentFreshVoice({workspace,job,manifest,releaseCommit,authorize,verifyGitHubSource,verifyCacheCompleteness,verifyLocalWhisperRuntime,runtime={},fence,deadlineMs,enabled=false,transport="openrouter"}){
 if(enabled!==true)fail('fresh-voice-provider-not-enabled');
 const args=job?.args,snap=await verifiedSnapshotWeb(manifest);
 if(!args||job.name!=='generate_voice'||Object.keys(args).some(k=>!['date','language','forceNewTake'].includes(k))||!/^\d{4}-\d{2}-\d{2}$/.test(args.date)||!['ru','tg','uz'].includes(args.language)||(args.forceNewTake!==undefined&&args.forceNewTake!==false)||
  job.ownerId!==snap.value.ownerId||job.snapshotDigest!==snap.digest||!G(releaseCommit)||!H(job.digest)||!Number.isSafeInteger(fence)||fence<1||!Number.isSafeInteger(deadlineMs)||deadlineMs<=Date.now()||typeof authorize!=='function'||typeof verifyGitHubSource!=='function'||
  !path.isAbsolute(workspace)||await fs.realpath(workspace)!==workspace)fail('fresh-voice-job');
 const toolDigest=await lifecycleDigest({name:job.name,ownerId:job.ownerId,payload:job.args});
 if(SHA(JSON.stringify({toolDigest,snapshotDigest:snap.digest,sourceRevision:snap.value.sourceRevision,epoch:job.epoch}))!==job.digest)fail('fresh-voice-job-digest');
 const q={ownerId:job.ownerId,epoch:job.epoch,jobDigest:job.digest,snapshotDigest:snap.digest,sourceRevision:snap.value.sourceRevision,fence,deadlineMs};
 const auth=async()=>{if(Date.now()>=deadlineMs)fail('fresh-voice-deadline');const p=await authorize(q);if(p?.verified!==true||Object.entries(q).some(([k,v])=>p[k]!==v)||!p.scopes?.includes('kantent.manage')||p.sourceVersionVerified!==true)fail('fresh-voice-owner-proof')};
 const expected={mode:'private-voice-import',releaseCommit,releaseDigest:snap.value.sourceRevision,snapshotDigest:snap.digest};
 const sourceProof=async({mode})=>{await auth();const p=await verifyVoiceImportSource({expected,verifyGitHubSource});return{...p,branchSafety:'cloud-private-voice-'+(mode==='import'?'import':'generation')+'-source-attested'}};
 await sourceProof({mode:'generation'});
 const lib=await mod(workspace,'scripts/lib.mjs'),lang=await mod(workspace,'scripts/language-context.mjs'),publication=await mod(workspace,'scripts/publication-ledger.mjs'),published=await mod(workspace,'scripts/published-evidence.mjs'),active=await mod(workspace,'scripts/ai-operations.mjs'),stt=await mod(workspace,'scripts/whisper-stt.mjs');
 const entries=new Map(snap.value.entries.map(e=>[e.path,e]));
 const env={PATH:process.platform==='darwin'?'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin':'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,LANG:'C.UTF-8',LC_ALL:'C.UTF-8',TZ:'Asia/Shanghai',HSK_CONTENT_LANGUAGE:args.language,HSK_AI_VOICE_API_PROVIDER:transport};
 for(const k of ['HSK_AI_WHISPER_BIN','HSK_AI_WHISPER_MODEL'])if(typeof runtime[k]==='string'&&path.isAbsolute(runtime[k]))env[k]=runtime[k];
 const info=await lang.withLanguage(args.language,async()=>{
  const {item}=await lib.getPlannedEpisode(args.date),id=item.id,review=path.relative(workspace,lib.reviewDir(id));
  if(item.status!=='planned')fail('fresh-voice-non-draft');
  active.assertActive(workspace,args.language);published.assertNotPreviouslyPublished(id);publication.assertReviewMediaMutable({root:workspace,reviewRoot:lib.reviewDir(id),id,language:args.language});
  const status=await lib.readStatus(id);if(!STAGES.includes(status.stage))fail('fresh-voice-protected-status');
  const profile=await lib.requireApprovedVoiceProfile(id),profilePath=path.relative(workspace,lang.languageSettings().voiceProfilePath),profileRef=entries.get(profilePath);
  if(!profileRef||profileRef.deleted||!dataPath(profilePath))fail('fresh-voice-profile-material');const verified=await digestFile(path.join(workspace,profilePath));if(verified.sha256!==profileRef.sha256||verified.bytes!==profileRef.bytes)fail('fresh-voice-profile-hash');
  if(!['openrouter','gemini-direct'].includes(transport)||(profile.transport??transport)!==transport||transport==='gemini-direct'&&profile.locale!=='tg-TJ')fail('fresh-voice-existing-direct-route-blocked');
  let whisperProof=null;
  if(['ru-RU','uz-UZ'].includes(profile.locale)){
   if(!stt.isWhisperSttAvailable(env)||typeof verifyLocalWhisperRuntime!=='function')fail('fresh-voice-local-whisper-required');
   const w=await verifyLocalWhisperRuntime({locale:profile.locale,releaseDigest:snap.value.sourceRevision});
   if(w?.verified!==true||w.locale!==profile.locale||w.releaseDigest!==snap.value.sourceRevision||!H(w.binSha256)||!H(w.modelSha256)||w.actualModelLoadVerified!==true)fail('fresh-voice-local-whisper-unverified');whisperProof=w;
  }
  // Original dated handler materializes its working copy; source and plan are
  // exact, and all output remains in private scratch until authoritative CAS.
  const existing=entries.get(review+'/episode.json');
  const {episode}=existing&&!existing.deleted?await lib.getEpisode(id,{seed:false}):await lib.getPlannedEpisode(args.date);
  if(episode.voiceProvider!==profile.provider)fail('fresh-voice-profile-mismatch');
  const imported=await mod(workspace,'scripts/voice-import-state.mjs');
  if(await imported.hasCurrentImportedVoice(episode,profile,{projectRoot:workspace}))fail('fresh-voice-existing-import-use-reuse-lane');
  const take=canonicalVoiceTake({ownerId:job.ownerId,episodeId:id,locale:profile.locale,profileDigest:canonicalVoiceProfileDigest(profile,transport),narrationHash:lib.narrationHash(episode),transport});
  const evidence=await deriveFreshVoiceEvidence({workspace,manifest:snap.value,episode,profile,review,verifyCacheCompleteness,transport});
  if(episode.audioSrc&&episode.audioSha256&&!evidence.resumeFolder)fail('voice-old-take-needs-reconciliation-do-not-buy');
  return{id,review,profile,profilePath,episode,take,evidence,whisperProof};
 });
 const context={jobDigest:job.digest,snapshotDigest:snap.digest,releaseDigest:snap.value.sourceRevision,releaseCommit,fence,deadlineMs,take:info.take};
 await auth();
 const child=fork(path.join(workspace,'scripts/generate-voice-gemini.mjs'),[info.id],{cwd:workspace,env:{...env,KANTENT_PRIVATE_VOICE_IPC:'1',KANTENT_PRIVATE_VOICE_CONTEXT:JSON.stringify(context)},detached:process.platform==='linux',stdio:['ignore','ignore','ignore','ipc']});
 const mailbox=createPrivateVoiceMailbox({workspace,context,child,verifySourceProof:sourceProof,verifyCanonicalPlan:async plan=>verifyCanonicalPrivateVoicePlan({context,episode:info.episode,profile:info.profile,...info.evidence,plan})});
 const stop=()=>{mailbox.close();try{if(process.platform==='linux'&&child.pid)process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL')}catch{}};
 const timer=setTimeout(stop,Math.max(1,deadlineMs-Date.now()));
 const completion=new Promise(resolve=>{
  const finish=async code=>{
   clearTimeout(timer);mailbox.close();
   try{
    await auth();
    const status=await lang.withLanguage(args.language,()=>lib.readStatus(info.id));
    const episode=JSON.parse(await fs.readFile(path.join(workspace,info.review,'episode.json'),'utf8'));
    const complete=code===0&&status.stage==='voice-and-captions-imported'&&H(episode.audioSha256)&&episode.voiceTextHash===info.take.narrationHash;
    if(complete){const imported=await mod(workspace,'scripts/voice-import-state.mjs');if(!await imported.hasCurrentImportedVoice(episode,info.profile,{projectRoot:workspace}))fail('fresh-voice-imported-proof');}
    // The existing supervisor must independently inventory/persist exact
    // canonical checkpoint effects even on failure before destroying scratch.
    resolve({state:complete?'prepared-fresh-voice':'voice-held-preserve-checkpoint',episodeId:info.id,language:args.language,takeDigest:info.take.takeDigest,voiceTextHash:info.take.narrationHash,audioSha256:complete?episode.audioSha256:null,publicationAuthorized:false,
     allowedScope:{review:info.review,generated:'public/'+lang.generatedVoicePath(info.id,args.language),sampleProfile:info.profile.status==='pending-owner-approval'?info.profilePath:null,ctaCache:'.cta-voice-cache'}});
   }catch{resolve({state:'voice-held-preserve-checkpoint',episodeId:info.id,takeDigest:info.take.takeDigest,publicationAuthorized:false})}
  };
  child.once('error',()=>{void finish(1)});child.once('exit',code=>{void finish(code)});
 });
 return{context,mailbox,completion,stop,info:{episodeId:info.id,cacheProof:info.evidence.cacheProof,priorTakeProof:info.evidence.priorTakeProof,whisperProof:info.whisperProof}};
}
