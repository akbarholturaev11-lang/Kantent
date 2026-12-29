import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { assertNotPreviouslyPublished } from "./published-evidence.mjs";
import { requireFreshGitMain } from "./git-freshness.mjs";
import {privatePreparationRenderOptions} from "./cloud-private-preparation.mjs";
import { getPlatformCtaStatus, assertSeparateCtaReview, threadsLessonPostText } from "./platform-cta.mjs";
import {assertReviewMediaMutable} from "./publication-ledger.mjs";
import {activeLanguage} from "./language-context.mjs";
import { readCtaLab, validateCtaEpisode } from "./cta-lab.mjs";
import { prepareSemanticRender } from "./semantic-review-integration.mjs";
import { validateProductionDuration } from "./duration-policy.mjs";
import { validateLessonPresentation } from "./lesson-presentation-policy.mjs";
import { assertLessonArtReviewed } from "./review-lesson-art.mjs";
import { assertMeaningVisualsCovered } from "./meaning-visual-preflight.mjs";
import { liveEventRenderProps } from "./live-event-render.mjs";
import { compileMotionDesignTimeline } from "./motion-design-plan.mjs";
import { compileCueTimeline } from "./compile-cue-timeline.mjs";
import { groupTimedCaptions } from "./caption-utils.mjs";
import { buildActionCaptionScenes, validateActionSubtitlePages } from "./action-text-layout.mjs";
import { assertImportedAudioHash, hasCurrentImportedVoice } from "./voice-import-state.mjs";
import {
  captionsToSrt,
  assertInstagramReviewBase,
  episodeContentHash,
  narrationHash,
  PROJECT_ROOT,
  readJson,
  readStatus,
  requireApprovedVoiceProfile,
  reviewDir,
  validateEpisode,
  writeStatus,
  writeJson,
} from "./lib.mjs";
import { verifyPlatformVideo } from "./render-platform-videos.mjs";
import { renderVideoCover } from "./video-cover.mjs";

const [id,...args]=process.argv.slice(2);
const platform=args.length===0?"tiktok":args.length===2&&args[0]==="--platform"?args[1]:null;
if(!["tiktok","threads","instagram"].includes(platform))throw Error("Use <episode-ID> [--platform tiktok|threads|instagram]");
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id ?? "")) {
  throw new Error("Foydalanish: node scripts/render-tiktok-review.mjs <episode-ID>");
}
const sourceRevision = requireFreshGitMain();
assertNotPreviouslyPublished(id);
const folder = path.join(reviewDir(id), platform);
const episodePath = path.join(folder, "episode.json");
const episode = await readJson(episodePath);
assertSeparateCtaReview(episode,platform,{variant:true});
const reviewGuard=()=>assertReviewMediaMutable({root:PROJECT_ROOT,reviewRoot:reviewDir(id),id,language:activeLanguage(),platform});
reviewGuard();
const visualSystem = await readJson(path.join(PROJECT_ROOT, "content", "visual-system.json"));
validateLessonPresentation(episode, visualSystem.lessonPresentation);
// Lesson-art review service: current frames must pass before any render.
await assertLessonArtReviewed(episode);
await assertMeaningVisualsCovered(episode);
const lab = await readCtaLab();
const platformCta = getPlatformCtaStatus(lab, platform,{reviewOnly:platform==="instagram"});
// Explicit Threads review is staged; production publishing remains disabled.
if (!platformCta.readyForDraft || (platform==="tiktok"&&!platformCta.publishingAuthorized)) {
  throw new Error("TikTok CTA or owner destination authorization is not ready.");
}
const ctaValidation = validateCtaEpisode(episode, lab);
if (!ctaValidation.valid) {
  throw new Error(`CTA rejasi yangilanishi kerak:\n${ctaValidation.errors.join("\n")}`);
}
validateEpisode(episode);
const voiceProfile = await requireApprovedVoiceProfile(id);
const verifyInstagramBase=async()=>{
  if(platform!=="instagram")return;
  const base=await readJson(path.join(reviewDir(id),"episode.json"));
  assertInstagramReviewBase(base,episode);
  if(!await hasCurrentImportedVoice(base,voiceProfile,{projectRoot:PROJECT_ROOT}))
    throw Error("Instagram review original lesson audio or word cues are no longer verified");
};
await verifyInstagramBase();
if (episode.voiceProvider !== voiceProfile.provider || episode.voiceProfileId !== voiceProfile.profileId) {
  throw new Error("TikTok review voice does not match the approved profile.");
}
if (!episode.audioSrc || episode.voiceTextHash !== narrationHash(episode)) {
  throw new Error("TikTok voice and timed captions must be generated for the current narration.");
}
if (!episode.captions?.length || episode.captionSource !== "gemini-word-timestamps") {
  throw new Error("Verified word-level captions are required before rendering TikTok review. Recover STT on the saved audio via the approved route.");
}
const perWordCueCount = episode.captions.filter(
  (caption) => caption.text.trim().split(/\s+/).length <= 2,
).length;
if (perWordCueCount / episode.captions.length < 0.8) {
  throw new Error("TikTok review captions are not word-timed.");
}
const semanticTimeline = prepareSemanticRender(episode);
const liveEventLang = episode.languageCode === "tg-TJ" ? "tg" : "ru";
const hasLiveEventSpec = await fs.access(new URL(`../content/live-events/${episode.id}.${liveEventLang}.json`, import.meta.url)).then(() => true, () => false);
const motionTimeline = compileMotionDesignTimeline(episode, visualSystem.lessonPresentation, { skipVisualHold: hasLiveEventSpec });
const cueTimeline = compileCueTimeline(episode, {
  fps: 30,
  presentationPolicy: visualSystem.lessonPresentation,
  semanticTimeline,
});
validateActionSubtitlePages(
  groupTimedCaptions(cueTimeline.wordCues, {
    ...visualSystem.captions,
    sections: cueTimeline.captionSections,
  }),
  buildActionCaptionScenes(episode, cueTimeline, 30),
  30,
);
assertImportedAudioHash(episode, await fs.readFile(path.join(PROJECT_ROOT, "public", episode.audioSrc)));
try {
  await fs.access(path.join(folder, "approval.json"));
  throw new Error("An approval record exists; this TikTok review package cannot be replaced.");
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const durationValidation = validateProductionDuration(episode, visualSystem.duration);
const propsPath = path.join(folder, "render-props.json");
const videoPath = path.join(folder, "video.mp4");
if (semanticTimeline) {
  await writeJson(path.join(folder, "visual-timeline.json"), semanticTimeline);
}
if (motionTimeline) await writeJson(path.join(folder, "motion-timeline.json"), motionTimeline);
await writeJson(path.join(folder, "cue-timeline.json"), cueTimeline);
const liveFrames = Math.max(
  episode.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0),
  Math.ceil(((episode.audioDurationMs ?? 0) * 30) / 1000),
);
// Live-event motion: an active episode renders its compiled event track or fails.
const live = await liveEventRenderProps({ episode, cueTimeline, frames: liveFrames });
await writeJson(propsPath, { episode, cueTimeline, ...live });
const remotion = path.join(PROJECT_ROOT, "node_modules", ".bin", "remotion");
const render = spawnSync(
  remotion,
  [
    "render", "src/index.ts", "HSKAI-Episode", videoPath,
    "--props", propsPath,
    "--codec", "h264",
    "--image-format", "jpeg",
    "--pixel-format", "yuv420p",
    "--color-space", "bt709",
    ...(process.env.HSK_REMOTION_BROWSER_EXECUTABLE?["--browser-executable",process.env.HSK_REMOTION_BROWSER_EXECUTABLE]:[]),
    ...privatePreparationRenderOptions(),
  ],
  { cwd: PROJECT_ROOT, stdio: ["ignore", "inherit", "inherit"] },
);
if (render.error) throw render.error;
if (render.status !== 0) {
  throw new Error(`Remotion TikTok review render failed (exit ${render.status}).`);
}
const totalFrames = Math.max(
  episode.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0),
  Math.ceil(((episode.audioDurationMs ?? 0) * 30) / 1000),
);
await verifyPlatformVideo(videoPath, totalFrames, (args) => {
  const executable = args[0] === "ffprobe" ? "ffprobe" : remotion;
  const commandArgs = args[0] === "ffprobe" ? args.slice(1) : args;
  const result = spawnSync(executable, commandArgs, {
    cwd: PROJECT_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  return result.stdout;
});

const sections = cueTimeline.captionSections;
await fs.writeFile(
  path.join(folder, "captions.srt"),
  captionsToSrt(episode.captions, visualSystem.captions, sections),
  "utf8",
);
const hashtags = (episode.hashtags ?? []).join(" ");
const postText=platform==="threads"?threadsLessonPostText(episode,lab):
  `${episode.caption || episode.title}\n\n${hashtags}\n\n${episode.cta}`;
const TIKTOK_TOPIC_LABEL = episode.languageCode === "uz-UZ" ? "Mavzu" : "Тема";
await fs.writeFile(
  path.join(folder, "post.md"),
  `${postText}\n\n${TIKTOK_TOPIC_LABEL}: ${episode.title}\nПлатформа: ${platform}\nСтатус: только локальная проверка; точное одобрение публикации ещё не дано\n`,
  "utf8",
);
await fs.rm(propsPath, { force: true });
const videoSha256 = createHash("sha256").update(await fs.readFile(videoPath)).digest("hex");
const cover = await renderVideoCover({ episode, video: videoPath, output: path.join(folder, "cover.jpg") });
const postSha256=createHash("sha256").update(await fs.readFile(path.join(folder,"post.md"))).digest("hex");
if(platform==="threads"&&(totalFrames>300*30||(await fs.stat(videoPath)).size>1_000_000_000))
  throw Error("Threads review exceeds video limits");
reviewGuard();
await verifyInstagramBase();
await writeJson(path.join(folder, "status.json"), {
  stage: "rendered-pending-owner-approval",
  sourceRevision,
  updatedAt: new Date().toISOString(),
  platform,
  publicationAuthorized: false,
  ...(platform==="instagram"?{ctaReviewOnly:true,ctaReviewBaseHash:episode.ctaReviewBaseHash,
    sharedReviewPlatforms:["instagram","facebook"],sharedMediaOwner:"instagram",
    captionsSha256:createHash("sha256").update(await fs.readFile(path.join(folder,"captions.srt"))).digest("hex"),
    sharedReviewTargets:Object.fromEntries(["instagram","facebook"].map(target=>{
      const state=getPlatformCtaStatus(lab,target,{reviewOnly:true});
      if(!state.readyForDraft)throw Error("Shared private-message destination configuration changed");
      return [target,{accountId:state.accountEvidence.accountId,automationId:state.accountEvidence.automationId,
        deliveryVerified:state.deliveryVerified,deliveryAccepted:state.deliveryAccepted,
        deliveryEvidence:state.deliveryEvidence,publicationAuthorized:false,videoSha256}];
    }))}:{}),
  ctaExperimentId: episode.ctaExperiment.id,
  ctaRuleVersion: ctaValidation.ruleVersion,
  contentHash: episodeContentHash(episode),
  videoSha256,
  postSha256,
  ...cover,
  durationSec: Number((totalFrames / 30).toFixed(2)),
  durationValidation,
  voiceProfileId: voiceProfile.profileId,
  timingSource: episode.captionSource,
});
if(platform==="instagram"){
  // The candidate must never replace the root Instagram package or become
  // eligible for the existing production/approval/publish paths.
  console.log("Instagram keyword CTA isolated review only: "+videoPath);
  process.exit(0);
}
const rootStatus = await readStatus(id);
const baseEpisode = await readJson(path.join(reviewDir(id), "episode.json"));
rootStatus.platformPackages = {
  ...(rootStatus.platformPackages ?? {}),
  [platform]: {
    platform,
    folder,
    episode: episodePath,
    video: videoPath,
    captions: path.join(folder, "captions.srt"),
    post: path.join(folder, "post.md"),
    contentHash: episodeContentHash(episode),
    baseContentHash: episodeContentHash(baseEpisode),
    ctaExperimentId: episode.ctaExperiment.id,
    ctaCopyHash: episode.ctaExperiment.copyHash,
    ctaRuleVersion: ctaValidation.ruleVersion,
    videoSha256,
  postSha256,
    ...cover,
  },
};
await writeStatus(id, rootStatus);
console.log(`${platform} video tayyor, faqat ko‘rib chiqish uchun: ${videoPath}`);
console.log(`CTA: ${episode.ctaExperiment.id}; davomiylik: ${(totalFrames / 30).toFixed(2)} s.`);
console.log(platform+" nashr qilinmadi; aniq video, post, sozlamalar va vaqt hali tasdiqlanmagan.");
