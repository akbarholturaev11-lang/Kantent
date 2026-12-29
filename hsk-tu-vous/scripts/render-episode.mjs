import {retainDraft,discardDraft} from "./ai-render-cache.mjs";
import {assertExpertMediaUnposted} from "./expert-format.mjs";
import {assertReviewMediaMutable} from "./publication-ledger.mjs";
import {activeLanguage, languageFromCode} from "./language-context.mjs";
import {compilePromoTimeline} from './promo-production.mjs';
import { assertNotPreviouslyPublished } from "./published-evidence.mjs";
import { requireFreshGitMain } from "./git-freshness.mjs";
import {privatePreparationRenderOptions} from "./cloud-private-preparation.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { readCtaLab, writeCtaLab } from "./cta-lab.mjs";
import { seriesPartEndLine } from "./cta-endings.mjs";
import {
  prepareExportEpisodes,
  expertExportIdentity,
  noCtaExportIdentity,
  platformPackagePaths,
  videoHash,
} from "./platform-exports.mjs";
import { renderSharedPlatformVideos } from "./render-platform-videos.mjs";
import { assertLiveEventTrackReady } from "./live-event-render.mjs";
import {threadsNoCtaPostText,threadsSharedPostText,sharedPrivateMessageProductionEnabled} from "./platform-cta.mjs";
import { prepareSemanticRender } from "./semantic-review-integration.mjs";
import { validateProductionDuration } from "./duration-policy.mjs";
import { compileMotionDesignTimeline } from "./motion-design-plan.mjs";
import { assertCueTimelineMatches } from "./cue-timeline.mjs";
import { compileCueTimeline } from "./compile-cue-timeline.mjs";
import {compileMotionKitCuePlan} from "./motion-kit-cue-plan.mjs";
import {loadValidCodexMotionTestDecision} from "./codex-motionkit-test.mjs";
import { buildCaptionSections, groupTimedCaptions } from "./caption-utils.mjs";
import { buildActionCaptionScenes, validateActionSubtitlePages } from "./action-text-layout.mjs";
import { assertImportedAudioHash } from "./voice-import-state.mjs";
import { sha256 } from "./voice-checkpoint.mjs";
import { runSfxPreparation } from "./render-sfx-step.mjs";
import { validateLessonPresentation } from "./lesson-presentation-policy.mjs";
import { assertLessonArtReviewed } from "./review-lesson-art.mjs";
import { assertMeaningVisualsCovered } from "./meaning-visual-preflight.mjs";
import { renderVideoCover } from "./video-cover.mjs";
import {
  getEpisode,
  episodeContentHash,
  invalidateReviewArtifacts,
  requireCurrentCta,
  narrationHash,
  PROJECT_ROOT,
  readJson,
  reviewDir,
  requireApprovedVoiceProfile,
  writeJson,
  writeStatus,
  captionsToSrt,
  validateEpisode,
} from "./lib.mjs";

const id = process.argv[2];
if (!id) throw new Error("Foydalanish: npm run content:render -- <mavzu-ID>");
import {assertActive} from "./ai-operations.mjs";
assertActive(PROJECT_ROOT,activeLanguage());
const sourceRevision = requireFreshGitMain();
assertNotPreviouslyPublished(id);
const mediaGuard=()=>assertReviewMediaMutable({root:PROJECT_ROOT,reviewRoot:reviewDir(id),id,language:activeLanguage()});
mediaGuard();
const { episode, filePath } = await getEpisode(id,{requireEditorialReview:true});
const visualSystem = await readJson(
  path.join(PROJECT_ROOT, "content", "visual-system.json"),
);
validateEpisode(episode);
const expert=episode.kind==="expert";
// Owner rule 2026-12-07: a serial part ends on its story's question, no CTA on any platform.
const ctaFreeSeries=episode.endingPolicy==="no-cta";
if(expert)await assertExpertMediaUnposted(PROJECT_ROOT,id,languageFromCode(episode.languageCode));
const expertPolicy=expert?(await readJson(path.join(PROJECT_ROOT,"content/creative-formats.json"))).expertPolicy:null;
if(expert){
  if(expertPolicy.renderReviewEnabled!==true)throw Error("Expert render review is disabled");
  const status=await readJson(path.join(reviewDir(id),"status.json"));
  if(!["voice-and-captions-imported","render-failed","rendered-pending-owner-approval","rendering"].includes(status.stage))throw Error("Expert review render requires unapproved imported voice");
  try{await fs.access(path.join(reviewDir(id),"approval.json"));throw Error("Expert approved review cannot be overwritten");}catch(error){if(error.code!=="ENOENT")throw error;}
}else validateLessonPresentation(episode, visualSystem.lessonPresentation);
// Lesson-art review service: current frames must pass before any render.
await assertLessonArtReviewed(episode);
if(!expert)await assertMeaningVisualsCovered(episode);
// Live-event motion: from its approved date the event track replaces both gates above.
await assertLiveEventTrackReady(episode);
// Owner 2026-12-29: from its date the cartoon look needs this episode's staged story.
(await import("./studio/production.mjs")).studioStoryPreflight(episode);
const ctaValidation = expert?null:await requireCurrentCta(episode);
const voiceProfile = await requireApprovedVoiceProfile(id,{allowPendingSample:!expert});
if (episode.voiceProvider !== voiceProfile.provider)
  throw new Error("Episode voice provider does not match the active voice profile.");
if (episode.audioSrc && episode.voiceProfileId !== voiceProfile.profileId)
  throw new Error(
    "Аудио сделано по другому профилю. Не заменяйте закреплённый голос.",
  );
if (!episode.audioSrc)
  throw new Error(
    "Approved matching voice must be imported before Remotion rendering. Check the selected profile and reuse a valid saved take.",
  );
if (episode.voiceTextHash !== narrationHash(episode))
  throw new Error(
    "Озвучка подготовлена по другой версии сценария. Сгенерируйте текст заново и импортируйте совпадающие MP3+субтитры.",
  );
const audioPath = path.join(PROJECT_ROOT, "public", episode.audioSrc);
await fs.access(audioPath);
assertImportedAudioHash(episode, await fs.readFile(audioPath));
if (
  !episode.captions?.length ||
  episode.captionSource !== "gemini-word-timestamps"
) {
  throw new Error(
    "Verified word-level captions must be imported before rendering. Preserve saved audio and recover STT using the approved language/format route.",
  );
}
const perWordCueCount = episode.captions.filter(
  (caption) => caption.text.trim().split(/\s+/).length <= 2,
).length;
if (perWordCueCount / episode.captions.length < 0.8) {
  throw new Error(
    "Verified word-level caption cues are incomplete; diagnose STT/alignment and resume import from saved audio. Do not regenerate a good take.",
  );
}
// Verify every spoken action against real Gemini word captions BEFORE writing
// working copies, CTA registrations or production packages.
const durationValidation = expert?(()=>{const durationSec=episode.scenes.reduce((sum,s)=>sum+s.durationFrames,0)/30;const targetRangeSec=expertPolicy.durationTargetSec;return {durationSec,targetRangeSec,withinTargetBand:durationSec>=targetRangeSec[0]&&durationSec<=targetRangeSec[1]};})():validateProductionDuration(episode, visualSystem.duration);
const semanticTimeline = prepareSemanticRender(episode);
const promoTimeline=compilePromoTimeline(episode);
const liveEventLang = languageFromCode(episode.languageCode);
const hasLiveEventSpec = await fs.access(new URL(`../content/live-events/${episode.id}.${liveEventLang}.json`, import.meta.url)).then(() => true, () => false);
const motionTimeline = compileMotionDesignTimeline(episode, visualSystem.lessonPresentation, { skipVisualHold: hasLiveEventSpec });
const cueTimeline = compileCueTimeline(episode, {
  fps: 30,
  presentationPolicy: visualSystem.lessonPresentation,
  semanticTimeline,
});
const motionKitEnv=process.env.HSK_AI_MOTION_KIT_REVIEW ?? "0";
if(!["0","1"].includes(motionKitEnv))
  throw Error("HSK_AI_MOTION_KIT_REVIEW must be 0 (default) or explicit 1");
if(motionKitEnv==="1" && ["approved","published"].includes(episode.publishingStatus))
  throw Error("MotionKit review cannot modify approved or published video snapshots");
// TEST ONLY: the existing Codex agent decides; no model/API is invoked here.
const codexMotionDecision=!expert&&motionKitEnv==="1"
  ? (await loadValidCodexMotionTestDecision(episode.id)).decision
  : null;
const motionKitPlan=!expert&&codexMotionDecision
  ? compileMotionKitCuePlan(episode,cueTimeline,{contentType:"lesson",codexDecision:codexMotionDecision})
  : null;
validateActionSubtitlePages(
  groupTimedCaptions(cueTimeline.wordCues, {
    ...visualSystem.captions,
    sections: cueTimeline.captionSections,
  }),
  buildActionCaptionScenes(episode, cueTimeline, 30),
  30,
);
const folder = reviewDir(id);
mediaGuard();
await fs.mkdir(folder, { recursive: true });
episode.publishingStatus = "pending-owner-review";
const lab = expert?null:await readCtaLab();
const seriesEndLine = ctaFreeSeries ? seriesPartEndLine(lab, episode.contentIdentity?.series?.part) : null;
const { episodes, registrations } = prepareExportEpisodes(episode, lab);
assertCueTimelineMatches(episode,cueTimeline);
if (registrations.length) {
  lab.experiments.push(...registrations);
  await writeCtaLab(lab);
}
await writeJson(filePath, episode);
const paths = Object.fromEntries(
  Object.keys(episodes).map((platform) => [
    platform,
    platformPackagePaths(id, platform),
  ]),
);
const platformPackages = {};
const outputs = Object.fromEntries(Object.entries(paths).map(([platform, files]) => [platform, files.video]));
const draft = await retainDraft(folder,outputs);
try {
  await invalidateReviewArtifacts(id);
  if (semanticTimeline) await writeJson(path.join(folder, "visual-timeline.json"), semanticTimeline);
  if (promoTimeline) await writeJson(path.join(folder,"promo-timeline.json"),promoTimeline);
  if (motionTimeline) await writeJson(path.join(folder, "motion-timeline.json"), motionTimeline);
  await writeJson(path.join(folder, "cue-timeline.json"), cueTimeline);
  if (motionKitPlan) await writeJson(path.join(folder, "motion-kit-cue-plan.json"), motionKitPlan);
  await writeStatus(id, {
    stage: "rendering",
    sourceRevision,
    updatedAt: new Date().toISOString(),
  });

  if(!expert)await runSfxPreparation({
    execute: () => spawnSync(
      process.execPath,
      [path.join(PROJECT_ROOT, "scripts", "generate-sfx.mjs")],
      {cwd:PROJECT_ROOT,encoding:"utf8",stdio:["ignore","pipe","pipe"]},
    ),
    onFailure: async (error) => writeStatus(id,{
      stage:"render-failed",sourceRevision,
      updatedAt:new Date().toISOString(),error:error.message,
    }),
  });

  await renderSharedPlatformVideos({
    episodes,
    outputs,
    draft,
    workDir: path.join(folder, ".render-work"),
    semanticTimeline,
    cueTimeline,
    motionKitPlan,
    renderOptions:privatePreparationRenderOptions(),
  });
  mediaGuard();
  const cover = await renderVideoCover({ episode, video: paths.instagram.video, output: paths.instagram.cover });
  for (const [platform, variant] of Object.entries(episodes)) {
    const files = paths[platform];
    if (platform !== "instagram") await fs.copyFile(cover.cover, files.cover);
    await writeJson(files.episode, variant);
    await fs.writeFile(
      files.captions,
      captionsToSrt(
        variant.captions,
        visualSystem.captions,
        buildCaptionSections(variant.scenes, 30),
      ),
      "utf8",
    );
    await writeJson(path.join(path.dirname(files.video),"content-identity.json"),{...variant.contentIdentity,platform,videoSha256:await videoHash(files.video),publicationAuthorized:false});
    const hashtags = (variant.hashtags || []).join(" ");
    const LABELS_BY_LOCALE = {
      "tg-TJ": { topic: "Мавзӯъ", platform: "Платформа", status: "Ҳолат", ready: "баста барои баррасии дастӣ омода аст" },
      "uz-UZ": { topic: "Mavzu", platform: "Platforma", status: "Holat", ready: "paket qo‘lda tekshirishga tayyor" },
      "ru-RU": { topic: "Тема", platform: "Платформа", status: "Статус", ready: "пакет готов к ручной проверке" },
    };
    const labels = LABELS_BY_LOCALE[variant.languageCode] ?? LABELS_BY_LOCALE["ru-RU"];
    if(platform==="threads" && (Math.max(variant.scenes.reduce((n,s)=>n+s.durationFrames,0),Math.ceil((variant.audioDurationMs??0)*30/1000))>300*30 || (await fs.stat(files.video)).size>1_000_000_000))
      throw Error("Threads shared review exceeds video limits");
    const noCtaThreads = variant.threadsNoVideoCta === true;
    const postText = ctaFreeSeries
      ? `${seriesEndLine}\n\n${variant.caption || variant.title}\n\n${hashtags}\n\n${labels.topic}: ${variant.title}\n${labels.platform}: ${platform}\n${labels.status}: ${labels.ready} HSK AI`
      : noCtaThreads
        ? `${threadsNoCtaPostText(variant, lab)}\n\n${labels.topic}: ${variant.title}\n${labels.platform}: ${platform}\n${labels.status}: ${labels.ready} HSK AI`
        : platform==="threads"
          ? `${threadsSharedPostText(variant)}\n\n${labels.topic}: ${variant.title}\n${labels.platform}: ${platform}\n${labels.status}: ${labels.ready} HSK AI`
          : expert
            ? `${variant.caption || variant.title}\n\n${hashtags}\n\n${labels.topic}: ${variant.title}\n${labels.platform}: ${platform}\n${labels.status}: ${labels.ready} HSK AI`
            : `${variant.caption || variant.title}\n\n${hashtags}\n\n${variant.cta}\n\n${labels.topic}: ${variant.title}\n${labels.platform}: ${platform}\n${labels.status}: ${labels.ready} HSK AI`;
    await fs.writeFile(files.post, `${postText}\n`, "utf8");
    platformPackages[platform] = {
      ...files,
      contentIdentity:episode.contentIdentity,
      contentHash: episodeContentHash(variant),
      baseContentHash: episodeContentHash(episode),
      ...(expert||ctaFreeSeries||noCtaThreads
        ? {...noCtaExportIdentity(variant),postSha256:await videoHash(files.post),captionsSha256:await videoHash(files.captions),
           ...(noCtaThreads ? { threadsNoVideoCta: true, ctaMode: variant.ctaMode } : {})}
        : {ctaExperimentId:variant.ctaExperiment.id,ctaCopyHash:variant.ctaExperiment.copyHash,ctaRuleVersion:variant.ctaExperiment.ruleVersion}),
      ...(platform==="threads"?{postSha256:await videoHash(files.post)}:{}),
      videoSha256: await videoHash(files.video),
      coverSha256: cover.coverSha256,
    };
  }
} catch (error) {
  await writeStatus(id, {
    stage: "render-failed",
    sourceRevision,
    updatedAt: new Date().toISOString(),
    error: error.message,
  });
  throw error;
} finally {
  await discardDraft(draft);
}
// The legacy root profile video is only an internal review/base for YouTube
// when the shared rollout is enabled. Never leave it eligible for Instagram.
if(!expert&&sharedPrivateMessageProductionEnabled(lab,episode))delete platformPackages.instagram;
await writeStatus(id, {
  stage: "rendered-pending-owner-approval",
  ...(draft.key?{renderInputSha256:draft.key,videoReused:draft.reused===true,
    renderedAt:draft.reused?draft.renderedAt:new Date().toISOString()}:{}),
  sourceRevision,
  updatedAt: new Date().toISOString(),
  video: paths.instagram.video,
  captions: paths.instagram.captions,
  post: paths.instagram.post,
  cover: paths.instagram.cover,
  platformPackages,
  sharedLessonRenderedOnce: true,
  motionKitPlanSha256: motionKitPlan ? await videoHash(path.join(folder,"motion-kit-cue-plan.json")) : null,
  semanticReviewRendered: Boolean(semanticTimeline) && !motionTimeline,
  motionDesignRendered: Boolean(motionTimeline),
  motionBeatCount: motionTimeline?.scenes.reduce((sum,scene)=>sum+scene.beats.length,0) ?? 0,
  semanticPublicationGate: semanticTimeline ? "owner-preview-required" : null,
  voiceProfileId: voiceProfile.profileId,
  voice: voiceProfile.voiceName,
  hookExperimentId: episode.hookExperiment?.id ?? null,
  hookFormatId: episode.hookExperiment?.formatId ?? null,
  creativeFormatId: episode.creativeFormatId ?? null,
  hookPerformanceStatus: "unmeasured",
  ...(expert||ctaFreeSeries?noCtaExportIdentity(episode):{ctaExperimentId:episode.ctaExperiment.id,ctaRuleVersion:ctaValidation.ruleVersion,ctaPerformanceStatus:"unmeasured"}),
  ...(ctaFreeSeries?{postDescriptionFirstLine:seriesEndLine}:{}),
  contentHash: episodeContentHash(episode),
  learningFactSourceCount: episode.learningFactSources?.length ?? 0,
  languageReviewStatus: episode.learningFactSources?.length
    ? "sources-recorded; owner-review-required"
    : "source-audit-needed",
  burnedInCaptions: true,
  timingSource: episode.captionSource,
  durationValidation,
  durationSec: Number(
    (
      episode.scenes.reduce(
        (sum, scene) => sum + (scene.durationFrames ?? 0),
        0,
      ) / 30
    ).toFixed(2),
  ),
});
console.log(`Пакет готов для проверки: ${folder}`);
for (const [platform, exported] of Object.entries(platformPackages)) {
  console.log(`${platform}: ${exported.video}`);
}
console.log("Видео не опубликовано. Автоматической публикации нет.");
