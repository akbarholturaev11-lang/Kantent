/** SoundKit P4 manual TEST-only preview. Never modifies canonical video packages. */
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {activeLanguage,languageSettings,withLanguage} from "./language-context.mjs";
import {reviewDir,requireApprovedVoiceProfile} from "./lib.mjs";
import {loadRegisteredReviewVoice} from "./render-platform-videos.mjs";
import {loadValidCodexSoundKitDecision,soundKitTestPaths} from "./codex-soundkit-test.mjs";
import {compileSoundKitCuePlan} from "./sound-kit-cue-plan.mjs";
import {makeSoundKitRenderPlan} from "./sound-kit-render-plan.mjs";
import {assertCueTimelineMatches} from "./cue-timeline.mjs";
import {buildCaptionSections} from "./caption-utils.mjs";
import {assertMotionKitCuePlanMatches} from "./motion-kit-cue-plan.mjs";
import {checkMix} from "./mix-check.mjs";
import {assertUnpostedComparison} from "./publication-ledger.mjs";
import visualSystem from "../content/visual-system.json" with {type:"json"};

/**
 * The shared review render stores its validated MotionKit plan only when it
 * ran with the explicit HSK_AI_MOTION_KIT_REVIEW=1 opt-in. A P4 preview of a
 * shared-voice platform reuses that exact plan under the same opt-in, so the
 * TEST preview differs from the review package by its sound track alone.
 */
export async function loadReviewMotionKitPlan({root,platform,episode,timeline,
  env=process.env,readFile=fs.readFile,separateVoice=false}) {
  if((env.HSK_AI_MOTION_KIT_REVIEW??"0")!=="1"||platform==="tiktok"||separateVoice)return null;
  let plan;
  try{plan=JSON.parse(await readFile(path.join(root,"motion-kit-cue-plan.json"),"utf8"))}
  catch(e){
    if(e.code==="ENOENT")
      throw Error("SoundKit P4 MotionKit opt-in needs the review render's motion-kit-cue-plan.json");
    throw e;
  }
  assertMotionKitCuePlanMatches(episode,timeline,plan);
  return plan;
}

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const PUBLIC=path.join(ROOT,"public");
const sha=x=>createHash("sha256").update(x).digest("hex");
const safeId=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const platforms=new Set(["instagram","youtube","facebook","tiktok","threads"]);
async function trustedFile(root,relative) {
  if(typeof relative!=="string"||!relative||path.isAbsolute(relative)||
     relative.split(/[\\/]+/).some(x=>!x||x==="."||x===".."))
    throw Error("SoundKit P4 invalid local path");
  const real=await fs.realpath(path.join(root,relative));
  if(!real.startsWith(path.resolve(root)+path.sep))
    throw Error("SoundKit P4 file escapes approved source root");
  return real;
}
/** Preserve failed measurements for diagnosis, but never return a passing
 * CLI result for a failed or missing objective peak measurement. */
export async function saveSoundKitPeakReport(out,report){
  await fs.writeFile(path.join(out,"p4-report.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  if(report.objectiveAudioPeakPassed!==true)
    throw Error("SoundKit P4/P5 objective true-peak check failed; diagnostic report: "+path.join(out,"p4-report.json"));
  return report;
}
export async function renderSoundKitTest(key,{
  language=activeLanguage(),platform="instagram",
}={}) {
  if(process.env.HSK_AI_SOUND_DESIGN_TEST!=="1")
    throw Error("SoundKit P4 requires explicit HSK_AI_SOUND_DESIGN_TEST=1");
  if(!safeId.test(key??"")||!platforms.has(platform))
    throw Error("SoundKit P4 invalid registered video ID or platform");
  const lang=languageSettings(language);
  const {brief,decision}=await loadValidCodexSoundKitDecision(key,{language});
  const root=withLanguage(language,()=>reviewDir(brief.episodeId));
  const publicationGuard=()=>assertUnpostedComparison({root:ROOT,reviewRoot:root,id:brief.episodeId,language});
  publicationGuard();
  const base=JSON.parse(await fs.readFile(path.join(root,"episode.json"),"utf8"));
  const status=JSON.parse(await fs.readFile(path.join(root,"status.json"),"utf8"));
  const {route,episode,timelineFile}=await withLanguage(language,()=>loadRegisteredReviewVoice(base,status,platform));
  const timeline=JSON.parse(await fs.readFile(timelineFile,"utf8"));
  if(episode.id!==brief.episodeId||episode.languageCode!==lang.languageCode||
     ["approved","published"].includes(episode.publishingStatus))
    throw Error("SoundKit P4 source identity/locale/approval mismatch");
  assertCueTimelineMatches(episode,timeline,30);
  const voiceProfile=await withLanguage(language,()=>requireApprovedVoiceProfile(episode.id,{allowPendingSample:false}));
  if(voiceProfile.status!=="approved"||voiceProfile.provider!==episode.voiceProvider||
     voiceProfile.profileId!==episode.voiceProfileId||voiceProfile.locale!==episode.languageCode)
    throw Error("SoundKit P4 requires approved real localized voice");
  const voicePath=await trustedFile(PUBLIC,episode.audioSrc);
  const voiceBytes=await fs.readFile(voicePath);
  if(sha(voiceBytes)!==episode.audioSha256)
    throw Error("SoundKit P4 original narration hash mismatch");
  const candidates=new Map(brief.scenes.flatMap(scene=>
    scene.candidates.filter(x=>x.id!=="SILENCE").map(x=>[x.id,x])));
  const chosen=new Set(decision.scenes.map(x=>x.soundId).filter(x=>x!=="SILENCE"));
  const fileBytes={};const assetHashes={};
  for(const id of chosen){
    const entry=candidates.get(id);
    if(!entry)throw Error("SoundKit P4 missing approved catalog reference");
    const bytes=await fs.readFile(await trustedFile(ROOT,entry.file));
    if(sha(bytes)!==entry.sha256)throw Error("SoundKit P4 altered Kenney CC0 WAV bytes");
    fileBytes[id]=bytes;assetHashes[id]=entry.sha256;
  }
  const sourcePlatform=route.separateVoice?(route.mediaOwner??platform):"shared";
  const recomputed=compileSoundKitCuePlan(episode,timeline,{
    brief,decision,audioBytes:voiceBytes,assetHashes,platform:sourcePlatform,
  });
  const soundFolder=soundKitTestPaths(brief.episodeId,language).dir;
  const storedPath=path.join(soundFolder,
    "cue-plan-"+sourcePlatform+".json");
  const prior=JSON.parse(await fs.readFile(storedPath,"utf8"));
  if(JSON.stringify(recomputed)!==JSON.stringify(prior))
    throw Error("SoundKit P4 stale P3 plan; rerun exact real-voice cue binding");
  const temp=await fs.mkdtemp(path.join(PUBLIC,"soundkit-p4-preview-"));
  const outRoot=path.join(soundFolder,"p4-preview",platform);
  try {
    const stage={};
    for(const id of chosen){
      const file=assetHashes[id]+".wav";
      const p=path.join(temp,file);
      await fs.writeFile(p,fileBytes[id],{flag:"wx"});
      stage[id]=path.basename(temp)+"/"+file;
    }
    const soundKitRenderPlan=makeSoundKitRenderPlan(
      episode,timeline,prior,stage,visualSystem.sound);
    // Each attempt owns its own directory: an interrupted retry cannot
    // leave a new MP4 beside a successful report from the previous attempt.
    await fs.mkdir(outRoot,{recursive:true});
    const out=await fs.mkdtemp(path.join(outRoot,"attempt-"));
    const propsFile=path.join(temp,"props.json");
    const video=path.join(out,"p4-audio-test.mp4");
    const motionKitPlan=await loadReviewMotionKitPlan({root,platform,episode,timeline,separateVoice:route.separateVoice});
    await fs.writeFile(propsFile,JSON.stringify({episode,
      cueTimeline:timeline,soundKitRenderPlan,
      // Same caption pages as the review package render.
      captionSections:buildCaptionSections(episode.scenes,30),
      ...(motionKitPlan?{motionKitPlan}:{})}));
    const command=path.join(ROOT,"node_modules/.bin/remotion");
    const result=spawnSync(command,["render","src/index.ts","HSKAI-Episode",
      video,"--props",propsFile,"--codec","h264",
      "--pixel-format","yuv420p","--color-space","bt709"],{
      cwd:ROOT,encoding:"utf8",maxBuffer:3_000_000,timeout:1200000,
      env:{...process.env,HSK_AI_SOUND_DESIGN_TEST:"1"},
    });
    if(result.error||result.status!==0)
      throw Error("SoundKit P4 preview rendering failed: "
        +String(result.error?.message??result.stderr??"").slice(-2000));
    const bytes=await fs.readFile(video);
    publicationGuard();
    if(!bytes.length||sha(await fs.readFile(voicePath))!==episode.audioSha256)
      throw Error("SoundKit P4 missing video or original voice tampering");
    const ceiling=visualSystem.proMotion.sound.maxTruePeakDbtp;
    const audioMix={originalVoice:checkMix(voicePath,ceiling),preview:checkMix(video,ceiling)};
    const report={schemaVersion:1,mode:"TEST_ONLY",phase:"P4_ISOLATED_MIX_REVIEW",
      language:brief.language,platform,episodeId:episode.id,
      originalVoiceSha256:episode.audioSha256,originalVoiceUnmodified:true,
      selected:soundKitRenderPlan.selected.map(x=>({
        soundId:x.soundId,assetSha256:x.assetSha256,
        startFrame:x.startFrame,clipFrames:x.clipFrames,volume:x.volume,
      })),
      motionKitReviewApplied:Boolean(motionKitPlan),
      legacyEffectsSuppressed:true,productionEffectsEnabled:false,
      publishingAuthorized:false,ownerApproved:false,externalAiApiCalls:0,
      videoSha256:sha(bytes),output:video,audioMix,
      objectiveAudioPeakPassed:audioMix.preview.ok,
      realListeningP5P6Required:true,
    };
    publicationGuard();
    return await saveSoundKitPeakReport(out,report);
  }finally{
    await fs.rm(temp,{recursive:true,force:true});
  }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const key=process.argv[2],args=process.argv.slice(3);
  const lang=args.find(x=>x.startsWith("--language="));
  const plat=args.find(x=>x.startsWith("--platform="));
  if(!key||args.some(x=>!x.startsWith("--language=")&&!x.startsWith("--platform="))||
     args.filter(x=>x.startsWith("--language=")).length>1||
     args.filter(x=>x.startsWith("--platform=")).length>1){
    console.error("Usage: HSK_AI_SOUND_DESIGN_TEST=1 node scripts/codex-soundkit-render-test.mjs <id> --language=ru|tg --platform=instagram|youtube|facebook|tiktok|threads");
    process.exitCode=2;
  }else{
    renderSoundKitTest(key,{
      language:lang?.slice("--language=".length)??activeLanguage(),
      platform:plat?.slice("--platform=".length)??"instagram",
    }).then(result=>console.log(JSON.stringify(result,null,2)))
      .catch(e=>{console.error("SoundKit P4 BLOCKED: "+e.message);process.exitCode=1});
  }
}
