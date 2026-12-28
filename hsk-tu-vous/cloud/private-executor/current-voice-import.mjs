// Canonical import in one already materialized, verified, disposable owner
// workspace. No provider, shell, arbitrary path, publication, or source write
// outside the exact private draft. Supervisor must commit fenced receipt.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {verifiedSnapshotWeb,dataPath} from './canonical-snapshot-contract.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),G=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const ID=/^[a-z0-9]+(?:-[a-z0-9]+)*$/,DATE=/^\d{4}-\d{2}-\d{2}$/;
const LANG=['ru','tg','uz'];
const fail=x=>{throw Error(x)};
async function hashFile(p){const hash=createHash('sha256');let bytes=0;for await(const chunk of createReadStream(p)){bytes+=chunk.length;hash.update(chunk)}return{sha256:hash.digest('hex'),bytes}}
const importModule=(root,p)=>import(pathToFileURL(path.join(root,p)).href);
const safeRoot=async root=>{if(typeof root!=='string'||!path.isAbsolute(root)||await fs.realpath(root)!==root)fail('voice-import-workspace');const s=await fs.lstat(root);if(!s.isDirectory()||s.isSymbolicLink())fail('voice-import-workspace')};
function strictArgs(a){if(!a||Object.keys(a).sort().join(',')!=='audioPath,captionsPath,date,language'||!DATE.test(a.date)||!LANG.includes(a.language)||!dataPath(a.audioPath)||!dataPath(a.captionsPath)||!/\.(mp3|wav)$/.test(a.audioPath)||!/\.(srt|vtt)$/.test(a.captionsPath))fail('voice-import-input')}
export async function verifyVoiceImportSource({expected,verifyGitHubSource,now}){
 if(typeof verifyGitHubSource!=='function'||expected?.mode!=='private-voice-import'||!G(expected.releaseCommit)||!H(expected.releaseDigest)||!H(expected.snapshotDigest))fail('voice-import-source-proof-required');
 // A function from trusted supervisor, NEVER a JSON "verified" field sent by
 // caller. Production must independently verify GitHub release/main ancestry.
 const p=await verifyGitHubSource(expected);now??=Date.now();
 if(!p||p.kind!=='github-main-source-readback'||p.releaseCommit!==expected.releaseCommit||p.releaseDigest!==expected.releaseDigest||p.snapshotDigest!==expected.snapshotDigest||p.remoteBranchSha!==expected.releaseCommit||!G(p.remoteMainSha)||p.mainAncestorVerified!==true||typeof p.branch!=='string'||!/^[a-z0-9][a-z0-9/_-]*$/i.test(p.branch)||p.branch.includes('..')||(p.branch==='main'&&p.remoteMainSha!==p.releaseCommit)||!Number.isSafeInteger(p.checkedAtMs)||p.checkedAtMs>now||now-p.checkedAtMs>300000)fail('voice-import-source-proof-stale');
 return{localHeadSha:p.releaseCommit,remoteMainSha:p.remoteMainSha,remoteBranchSha:p.remoteBranchSha,currentBranch:p.branch,verifiedAt:new Date(p.checkedAtMs).toISOString(),branchSafety:'cloud-private-voice-import-source-attested',sourceTreeClean:false,dirtySourceSha256:expected.snapshotDigest,releaseDigest:expected.releaseDigest,publicationAuthorized:false};
}
async function exactInput({workspace,p,entries,review,generated,kind}){
 const e=entries.get(p);
 // One exact locale/episode scope; allow kept take/import staging or original
 // verified generated voice/word timestamps, never another locale/episode.
 const allowed=kind==='audio'?p===generated+'/voice.mp3'||p===generated+'/voice.wav'||p.startsWith(review+'/gemini-production/')||p.startsWith(review+'/voice-imports/'):p===review+'/gemini-word-timestamps.srt'||p===review+'/gemini-word-timestamps.vtt'||p.startsWith(review+'/gemini-production/')||p.startsWith(review+'/voice-imports/');
 if(!allowed||!e||e.deleted||e.bytes<1)fail('voice-import-unverified-artifact');
 const file=path.join(workspace,p);if(await fs.realpath(file)!==file)fail('voice-import-artifact-link');const s=await fs.lstat(file);
 if(!s.isFile()||s.isSymbolicLink()||s.size!==e.bytes)fail('voice-import-artifact-size');
 const h=await hashFile(file);if(h.sha256!==e.sha256||h.bytes!==e.bytes)fail('voice-import-artifact-hash');return{...h,file,path:p};
}
export async function prepareCurrentVoiceImport({workspace,job,manifest,releaseCommit,verifyGitHubSource,authorize}){
 await safeRoot(workspace);strictArgs(job?.args);
 const snap=await verifiedSnapshotWeb(manifest),args=job.args;
 if(job.name!=='import_voice_artifacts'||job.ownerId!==snap.value.ownerId||job.snapshotDigest!==snap.digest||!H(job.digest)||!Number.isSafeInteger(job.epoch)||typeof authorize!=='function')fail('voice-import-job');
 const toolDigest=await lifecycleDigest({name:job.name,ownerId:job.ownerId,payload:job.args});
 if(createHash('sha256').update(JSON.stringify({toolDigest,snapshotDigest:snap.digest,sourceRevision:snap.value.sourceRevision,epoch:job.epoch})).digest('hex')!==job.digest)fail('voice-import-job-digest');
 const auth=async()=>{
  const q={ownerId:job.ownerId,epoch:job.epoch,jobDigest:job.digest,snapshotDigest:snap.digest,sourceRevision:snap.value.sourceRevision};
  const p=await authorize(q);if(p?.verified!==true||p.ownerId!==q.ownerId||p.epoch!==q.epoch||p.jobDigest!==q.jobDigest||p.snapshotDigest!==q.snapshotDigest||p.sourceRevision!==q.sourceRevision||p.sourceVersionVerified!==true||!p.scopes?.includes('kantent.manage'))fail('voice-import-owner-proof');
 };
 const expected={mode:'private-voice-import',releaseCommit,releaseDigest:snap.value.sourceRevision,snapshotDigest:snap.digest};
 await auth();await verifyVoiceImportSource({expected,verifyGitHubSource});
 const lib=await importModule(workspace,'scripts/lib.mjs'),lang=await importModule(workspace,'scripts/language-context.mjs'),runner=await importModule(workspace,'scripts/import-voice.mjs');
 return lang.withLanguage(args.language,async()=>{
  const {item}=await lib.getPlannedEpisode(args.date);
  if(!ID.test(item.id)||item.status!=='planned')fail('voice-import-non-draft');
  const id=item.id,review=path.relative(workspace,lib.reviewDir(id)),generated='public/'+lang.generatedVoicePath(id);
  const entries=new Map(snap.value.entries.map(e=>[e.path,e]));
  // Original import requires an exact prepared narration hash. Require a
  // verified owner working copy instead of inventing or regenerating it.
  const episodeRef=entries.get(review+'/episode.json');
  if(!episodeRef||episodeRef.deleted)fail('voice-import-prepared-source-required');
  const initial=await fs.readFile(path.join(workspace,review,'episode.json'));
  if(createHash('sha256').update(initial).digest('hex')!==episodeRef.sha256||initial.length!==episodeRef.bytes)fail('voice-import-prepared-source-mismatch');
  const ep=JSON.parse(initial);
  if(ep.id!==id||ep.voiceTextHash!==lib.narrationHash(ep))fail('voice-import-prepared-narration-mismatch');
  const a=await exactInput({workspace,p:args.audioPath,entries,review,generated,kind:'audio'});
  const c=await exactInput({workspace,p:args.captionsPath,entries,review,generated,kind:'captions'});
  const oldStatus=await lib.readStatus(id);
  if(!['planned','plan-ready','plan-edited','voice-and-captions-imported','voice-generated','voice-ready'].includes(oldStatus.stage))fail('voice-import-protected-stage');
  // Originals remain in the immutable previous snapshot; duplicate only
  // into ephemeral scratch so canonical copy cannot alias its own output.
  const staging=await fs.mkdtemp(path.join(workspace,'.voice-import-'));
  try{
   const audioInput=path.join(staging,'voice'+path.extname(a.file)),captionsInput=path.join(staging,'captions'+path.extname(c.file));
   await fs.copyFile(a.file,audioInput);await fs.copyFile(c.file,captionsInput);
   if((await hashFile(audioInput)).sha256!==a.sha256||(await hashFile(captionsInput)).sha256!==c.sha256)fail('voice-import-copy-mismatch');
   await auth();
   const out=await runner.importVoiceArtifacts({id,audioInput,captionsInput,verifySource:()=>verifyVoiceImportSource({expected,verifyGitHubSource}),privateSourcePaths:{audioPath:a.path,captionsPath:c.path}});
   await auth();await verifyVoiceImportSource({expected,verifyGitHubSource});
   // Positive proof is exact original audio and original SRT/VTT bytes, mapped
   // to scene cues by canonical import; not an assertion of human audition.
   const ep=out.episode,status=out.status,voicePath='public/'+ep.audioSrc,captionPath=review+'/gemini-word-timestamps'+path.extname(c.file);
   if(ep.audioSha256!==a.sha256||ep.voiceTextHash!==lib.narrationHash(ep)||status.stage!=='voice-and-captions-imported'||(await hashFile(path.join(workspace,voicePath))).sha256!==a.sha256||(await hashFile(path.join(workspace,captionPath))).sha256!==c.sha256)fail('voice-import-output-mismatch');
   return{value:{date:args.date,episodeId:id,language:args.language,status,voiceTextHash:ep.voiceTextHash,audioSha256:a.sha256,captionsSha256:c.sha256,captionCount:ep.captions.length,voiceReused:true,providerRequests:0,publicationAuthorized:false},allowedEffects:[review+'/episode.json',review+'/status.json',captionPath,voicePath]};
  }finally{await fs.rm(staging,{recursive:true,force:true})}
 });
}

/** Reuse only. The canonical generate_voice handler is actually invoked
 * after independently proving the matching imported take. Missing or changed
 * material is NOT permission to make a paid/provider call.
 */
export async function prepareCurrentVoiceReuse({workspace,job,manifest,authorize,callCanonical}){
 await safeRoot(workspace);
 const args=job?.args,snap=await verifiedSnapshotWeb(manifest);
 if(job?.name!=='generate_voice'||!args||!DATE.test(args.date)||!LANG.includes(args.language)||Object.keys(args).some(k=>!['date','language','forceNewTake'].includes(k))||(args.forceNewTake!==undefined&&args.forceNewTake!==false)||
   job.ownerId!==snap.value.ownerId||job.snapshotDigest!==snap.digest||!H(job.digest)||!Number.isSafeInteger(job.epoch)||typeof authorize!=='function'||typeof callCanonical!=='function')fail('voice-reuse-input-or-new-take-not-authorized');
 const toolDigest=await lifecycleDigest({name:job.name,ownerId:job.ownerId,payload:job.args});
 if(createHash('sha256').update(JSON.stringify({toolDigest,snapshotDigest:snap.digest,sourceRevision:snap.value.sourceRevision,epoch:job.epoch})).digest('hex')!==job.digest)fail('voice-reuse-job-digest');
 const q={ownerId:job.ownerId,epoch:job.epoch,jobDigest:job.digest,snapshotDigest:snap.digest,sourceRevision:snap.value.sourceRevision};
 const auth=async()=>{const p=await authorize(q);if(p?.verified!==true||p.ownerId!==q.ownerId||p.epoch!==q.epoch||p.jobDigest!==q.jobDigest||p.snapshotDigest!==q.snapshotDigest||p.sourceRevision!==q.sourceRevision||p.sourceVersionVerified!==true||!p.scopes?.includes('kantent.manage'))fail('voice-reuse-owner-proof')};
 await auth();
 const lib=await importModule(workspace,'scripts/lib.mjs'),lang=await importModule(workspace,'scripts/language-context.mjs'),state=await importModule(workspace,'scripts/voice-import-state.mjs'),{parseWordCaptions}=await importModule(workspace,'scripts/word-caption-parser.mjs');
 const entries=new Map(snap.value.entries.map(e=>[e.path,e]));
 return lang.withLanguage(args.language,async()=>{
  const {item}=await lib.getPlannedEpisode(args.date),id=item.id;
  if(!ID.test(id)||item.status!=='planned')fail('voice-reuse-non-draft');
  const review=path.relative(workspace,lib.reviewDir(id)),generated='public/'+lang.generatedVoicePath(id);
  const get=async p=>{const entry=entries.get(p),f=path.join(workspace,p);if(!entry||entry.deleted||!dataPath(p)||await fs.realpath(f)!==f)fail('voice-reuse-missing-verified-artifact');const h=await hashFile(f);if(h.sha256!==entry.sha256||h.bytes!==entry.bytes)fail('voice-reuse-changed-artifact');return{...h,file:f}};
  const epRef=await get(review+'/episode.json'),statusRef=await get(review+'/status.json'),ep=JSON.parse(await fs.readFile(epRef.file,'utf8'));
  const profile=await lib.requireApprovedVoiceProfile(id);
  const audioPath='public/'+ep.audioSrc;
  if(![generated+'/voice.mp3',generated+'/voice.wav'].includes(audioPath)||!await state.hasCurrentImportedVoice(ep,profile,{projectRoot:workspace}))fail('voice-reuse-provider-not-authorized');
  const a=await get(audioPath);
  const captionsPath=['.vtt','.srt'].map(x=>review+'/gemini-word-timestamps'+x).find(p=>entries.has(p)&&!entries.get(p).deleted);
  if(!captionsPath)fail('voice-reuse-missing-verified-artifact');
  const c=await get(captionsPath),cues=parseWordCaptions(await fs.readFile(c.file,'utf8')),minimal=x=>x.map(({text,startMs,endMs})=>({text,startMs,endMs}));
  if(JSON.stringify(minimal(cues))!==JSON.stringify(minimal(ep.captions)))fail('voice-reuse-caption-mismatch');
  await auth();
  // Actual original handler. Trusted callCanonical is same isolated native
  // stdio transport; no network-enabled/credential-bearing runner allowed.
  const out=await callCanonical({workspace,name:job.name,args:{date:args.date,language:args.language,forceNewTake:false}});
  if(out?.reusedImportedVoice!==true||out.episodeId!==id||out.voiceTextHash!==ep.voiceTextHash||!out.log?.includes('no TTS or STT request was made'))fail('voice-reuse-unexpected-provider-path');
  for(const [p,ref] of [[review+'/episode.json',epRef],[review+'/status.json',statusRef],[audioPath,a],[captionsPath,c]])if((await get(p)).sha256!==ref.sha256)fail('voice-reuse-source-changed');
  await auth();return{value:{...out,providerRequests:0,publicationAuthorized:false},allowedEffects:[]};
 });
}
