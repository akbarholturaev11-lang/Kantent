import {assertMotionKitCuePlanMatches} from "./motion-kit-cue-plan.mjs";
import fs from "node:fs/promises";
import {existsSync,constants as fsConstants} from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { assertProMotionV2Review, proMotionActive, PRO_SFX } from "./pro-motion-plan.mjs";
import { describeSourceTree } from "./git-freshness.mjs";
import { validatePromoMedia } from "./promo-production.mjs";
import { reviewPromoPlan } from "./promo-plan.mjs";
import { assertUnpostedComparison } from "./publication-ledger.mjs";
import { validateContentIdentity } from "./content-attribution.mjs";
import { validateStorytellingWordTiming } from "./storytelling-timing.mjs";
import {renderInputHash,reuseDraft} from "./ai-render-cache.mjs";
import {assertActive} from "./ai-operations.mjs";
import { activeLanguage, configuredLanguageCodes, languageFromCode, withLanguage, requireLanguage } from "./language-context.mjs";
import { APPROVED_PUBLICATION_PLATFORMS } from "./publication-policy.mjs";
import {usesSeparateCtaVoice} from "./platform-cta.mjs";
import visualSystem from "../content/visual-system.json" with {type:"json"};
import { PROJECT_ROOT, FPS, writeJson, readJson, reviewDir, requireApprovedVoiceProfile, narrationHash, safeId } from "./lib.mjs";
import { assertSharedLesson, sharedRenderRanges, noCtaExportIdentity, requirePlatformPackage, videoHash } from "./platform-exports.mjs";
import { ctaFreeEpisode } from "./cta-endings.mjs";
import { assertNotPreviouslyPublished } from "./published-evidence.mjs";
import { assertImportedAudioHash } from "./voice-import-state.mjs";
import { assertEpisodeLanguage } from "./language-context.mjs";
import {episodeContentHash} from "./lib.mjs";
import { assertCueTimelineMatches, cueTimelineSource } from "./cue-timeline.mjs";
import { buildCaptionSections } from "./caption-utils.mjs";
import { checkMix } from "./mix-check.mjs";

/** OS-reported maximum RSS, not the concurrent sum of browser/worker RSS.
 * GNU time reports KiB; macOS time -l reports bytes. Never guess missing data. */
export function parseRenderPeakRss(log,platform) {
  const match=platform==="linux"?String(log).match(/^HSK_RENDER_MAX_RSS_KIB=(\d+)\s*$/m):
    platform==="darwin"?String(log).match(/^\s*(\d+)\s+maximum resident set size\s*$/m):null;
  if(!match)return null;
  const bytes=Number(match[1])*(platform==="linux"?1024:1);
  return Number.isSafeInteger(bytes)&&bytes>0?bytes:null;
}

function run(args,{measurePeakRss=false}={}) {
  // Remotion handles composition; ffmpeg/ffprobe are separate executables.
  // Never invoke a nonexistent `remotion ffmpeg` or `remotion ffprobe`.
  const mediaTool = args[0] === "ffmpeg" || args[0] === "ffprobe";
  const binary = mediaTool ? args[0] :
    path.join(PROJECT_ROOT, "node_modules", ".bin", "remotion");
  const cliArgs = mediaTool ? args.slice(1) : args;
  const timeArgs=measurePeakRss&&!mediaTool&&existsSync("/usr/bin/time")
    ? process.platform==="linux"?["-f","HSK_RENDER_MAX_RSS_KIB=%M"]:
      process.platform==="darwin"?["-l"]:null
    :null;
  const result = spawnSync(timeArgs?"/usr/bin/time":binary,
    timeArgs?[...timeArgs,binary,...cliArgs]:cliArgs, {
    cwd: PROJECT_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...(timeArgs?{env:{...process.env,LC_ALL:"C"}}:{}),
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      `Media export failed (${result.status}): ${(result.stderr || result.stdout || "").slice(-5000)}`,
    );
  if(measurePeakRss){
    const peakRssBytes=timeArgs?parseRenderPeakRss(result.stderr,process.platform):null;
    return {peakRssBytes,peakRssMethod:peakRssBytes===null?null:
      process.platform==="darwin"?"macOS time -l maximum RSS":"GNU time %M maximum RSS",
      peakRssUnavailableReason:peakRssBytes!==null?null:
        timeArgs?"OS timing output contained no valid RSS":"Supported OS timing utility unavailable"};
  }
  return result.stdout;
}

export async function verifyPlatformVideo(file, totalFrames, execute = run) {
  const metadata = JSON.parse(
    await execute([
      "ffprobe",
      "-v",
      "error",
      "-show_entries",
      "stream=codec_name,codec_type,width,height,pix_fmt,color_space,r_frame_rate,nb_frames,duration:format=duration",
      "-of",
      "json",
      file,
    ]),
  );
  const video = metadata.streams?.find(
    (stream) => stream.codec_type === "video",
  );
  const audio = metadata.streams?.find(
    (stream) => stream.codec_type === "audio",
  );
  if (
    !video ||
    !audio ||
    video.codec_name !== "h264" ||
    audio.codec_name !== "aac" ||
    video.width !== 1080 ||
    video.height !== 1920 ||
    video.pix_fmt !== "yuv420p" ||
    video.color_space !== "bt709" ||
    video.r_frame_rate !== `${FPS}/1` ||
    Number(video.nb_frames) !== totalFrames ||
    !Number.isFinite(Number(video.duration)) ||
    !Number.isFinite(Number(audio.duration)) ||
    Math.abs(Number(video.duration) - totalFrames / FPS) > 1 / FPS ||
    Math.abs(Number(audio.duration) - Number(video.duration)) > 0.1
  )
    throw new Error(
      "Encoded platform video failed resolution, frame-count or audio-duration checks.",
    );
  return metadata;
}

/** Render the lesson once, one visual ending per shared-voice destination,
 * and one continuous audio mix.
 * Concatenation copies the same encoded lesson frames into both final videos.
 * Audio is muxed once per final file, so the CTA join never splits speech/AAC.
 */
export async function renderSharedPlatformVideos({
  episodes,
  outputs,
  workDir,
  renderOptions = [],
  semanticTimeline = null,
  cueTimeline = null,
  motionKitPlan = null,
  execute = run,
  log = console.log,
  draft = null,
  // Internal isolated reference preview only; normal callers omit this option.
  typographyProfile,
}) {
  const {validateTypographyProfile} = await import("./cloud-typography.mjs");
  validateTypographyProfile(typographyProfile,3,Boolean(draft));
  const candidate = typographyProfile !== undefined;
  // Validate the complete layout before any write; use canonical copies of
  // the paths and narrowly allowlisted resource options, never caller aliases.
  let workspacePlan=null,isolated=null;
  if(candidate){
    const {planCloudTypographyWorkspace}=await import("./cloud-typography-workspace.mjs");
    workspacePlan=await planCloudTypographyWorkspace({projectRoot:PROJECT_ROOT,workDir,outputs,platforms:Object.keys(episodes??{}),renderOptions});
    workDir=workspacePlan.workDir;outputs=workspacePlan.outputs;renderOptions=workspacePlan.renderOptions;
  }
  if (motionKitPlan && !cueTimeline)
    throw Error("MotionKit review must use the exact imported cue timeline");
  const base = episodes.instagram;
  // Expert and CTA-free serial parts (owner 2026-12-07) render one master for every platform.
  const expert=ctaFreeEpisode(base);
  const ranges=expert?{totalFrames:base.scenes.reduce((n,s)=>n+s.durationFrames,0)}:sharedRenderRanges(base);
  if(expert&&(!cueTimeline||!Number.isSafeInteger(ranges.totalFrames)||ranges.totalFrames<1||motionKitPlan))throw Error("CTA-free export requires exact cue timeline and aligned frames");
  const trimTimelineForNoCta = (episode, timeline) => {
    if (!timeline || episode?.threadsNoVideoCta !== true) return timeline;
    return {
      ...timeline,
      wordCues: episode.captions ?? [],
      cueSource: {
        ...(cueTimelineSource(episode)),
      },
      scenes: timeline.scenes.slice(0, episode.scenes.length),
    };
  };
  for (const episode of Object.values(episodes)) {
    if(expert){noCtaExportIdentity(episode);if(episodeContentHash(episode)!==episodeContentHash(base))throw Error("CTA-free platform variants must be identical");}
    else assertSharedLesson(base, episode);
    const effectiveTimeline = trimTimelineForNoCta(episode, cueTimeline);
    if (effectiveTimeline) assertCueTimelineMatches(episode, effectiveTimeline, FPS);
    if (motionKitPlan) assertMotionKitCuePlanMatches(episode, effectiveTimeline, motionKitPlan);
  }
  if(candidate){
    const {claimCloudTypographyWorkspace}=await import("./cloud-typography-workspace.mjs");
    isolated=await claimCloudTypographyWorkspace(workspacePlan);
  } else await fs.mkdir(workDir, { recursive: true });
  const props = {};
  // Live-event motion (content/EDITING_SPEC.md#live-event-motion): an active
  // episode renders its compiled event track or the render fails; never the old look.
  const {liveEventRenderProps} = await import("./live-event-render.mjs");
  const envelopes = new Map(); // one loudness envelope per distinct voice file
  for (const [platform, episode] of Object.entries(episodes)) {
    props[platform] = path.join(workDir, `${platform}-props.json`);
    const effectiveTimeline = trimTimelineForNoCta(episode, cueTimeline);
    const platformFrames = episode.threadsNoVideoCta === true ? ranges.ctaStart : ranges.totalFrames;
    const baseEnvelope = envelopes.get(episode.audioSrc) ?? null;
    const envelope = baseEnvelope
      ? (platformFrames === ranges.totalFrames ? baseEnvelope : baseEnvelope.slice(0, platformFrames))
      : null;
    const live = await liveEventRenderProps({episode, cueTimeline: effectiveTimeline, frames: platformFrames, motionKitPlan, envelope});
    validateTypographyProfile(typographyProfile,live.motionVersion);
    if (live.voiceEnvelope && platformFrames === ranges.totalFrames) envelopes.set(episode.audioSrc, live.voiceEnvelope);
    // Platform-specific CTA differs, but assertSharedLesson already proves
    // narration/timing/lesson body matches the single exact-cue timeline.
    const renderProps={
      episode,
      ...(effectiveTimeline ? { cueTimeline: effectiveTimeline } : semanticTimeline ? { semanticTimeline } : {}),
      ...(motionKitPlan ? {motionKitPlan} : {}),
      ...(effectiveTimeline ? { captionSections: buildCaptionSections(episode.scenes, FPS) } : {}),
      ...live,
      ...(typographyProfile ? {typographyProfile} : {}),
    };
    if(isolated){
      await isolated.assertFresh(props[platform]);
      await fs.writeFile(props[platform],`${JSON.stringify(renderProps,null,2)}\n`,{flag:"wx",mode:0o600});
    } else await writeJson(props[platform],renderProps);
  }
  const browser = process.env.HSK_REMOTION_BROWSER_EXECUTABLE
    ? ["--browser-executable", process.env.HSK_REMOTION_BROWSER_EXECUTABLE]
    : [];
  // Check after real cue/live validation, before launching a browser. Legacy
  // render calls without a draft keep their original behavior.
  const inputHash=async()=>{
    try{
      const inputs=await Promise.all(Object.values(props).map(file=>readJson(file)));
      return await renderInputHash(PROJECT_ROOT,inputs,[browser,renderOptions,ranges]);
    }catch{return null;}
  };
  const key=draft?await inputHash():null;
  const finish=async()=>{
    if(key){
      if(await inputHash()!==key)throw Error("Render inputs changed while preparing this video");
      draft.key=key;
    }
    // Isolated candidates retain only their own work/metadata for diagnosis;
    // never recursively delete a caller-selected directory in this profile.
    if(isolated)await isolated.check();
    else await fs.rm(workDir,{recursive:true,force:true});
    return ranges;
  };
  assertActive(PROJECT_ROOT,activeLanguage());
  if(key&&await reuseDraft(draft,key,outputs,(file,platform)=>
    verifyPlatformVideo(file,episodes[platform].threadsNoVideoCta===true?ranges.ctaStart:ranges.totalFrames,execute))){
    log("Reusing verified platform videos. Cover and publication review remain separate.");
    return finish();
  }
  const render = async (platform, output, options) => {
    assertActive(PROJECT_ROOT,activeLanguage());
    if(isolated){await isolated.assertFile(props[platform]);await isolated.assertFresh(output);}
    const result=await execute([
      "render",
      "src/index.ts",
      "HSKAI-Episode",
      output,
      "--props",
      props[platform],
      ...options,
      ...browser,
      ...renderOptions,
      ...(isolated?["--overwrite=false"]:[]),
    ]);
    if(isolated)await isolated.assertFile(output);
    return result;
  };
  const videoOptions = [
    "--codec",
    "h264",
    "--image-format",
    "png",
    "--pixel-format",
    "yuv420p",
    "--color-space",
    "bt709",
    "--muted",
  ];
  if(expert){
    const master=path.join(workDir,"no-cta-master.mp4");
    log("Rendering single CTA-free master...");
    await render("instagram",master,["--codec","h264","--image-format","png","--pixel-format","yuv420p","--color-space","bt709","--audio-codec","aac"]);
    await verifyPlatformVideo(master,ranges.totalFrames,execute);
    for(const platform of Object.keys(episodes)){
      if(isolated){
        await isolated.assertFile(master);await isolated.assertFresh(outputs[platform]);
        await fs.copyFile(master,outputs[platform],fsConstants.COPYFILE_EXCL);
        await isolated.assertFile(outputs[platform]);
      }else{
        await fs.mkdir(path.dirname(outputs[platform]),{recursive:true});
        await fs.copyFile(master,outputs[platform]);
      }
    }
    return finish();
  }
  const body = path.join(workDir, "shared-lesson.mp4");
  const audio = path.join(workDir, "shared-audio.aac");
  log("Rendering shared lesson once...");
  await render("instagram", body, [
    ...videoOptions,
    "--frames",
    ranges.body.join("-"),
  ]);
  log("Rendering continuous shared voice and sound mix...");
  await render("instagram", audio, ["--codec", "aac"]);
  for (const platform of Object.keys(episodes)) {
    if (episodes[platform]?.threadsNoVideoCta === true) {
      log(`Rendering CTA-free ${platform} audio mix...`);
      const platformAudio = path.join(workDir, `${platform}-audio.aac`);
      await render(platform, platformAudio, ["--codec", "aac"]);
      if(isolated){await isolated.assertFile(body);await isolated.assertFile(platformAudio);await isolated.assertFresh(outputs[platform]);}
      else await fs.mkdir(path.dirname(outputs[platform]), { recursive: true });
      await execute([
        "ffmpeg",
        isolated?"-n":"-y",
        "-i",
        body,
        "-i",
        platformAudio,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c",
        "copy",
        "-t",
        String(ranges.ctaStart / FPS),
        "-movflags",
        "+faststart",
        outputs[platform],
      ]);
      if(isolated)await isolated.assertFile(outputs[platform]);
      await verifyPlatformVideo(outputs[platform], ranges.ctaStart, execute);
      continue;
    }
    log(`Rendering ${platform} CTA ending...`);
    const ending = path.join(workDir, `${platform}-ending.mp4`);
    await render(platform, ending, [
      ...videoOptions,
      "--frames",
      ranges.ending.join("-"),
    ]);
    const list = path.join(workDir, `${platform}-concat.txt`);
    // Relative filenames avoid FFmpeg quoting problems with workspace paths.
    if(isolated){
      await isolated.assertFresh(list);
      await fs.writeFile(list,`file 'shared-lesson.mp4'\nfile '${platform}-ending.mp4'\n`,{flag:"wx",mode:0o600});
      await isolated.assertFile(body);await isolated.assertFile(audio);await isolated.assertFile(ending);await isolated.assertFile(list);
      await isolated.assertFresh(outputs[platform]);
    }else{
      await fs.writeFile(list,`file 'shared-lesson.mp4'\nfile '${platform}-ending.mp4'\n`);
      await fs.mkdir(path.dirname(outputs[platform]), { recursive: true });
    }
    await execute([
      "ffmpeg",
      isolated?"-n":"-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      list,
      "-i",
      audio,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c",
      "copy",
      "-t",
      String(ranges.totalFrames / FPS),
      "-movflags",
      "+faststart",
      outputs[platform],
    ]);
    if(isolated)await isolated.assertFile(outputs[platform]);
    await verifyPlatformVideo(outputs[platform], ranges.totalFrames, execute);
  }
  return finish();
}


export function requiresReviewedLessonArt(format) {
  return format === "lesson" || format === "series-part";
}

/** Low-level matched preview render, not a production/package generator.
 * Caller must check source package and use a newly created isolated directory.
 * Both arms reuse the exact same composition, source props and encoder. */
export async function renderMotionComparisonPair({episode,cueTimeline,workDir,motionKitPlan=null,execute=run,measureMix=checkMix}) {
  if(motionKitPlan)assertMotionKitCuePlanMatches(episode,cueTimeline,motionKitPlan);
  assertProMotionV2Review(episode,cueTimeline,visualSystem.proMotion,visualSystem.expertPresentation);
  if (!episode.scenes.every(s=>Number.isSafeInteger(s.durationFrames)&&s.durationFrames>0))
    throw Error("Motion comparison requires exact imported scene frame counts");
  const frames=Math.max(episode.scenes.reduce((n,s)=>n+s.durationFrames,0),
    Math.ceil((episode.audioDurationMs??0)*FPS/1000));
  const common={episode,cueTimeline,captionSections:buildCaptionSections(episode.scenes,FPS),
    ...(motionKitPlan?{motionKitPlan}:{})};
  const browser=process.env.HSK_REMOTION_BROWSER_EXECUTABLE
    ? ["--browser-executable",process.env.HSK_REMOTION_BROWSER_EXECUTABLE]:[];
  const results=[];
  for(const motionVersion of [1,2]){
    const props=path.join(workDir,"v"+motionVersion+"-props.json");
    const video=path.join(workDir,"v"+motionVersion+".mp4");
    // Unique output directory; refuse to replace a prior comparison.
    await fs.writeFile(props,JSON.stringify({...common,motionVersion}),{flag:"wx"});
    const started=performance.now();
    const performanceResult=await execute(["render","src/index.ts","HSKAI-Episode",video,"--props",props,
      "--codec","h264","--image-format","png","--pixel-format","yuv420p",
      "--color-space","bt709","--audio-codec","aac",...browser],{measurePeakRss:true});
    const wallMs=Math.round(performance.now()-started);
    await verifyPlatformVideo(video,frames,execute);
    // Metadata alone cannot prove the entire output decodes.
    await execute(["ffmpeg","-v","error","-xerror","-i",video,"-map","0:v:0","-map","0:a:0","-f","null","-"]);
    const audioMix=await measureMix(video,visualSystem.proMotion.sound.maxTruePeakDbtp);
    const rss=performanceResult?.peakRssBytes;
    const validRss=Number.isSafeInteger(rss)&&rss>0&&typeof performanceResult.peakRssMethod==="string";
    results.push({motionVersion,video:path.basename(video),wallMs,audioMix,decoded:true,
      peakRssBytes:validRss?rss:null,peakRssMethod:validRss?performanceResult.peakRssMethod:null,
      peakRssUnavailableReason:validRss?null:performanceResult?.peakRssUnavailableReason??"No measured RSS returned",
      bytes:(await fs.stat(video)).size,sha256:await videoHash(video),frames});
  }
  return results;
}

/** Use the existing registered content identity, not a new format registry.
 * Current series parts intentionally share the illustrated lesson renderer. */
export function motionComparisonFormat(episode) {
  const identity=episode.contentIdentity;
  const errors=validateContentIdentity(identity);
  if(errors.length || identity.id!==episode.id ||
      !configuredLanguageCodes().includes(episode.languageCode) ||
      identity.language!==languageFromCode(episode.languageCode))
    throw Error("Motion comparison requires a valid existing content identity");
  if(identity.type==="expert" && episode.kind==="expert" &&
      episode.motionDesignStyle===visualSystem.expertPresentation.styleId)return identity.type;
  if(identity.type==="advertisement" && episode.kind==="advertisement" &&
      episode.motionDesignStyle==="minimalist-promo-v1")return identity.type;
  if(["lesson","series-part"].includes(identity.type) && !["expert","advertisement"].includes(episode.kind) &&
      proMotionActive(episode,visualSystem.proMotion))return identity.type;
  throw Error("Motion comparison content identity and renderer route do not match");
}

/** Only existing authored promo asset fields; never invent captures. */
export function promoComparisonAssets(episode) {
  return [...new Set(episode.scenes.flatMap(({promoVisual:v})=>v?[
    v.assetPath,v.backdropPath,v.screenMotion?.leadInPath,v.screenImage,v.screenMotion?.previous?.screenImage
  ].filter(Boolean).map(file=>file.replace(/^public\//,"")):[]))];
}

/** Authored public assets and shared renderer media, not a second registry.
 * The existing SFX inventory is shared by both arms; include every possible
 * pro effect because V1 and V2 can intentionally select different variants. */
export function comparisonRenderAssets(episode,format) {
  const visualBeats=episode.scenes.flatMap(scene=>scene.visualBeats??[]);
  return [...new Set([
    "branding/hsk-ai-logo-1024.png",
    ...(visualBeats.some(beat=>beat.aiAssistantLogos)?["branding/ai-assistants/chatgpt.svg",
      "branding/ai-assistants/claude.svg","branding/ai-assistants/deepseek.svg"]:[]),
    ...visualBeats.map(beat=>beat.screenImage),
    ...(format==="advertisement"?promoComparisonAssets(episode):[]),
    ...(format==="lesson"||format==="series-part"?Object.values(PRO_SFX).map(effect=>effect.file):
      ["sfx/soft-cut.wav","sfx/soft-tap.wav"]),
    ...(visualSystem.sound.backgroundMusic.enabled?[episode.backgroundMusicSrc]:[])
  ].filter(Boolean))];
}

/** Reuse the repository's existing local source-tree evidence. No fetch,
 * pull, checkout or merge in this read-only comparison. */
export function comparisonSourceIdentity({runGit=spawnSync,cwd=PROJECT_ROOT}={}) {
  const result=runGit("git",["rev-parse","--verify","HEAD"],{cwd,encoding:"utf8",timeout:30000,windowsHide:true});
  const commit=String(result.stdout??"").trim();
  if(result.error||result.status!==0||!/^[a-f0-9]{40}$/i.test(commit))
    throw Error("Motion comparison requires a verifiable local Git commit");
  return {commit,...describeSourceTree({run:runGit,cwd})};
}

/** A saved plan alone cannot prove it was used in the original render.
 * Legacy packages with ambiguous extra plan files must not silently change arms. */
export async function loadComparisonMotionKit({root,status,episode,cueTimeline}) {
  const file=path.join(root,"motion-kit-cue-plan.json");
  let hash;
  try {hash=await videoHash(file);}
  catch(e){if(e.code!=="ENOENT")throw e;}
  if(!hash){
    if(status.motionKitPlanSha256)throw Error("Motion comparison missing recorded MotionKit plan");
    return null;
  }
  if(status.motionKitPlanSha256!==hash)
    throw Error("Motion comparison cannot establish original MotionKit plan identity; use an eligible unambiguous source package");
  const plan=await readJson(file);
  if(plan.selectionOwner!=="Codex")throw Error("Motion comparison requires a real Codex-selected MotionKit plan");
  assertMotionKitCuePlanMatches(episode,cueTimeline,plan);
  return {file,plan};
}

/** Resolve the existing shared/separate voice routes; no new platform templates. */
export function comparisonDestination(base,platform,registered) {
  if(!APPROVED_PUBLICATION_PLATFORMS.includes(platform)||(platform==="threads"&&base.languageCode!=="ru-RU"))throw Error("Unsupported comparison platform");
  if(registered?.sharedMediaOwner!==undefined){
    if(registered.sharedMediaOwner!=="instagram"||!["instagram","facebook"].includes(platform))
      throw Error("Invalid common review media owner");
    return {separateVoice:true,variant:true,mediaOwner:"instagram",sharedPrivateMessage:true};
  }
  return {separateVoice:usesSeparateCtaVoice(base,platform),variant:platform!=="instagram"};
}

/** Shared exact voice/timeline resolver for motion and isolated sound review.
 * Caller independently guards the locale-wide publication history. */
export async function loadRegisteredReviewVoice(base,status,platform){
  if(status?.stage!=="rendered-pending-owner-approval"||status.contentHash!==episodeContentHash(base))
    throw Error("Comparison requires exact pending root review identity");
  const root=reviewDir(base.id);
  const route=comparisonDestination(base,platform,status.platformPackages?.[platform]);
  const variantRoot=route.variant?path.join(root,route.mediaOwner??platform):root;
  const episodeFile=path.join(variantRoot,"episode.json");
  const timelineFile=path.join(route.separateVoice?variantRoot:root,"cue-timeline.json");
  const episode=route.variant?await readJson(episodeFile):base;
  assertEpisodeLanguage(episode);
  if(episode.id!==base.id)throw Error("Comparison platform source identity mismatch");
  const existingPackage=await requirePlatformPackage(base,status,platform);
  const productionEpisodeFile=route.sharedPrivateMessage?existingPackage.episode:episodeFile;
  const productionEpisode=route.sharedPrivateMessage?await readJson(productionEpisodeFile):episode;
  if(!status.platformPackages?.[platform]||
      existingPackage.contentHash!==episodeContentHash(productionEpisode))
    throw Error("Comparison requires exact registered platform media");
  const variantStatusFile=route.separateVoice?path.join(variantRoot,"status.json"):null;
  if(variantStatusFile){
    const variantStatus=await readJson(variantStatusFile);
    if(variantStatus.stage!=="rendered-pending-owner-approval"||
        variantStatus.contentHash!==episodeContentHash(episode)||
        variantStatus.videoSha256!==existingPackage.videoSha256||
        episode.ctaPlatform!==(route.mediaOwner??platform)||episode.audioSha256===base.audioSha256||
        (route.sharedPrivateMessage&&episode.ctaReviewOnly!==true))
      throw Error("Comparison requires its exact separately imported and rendered voice package");
  }
  return {route,episode,episodeFile,timelineFile,productionEpisodeFile,variantStatusFile,existingPackage};
}

/** Manual review-only entry point: current unapproved platform package.
 * No TTS, CTA registration, invalidation, publish or package writes.
 * checkOnly runs the same source gates without creating any output. */
export async function renderReviewMotionComparison(id,{checkOnly=false,platform="instagram"}={}) {
  safeId(id);
  assertNotPreviouslyPublished(id);
  const root=reviewDir(id);
  const publicationGuard=()=>assertUnpostedComparison({root:PROJECT_ROOT,reviewRoot:root,id,language:activeLanguage()});
  publicationGuard();
  const baseFile=path.join(root,"episode.json"),statusFile=path.join(root,"status.json");
  const base=await readJson(baseFile),status=await readJson(statusFile);
  if(base.id!==id || status.stage!=="rendered-pending-owner-approval" ||
      status.contentHash!==episodeContentHash(base))
    throw Error("Motion comparison requires the exact current unapproved review package");
  assertEpisodeLanguage(base);
  const {route,episode,episodeFile,timelineFile,productionEpisodeFile,variantStatusFile,existingPackage}=await loadRegisteredReviewVoice(base,status,platform);
  const cueTimeline=await readJson(timelineFile);
  const format=motionComparisonFormat(episode);
  assertProMotionV2Review(episode,cueTimeline,visualSystem.proMotion,visualSystem.expertPresentation);
  if(format==="expert"){
    const policy=await readJson(path.join(PROJECT_ROOT,"content","creative-formats.json"));
    if(policy.expertPolicy.renderReviewEnabled!==true)throw Error("Expert review is disabled");
  }else if(format==="advertisement"){
    validatePromoMedia(episode);
    const {plan}=reviewPromoPlan(id,{language:activeLanguage()});
    const scenes=episode.scenes.filter(s=>s.kind!=="cta");
    if(scenes.length!==plan.beats.length || scenes.some((scene,i)=>
      scene.id!==plan.beats[i].id || JSON.stringify(scene.promoVisual)!==JSON.stringify(plan.beats[i].visual)))
      throw Error("Motion comparison promo source visuals no longer match the reviewed plan");
  }else{
    if(format==="series-part"&&!episode.storytelling)throw Error("Series comparison needs the existing storytelling plan");
    if(episode.storytelling)validateStorytellingWordTiming(episode);
    const {assertMeaningVisualsCovered}=await import("./meaning-visual-preflight.mjs");
    await assertMeaningVisualsCovered(episode);
  }
  const motionKit=route.separateVoice?null:await loadComparisonMotionKit({root,status,episode,cueTimeline});
  const voice=await requireApprovedVoiceProfile(id,{allowPendingSample:false});
  if(voice.provider!==episode.voiceProvider||voice.profileId!==episode.voiceProfileId||voice.locale!==episode.languageCode||
      episode.voiceTextHash!==narrationHash(episode))
    throw Error("Motion comparison requires the original approved localized voice");
  const publicRoot=await fs.realpath(path.join(PROJECT_ROOT,"public"));
  const audio=await fs.realpath(path.resolve(publicRoot,episode.audioSrc));
  if(!audio.startsWith(publicRoot+path.sep))throw Error("Motion comparison voice path escaped public");
  assertImportedAudioHash(episode,await fs.readFile(audio));
  const {assertLessonArtReviewed}=await import("./review-lesson-art.mjs");
  const art=await assertLessonArtReviewed(episode,{persist:false});
  const artHashes=Object.fromEntries((art?.frames??[]).map(f=>[f.name,f.sha256]));
  if(requiresReviewedLessonArt(format)&&!Object.keys(artHashes).length)throw Error("Motion comparison needs reviewed source frames");
  // Read only the original package; output goes outside any episode package.
  const relativeAssets=[...Object.keys(artHashes).map(name=>"lesson-art/"+id+"/"+name+".jpg"),
    ...comparisonRenderAssets(episode,format)];
  const assets=await Promise.all([...new Set(relativeAssets)].map(async relative=>{
    const real=await fs.realpath(path.resolve(publicRoot,relative));
    if(!real.startsWith(publicRoot+path.sep)||!(await fs.stat(real)).isFile())
      throw Error("Motion comparison asset escapes the public root or is not a file");
    return real;
  }));
  const sourceFiles=[...new Set([baseFile,episodeFile,productionEpisodeFile,timelineFile,statusFile,...(variantStatusFile?[variantStatusFile]:[]),audio,existingPackage.video,
    existingPackage.captions,existingPackage.post,...(motionKit?[motionKit.file]:[]),...assets,
    ...["package.json","package-lock.json","remotion.config.ts","content/visual-system.json",
      "content/creative-formats.json","src/index.ts","src/EpisodeComposition.tsx"].map(file=>path.join(PROJECT_ROOT,file))])];
  const snapshot=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async file=>
    [path.relative(PROJECT_ROOT,file),await videoHash(file)])));
  const sourceIdentity=comparisonSourceIdentity();
  const before=await snapshot();
  if(before[path.relative(PROJECT_ROOT,audio)]!==episode.audioSha256 ||
      Object.entries(artHashes).some(([name,hash])=>before[path.join("public","lesson-art",id,name+".jpg")]!==hash))
    throw Error("Motion comparison verified voice or reviewed art changed before rendering");
  if(checkOnly)return {mode:"READ_ONLY_PREFLIGHT",episodeId:id,format,languageCode:episode.languageCode,platform,
    sourceIdentity,sourceHashes:before,motionKitReviewApplied:Boolean(motionKit),readyForIsolatedRender:true,
    realVisualReviewRequired:true,productionEnabled:false,publishingAuthorized:false,ownerApproved:false};
  const reviewRoot=await fs.realpath(path.join(PROJECT_ROOT,"review"));
  const outputRoot=path.join(reviewRoot,".professional-motion-v2");
  await fs.mkdir(outputRoot,{recursive:true});
  if(await fs.realpath(outputRoot)!==outputRoot)throw Error("Motion comparison output must be an isolated directory");
  const out=await fs.mkdtemp(path.join(outputRoot,id+"-"+activeLanguage()+"-"+platform+"-"));
  const results=await renderMotionComparisonPair({episode,cueTimeline,workDir:out,motionKitPlan:motionKit?.plan??null});
  publicationGuard();
  assertNotPreviouslyPublished(id);
  if(JSON.stringify(before)!==JSON.stringify(await snapshot()) ||
      JSON.stringify(sourceIdentity)!==JSON.stringify(comparisonSourceIdentity()))
    throw Error("Motion comparison source changed during render; discard this pair");
  publicationGuard();
  const report={mode:"REVIEW_ONLY",episodeId:id,format,languageCode:episode.languageCode,platform,
    sourceIdentity,sourceHashes:before,reviewedArtHashes:artHashes,originalVoiceSha256:episode.audioSha256,
    results,renderHost:{platform:process.platform,arch:process.arch,node:process.version,
      availableParallelism:os.availableParallelism(),totalMemoryBytes:os.totalmem()},
    peakRssScope:"OS-reported maximum RSS; not summed concurrent process-tree memory",
    objectiveAudioPeakPassed:results.every(r=>r.audioMix.ok),
    motionKitReviewApplied:Boolean(motionKit),realListeningRequired:true,productionEnabled:false,publishingAuthorized:false,ownerApproved:false,
    realVisualReviewRequired:true,output:out};
  return await saveMotionComparisonReport(out,report);
}

/** Preserve failed measurements without reporting a successful QA command. */
export async function saveMotionComparisonReport(out,report){
  const file=path.join(out,"comparison-report.json");
  await fs.writeFile(file,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  if(report.objectiveAudioPeakPassed!==true)
    throw Error("Motion comparison objective true-peak check failed; diagnostic report: "+file);
  return report;
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const [id,...args]=process.argv.slice(2);
  const languages=args.filter(a=>a.startsWith("--language="));
  const platforms=args.filter(a=>a.startsWith("--platform="));
  const checks=args.filter(a=>a==="--check");
  if(!id||languages.length>1||platforms.length>1||checks.length>1||
      args.length!==languages.length+platforms.length+checks.length)
    throw Error("Usage: npm run content:motion:compare -- <unapproved-rendered-episode-id> [--check] [--language=ru|tg] [--platform=instagram|youtube|facebook|tiktok|threads]");
  const language=requireLanguage(languages[0]?.slice("--language=".length)??activeLanguage());
  const platform=platforms[0]?.slice("--platform=".length)??"instagram";
  withLanguage(language,()=>renderReviewMotionComparison(id,{checkOnly:checks.length===1,platform}))
    .then(report=>console.log(JSON.stringify(report,null,2)))
    .catch(error=>{console.error("Motion comparison BLOCKED: "+error.message);process.exitCode=1;});
}
