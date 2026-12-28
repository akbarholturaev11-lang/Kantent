// Current-source private preview, NOT a production render or publication.
// This fixed entrypoint is called in an isolated verified workspace only.
// Existing canonical lower-level renderer, voice/cue/CTA/live-event rules are retained.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {PROJECT_ROOT,getEpisode,readStatus,readJson,reviewDir,requireCurrentCta,requireApprovedVoiceProfile,validateEpisode,narrationHash} from './lib.mjs';
import {withLanguage,languageFromCode} from './language-context.mjs';
import {assertActive} from './ai-operations.mjs';
import {assertNotPreviouslyPublished} from './published-evidence.mjs';
import {assertReviewMediaMutable} from './publication-ledger.mjs';
import {assertExpertMediaUnposted} from './expert-format.mjs';
import {hasCurrentImportedVoice,assertImportedAudioHash} from './voice-import-state.mjs';
import {assertLessonArtReviewed} from './review-lesson-art.mjs';
import {assertMeaningVisualsCovered} from './meaning-visual-preflight.mjs';
import {assertLiveEventTrackReady} from './live-event-render.mjs';
import {validateLessonPresentation} from './lesson-presentation-policy.mjs';
import {validateProductionDuration} from './duration-policy.mjs';
import {prepareSemanticRender} from './semantic-review-integration.mjs';
import {compileMotionDesignTimeline} from './motion-design-plan.mjs';
import {compileCueTimeline} from './compile-cue-timeline.mjs';
import {assertCueTimelineMatches} from './cue-timeline.mjs';
import {readCtaLab} from './cta-lab.mjs';
import {prepareExportEpisodes,sharedRenderRanges} from './platform-exports.mjs';
import {renderSharedPlatformVideos,verifyPlatformVideo} from './render-platform-videos.mjs';
import {checkMix} from './mix-check.mjs';
import {sharedPrivateMessageProductionEnabled} from './platform-cta.mjs';
import {requireVerifiedCloudPreviewSource} from './git-freshness.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),sha=x=>createHash('sha256').update(x).digest('hex');
const fail=x=>{throw Error(x)};
const hashFile=async p=>sha(await fs.readFile(p));
async function safeFile(p,root=PROJECT_ROOT){
 const abs=await fs.realpath(p),base=await fs.realpath(root);
 if(!abs.startsWith(base+path.sep)||abs!==path.resolve(p)||!(await fs.lstat(abs)).isFile())fail('preview-file-boundary');return abs;
}
// Exact immutable owner archive shared asset set, not substituted image art.
export async function verifyCurrentSharedAssets(expected){
 const entries=[];
 async function walk(rel){
  const full=path.join(PROJECT_ROOT,rel);
  const files=await fs.readdir(full,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return[];throw e});
  for(const f of files){const p=rel+'/'+f.name;
   if(f.isSymbolicLink())fail('preview-shared-asset-link');
   if(f.isDirectory())await walk(p);else if(f.isFile()&&f.name!=='.gitkeep'){const file=await safeFile(path.join(PROJECT_ROOT,p)),bytes=await fs.stat(file);entries.push({path:p,bytes:bytes.size,sha256:await hashFile(file)})}
   else if(!f.isFile())fail('preview-shared-asset-type');
  }
 }
 for(const n of ['public/branding','public/cta','public/sfx'])await walk(n);
 entries.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 if(!H(expected)||sha(JSON.stringify(entries))!==expected||!entries.some(e=>e.path==='public/branding/hsk-ai-logo-1024.png')||
   !entries.some(e=>e.path==='public/sfx/live/manifest.json'))fail('preview-shared-assets-mismatch');
 const manifest=JSON.parse(await fs.readFile(await safeFile(path.join(PROJECT_ROOT,'public/sfx/live/manifest.json')),'utf8'));
 if(!manifest.files||typeof manifest.files!=='object'||Array.isArray(manifest.files))fail('preview-sfx-manifest');
 for(const [name,h] of Object.entries(manifest.files)){
  if(!/^[a-zA-Z0-9_.-]+$/.test(name)||name.includes('..')||!H(h)||!entries.some(e=>e.path==='public/sfx/live/'+name&&e.sha256===h))fail('preview-sfx-asset-missing');
 }
 return {sha256:expected,files:entries.length};
}
export async function prepareCurrentPreview({id,language,releaseDigest,snapshotDigest,jobDigest,sharedAssetsManifestSha256,releaseCommit,gitProof}){
 if(typeof id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||!['ru','tg','uz'].includes(language)||![releaseDigest,snapshotDigest,jobDigest,sharedAssetsManifestSha256].every(H))fail('preview-identity');
 return withLanguage(language,async()=>{
  // This is a working-copy preview only: no already published/approved or
  // canonical package overwrite. Existing source proof may be attached by a
  // trusted verifier but absent proof is explicitly NOT Git-main freshness.
  if(gitProof&&(gitProof.expected?.releaseDigest!==releaseDigest||gitProof.expected?.snapshotDigest!==snapshotDigest||!releaseCommit||gitProof.expected?.releaseCommit!==releaseCommit))fail('preview-git-proof-job-mismatch');
  const sourceProof=gitProof?requireVerifiedCloudPreviewSource({...gitProof,now:Date.now()}):null;
  assertActive(PROJECT_ROOT,language);assertNotPreviouslyPublished(id);
  const folder=reviewDir(id);assertReviewMediaMutable({root:PROJECT_ROOT,reviewRoot:folder,id,language});
  const status=await readStatus(id);
  if(!['voice-and-captions-imported','render-failed','rendered-pending-owner-approval','rendering'].includes(status.stage))fail('preview-imported-voice-required');
  await verifyCurrentSharedAssets(sharedAssetsManifestSha256);
  const file=await safeFile(path.join(folder,'episode.json')),original=await fs.readFile(file);
  const {episode}=await getEpisode(id,{seed:false,requireEditorialReview:true});
  if(sha(await fs.readFile(file))!==sha(original))fail('preview-working-copy-changed');
  validateEpisode(episode);
  const expert=episode.kind==='expert',policy=await readJson(path.join(PROJECT_ROOT,'content/visual-system.json'));
  if(expert)await assertExpertMediaUnposted(PROJECT_ROOT,id,languageFromCode(episode.languageCode));else validateLessonPresentation(episode,policy.lessonPresentation);
  await assertLessonArtReviewed(episode);if(!expert)await assertMeaningVisualsCovered(episode);await assertLiveEventTrackReady(episode);
  if(!expert)await requireCurrentCta(episode);
  const profile=await requireApprovedVoiceProfile(id,{allowPendingSample:false});
  if(!await hasCurrentImportedVoice(episode,profile,{projectRoot:PROJECT_ROOT})||episode.voiceTextHash!==narrationHash(episode))fail('preview-exact-voice-required');
  const audio=await safeFile(path.join(PROJECT_ROOT,'public',episode.audioSrc),path.join(PROJECT_ROOT,'public'));
  const voiceBytes=await fs.readFile(audio);assertImportedAudioHash(episode,voiceBytes);
  if(!episode.captions?.length||episode.captionSource!=='gemini-word-timestamps'||episode.captions.filter(x=>x.text.trim().split(/\s+/).length<=2).length/episode.captions.length<0.8)fail('preview-word-cues-required');
  if(!expert)validateProductionDuration(episode,policy.duration);
  const semanticTimeline=prepareSemanticRender(episode);
  const liveLang=languageFromCode(episode.languageCode),hasLive=await fs.access(path.join(PROJECT_ROOT,'content/live-events',episode.id+'.'+liveLang+'.json')).then(()=>true,()=>false);
  compileMotionDesignTimeline(episode,policy.lessonPresentation,{skipVisualHold:hasLive});
  const cueTimeline=compileCueTimeline(episode,{fps:30,presentationPolicy:policy.lessonPresentation,semanticTimeline});
  assertCueTimelineMatches(episode,cueTimeline);
  const lab=expert?null:await readCtaLab(),prepared=prepareExportEpisodes(episode,lab),variant=prepared.episodes.instagram;
  if(!variant)fail('preview-canonical-base-unavailable');
  const baseRoot=path.join(PROJECT_ROOT,'review','.cloud-current-preview');
  await fs.mkdir(baseRoot,{recursive:true,mode:0o700});
  const resultDir=path.join(baseRoot,jobDigest);await fs.mkdir(resultDir,{mode:0o700}); // exclusive; immutable receipts on retry
  const video=path.join(resultDir,'preview.mp4'),workDir=path.join(resultDir,'work');
  const beforeVoice=sha(voiceBytes),beforeEpisode=sha(original);
  const started=Date.now();
  await renderSharedPlatformVideos({episodes:{instagram:variant},outputs:{instagram:video},workDir,semanticTimeline,cueTimeline,renderOptions:['--concurrency=2','--bundle-cache=false']});
  const frames=variant.endingPolicy==='no-cta'||expert?variant.scenes.reduce((sum,s)=>sum+s.durationFrames,0):sharedRenderRanges(variant).totalFrames;
  await verifyPlatformVideo(video,frames);
  // ffprobe metadata alone cannot detect corrupt frame/audio content. Decode
  // both streams end-to-end; no partial technical PASS or silent fallback.
  const decoded=spawnSync('ffmpeg',['-v','error','-xerror','-i',video,'-map','0:v:0','-map','0:a:0','-f','null','-'],{encoding:'utf8',timeout:60000,maxBuffer:1024*1024});
  if(decoded.error||decoded.status!==0||decoded.stderr?.trim())fail('preview-full-decode');
  const mix=checkMix(video,policy.proMotion.sound.maxTruePeakDbtp);
  if(!mix?.ok)fail('preview-audio-quality');
  if(await hashFile(audio)!==beforeVoice||await hashFile(file)!==beforeEpisode)fail('preview-protected-source-changed');
  const st=await fs.stat(video);
  const qa={schemaVersion:1,operation:'current-private-preview',id,language,releaseDigest,snapshotDigest,jobDigest,
   sharedAssetsManifestSha256,sourceProof,gitFreshness:sourceProof?'attested-private-preview':'not-attested',sourceEpisodeSha256:beforeEpisode,voiceSha256:beforeVoice,cueSha256:sha(JSON.stringify(cueTimeline)),
   previewSha256:await hashFile(video),previewBytes:st.size,frames,durationSec:frames/30,
   variant:!expert&&sharedPrivateMessageProductionEnabled(lab,episode)?'internal-shared-base-not-final-instagram':'canonical-instagram-base',
   integratedLufs:mix.integratedLufs,truePeakDbtp:mix.truePeakDbtp,wallMs:Date.now()-started,
   fullDecode:true,technicalVerdict:'PASS',visualVerdict:'HOLD',publicationAuthorized:false};
  const qaPath=path.join(resultDir,'qa.json');await fs.writeFile(qaPath,JSON.stringify(qa),{flag:'wx',mode:0o600});
  return {previewPath:video,qaPath,qa};
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [id,language,releaseDigest,snapshotDigest,jobDigest,sharedAssetsManifestSha256]=process.argv.slice(2);
 let gitProof,releaseCommit;
 // Optional trusted proof only over parent-private IPC, never caller JSON/CLI args.
 if(process.channel&&process.send){const waiting=once(process,'message');process.send({ready:'private-git-proof'});const [message]=await waiting;releaseCommit=message.releaseCommit;gitProof={expected:{mode:'private-preview',releaseCommit,releaseDigest,snapshotDigest},verifyGitHubSource:()=>message.gitSourceProof};process.disconnect();}
 const r=await prepareCurrentPreview({id,language,releaseDigest,snapshotDigest,jobDigest,sharedAssetsManifestSha256,releaseCommit,gitProof});
 process.stdout.write(JSON.stringify(r.qa)+'\n');
}
