import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  createCtaExperiment,
  ctaExperimentMetadata,
  ctaContextSnapshot,
  ctaCopySnapshot,
  readCtaLab,
  validateCtaEpisode,
} from "./cta-lab.mjs";
import {
  getPlatformCtaStatus,
  preparePlatformCtaDraft, usesSeparateCtaVoice, threadsLessonPostText, threadsSharedPostText,
} from "./platform-cta.mjs";
import {enabledVideoPlatforms} from "./video-credentials.mjs";
import {activeLanguage} from "./language-context.mjs";
import { APPROVED_PUBLICATION_PLATFORMS } from "./publication-policy.mjs";
import { verifyVideoCover } from "./video-cover.mjs";
import { assertExpertNarration } from "./expert-source.mjs";
import {requireExpertPublicationGate,assertExpertApprovedPackage} from "./expert-publication.mjs";

// These destinations reuse the lesson's spoken CTA. TikTok has a separate
// spoken AI-install-help CTA for all new video types, rendered by its own voice workflow.
const SHARED_VOICE_PLATFORMS = Object.freeze([
  "instagram", "youtube", "facebook",
]);
import {
  episodeContentHash,
  narrationHash,
  readJson,
  reviewDir,
  FPS,
  PROJECT_ROOT,
} from "./lib.mjs";

export function sharedRenderRanges(episode) {
  const last = episode.scenes.at(-1);
  if (
    last?.kind !== "cta" ||
    episode.scenes.filter((s) => s.kind === "cta").length !== 1
  )
    throw new Error("Shared export requires exactly one final CTA scene.");
  const frames = episode.scenes.map((s) =>
    Math.max(1, s.durationFrames ?? Math.ceil((s.durationSec ?? 4) * FPS)),
  );
  const ctaStart = frames.slice(0, -1).reduce((a, b) => a + b, 0);
  const totalFrames = Math.max(
    frames.reduce((a, b) => a + b, 0),
    Math.ceil(((episode.audioDurationMs ?? 0) * FPS) / 1000),
  );
  if (ctaStart < 1)
    throw new Error("Shared export requires a lesson before the CTA.");
  return {
    ctaStart,
    totalFrames,
    body: [0, ctaStart - 1],
    ending: [ctaStart, totalFrames - 1],
  };
}

export function assertSharedLesson(base, variant) {
  const ranges = sharedRenderRanges(base);
  const next = sharedRenderRanges(variant);
  if (
    JSON.stringify(ranges) !== JSON.stringify(next) ||
    JSON.stringify(base.scenes.slice(0, -1)) !==
      JSON.stringify(variant.scenes.slice(0, -1)) ||
    narrationHash(base) !== narrationHash(variant) ||
    [
      "languageCode",
      "audioSrc",
      "voiceTextHash",
      "voiceProfileId",
      "audioDurationMs",
      "audioTrimAfterFrames",
      "backgroundMusicSrc",
      "captionSource",
    ].some((key) => base[key] !== variant[key]) ||
    JSON.stringify(base.captions) !== JSON.stringify(variant.captions)
  )
    throw new Error(
      "Platform CTA changed shared narration, timing or lesson. Import matching speech before exporting; do not reuse stale audio.",
    );
}

/** Only an already reviewed/registered base may produce approved visual variants. */
export function expertExportIdentity(episode) {
  assertExpertNarration(episode);
  return {contentVersionId:episode.id+"-"+episodeContentHash(episode).slice(0,24),endingPolicy:"no-cta"};
}

export function prepareExportEpisodes(base, lab) {
  const language=base.languageCode==="tg-TJ"?"tg":base.languageCode==="ru-RU"?"ru":activeLanguage();
  const reviewPlatforms=enabledVideoPlatforms(language);
  if(base.kind==="expert"){
    expertExportIdentity(base);
    return {episodes:Object.fromEntries(reviewPlatforms.map(platform=>[platform,structuredClone(base)])),registrations:[]};
  }
  if (base.ctaPlatform && base.ctaPlatform !== "instagram")
    throw new Error(
      "Automatic shared exports require the Instagram working lesson as the base.",
    );
  const validation = validateCtaEpisode(base, lab);
  if (!validation.valid)
    throw new Error(
      "CTA rejasi yangilanishi kerak:\n" + validation.errors.join("\n"),
    );
  sharedRenderRanges(base);
  const registrations = [];
  const episodes = {};
  const sharedPlatforms=[...SHARED_VOICE_PLATFORMS,
    ...(reviewPlatforms.includes("threads") && base.ctaEnding!==undefined ? ["threads"]:[])];
  for (const platform of sharedPlatforms) {
    const platformStatus = getPlatformCtaStatus(lab, platform);
    if (!platformStatus.publishingAuthorized && platform!=="threads") continue;
    if (!(platform==="threads"?platformStatus.readyForDraft:platformStatus.readyForRendering))
      throw new Error(`${platform} CTA is not approved for rendering.`);
    const episode = preparePlatformCtaDraft(base, lab, platform);
    assertSharedLesson(base, episode);
    if (platform !== "instagram") {
      const ledger = {
        ...lab,
        experiments: [...lab.experiments, ...registrations],
      };
      for (const previous of [...ledger.experiments]
        .reverse()
        .filter((entry) => entry.episodeId === base.id)) {
        episode.ctaExperiment = ctaExperimentMetadata(previous);
        if (validateCtaEpisode(episode, ledger).valid) break;
        delete episode.ctaExperiment;
      }
      if (!episode.ctaExperiment) {
        let version = 1;
        while (
          ledger.experiments.some(
            (entry) => entry.id === `${base.id}-${platform}-cta-v${version}`,
          )
        )
          version++;
        const registration = createCtaExperiment({
          lab: ledger,
          episode,
          id: `${base.id}-${platform}-cta-v${version}`,
          formatId: base.ctaExperiment.formatId,
          comparisonGroupId: `${base.ctaExperiment.comparisonGroupId}-${platform}`,
          hypothesis:
            "Bind the owner-approved platform CTA visuals to the reviewed shared lesson and existing speech. This baseline registration makes no performance claim.",
          // Inherit the explicitly reviewed base acknowledgements. Never infer
          // acknowledgement of a new rule or manufacture analytics evidence.
          acknowledgedCorrectionIds: [
            ...base.ctaExperiment.acknowledgedCorrectionIds,
          ],
        });
        registrations.push(registration);
        episode.ctaExperiment = ctaExperimentMetadata(registration);
      }
    }
    episodes[platform] = episode;
  }
  return { episodes, registrations };
}

export function platformPackagePaths(id, platform) {
  if (!APPROVED_PUBLICATION_PLATFORMS.includes(platform) &&
      !(platform==="threads"&&activeLanguage()==="ru"))
    throw new Error("Unsupported export platform for the selected language.");
  const folder =
    platform === "instagram"
      ? reviewDir(id)
      : path.join(reviewDir(id), platform);
  return {
    platform,
    folder,
    episode: path.join(folder, "episode.json"),
    video: path.join(folder, "video.mp4"),
    captions: path.join(folder, "captions.srt"),
    post: path.join(folder, "post.md"),
    cover: path.join(folder, "cover.jpg"),
  };
}

export async function videoHash(file) {
  return createHash("sha256")
    .update(await fs.readFile(file))
    .digest("hex");
}

/** Bind a destination to its actual rendered ending, never to the other video. */
export async function requirePlatformPackage(
  base,
  status,
  platform,
  { lab, requireCover = false } = {},
) {
  if(base.kind==="expert"){
    const stored=status.platformPackages?.[platform],paths=platformPackagePaths(base.id,platform);
    const variant=platform==="instagram"?base:await readJson(paths.episode);
    const identity=expertExportIdentity(base),hash=episodeContentHash(base);
    expertExportIdentity(variant);
    if(!stored||stored.contentHash!==hash||stored.baseContentHash!==hash||episodeContentHash(variant)!==hash||stored.contentVersionId!==identity.contentVersionId||stored.endingPolicy!=="no-cta"||stored.ctaExperimentId!==undefined)throw Error("Expert export does not match exact CTA-free content version");
    const videoSha256=await videoHash(paths.video),postSha256=await videoHash(paths.post),captionsSha256=await videoHash(paths.captions);
    const coverSha256=await verifyVideoCover(paths.cover,stored.coverSha256);
    if(videoSha256!==stored.videoSha256||postSha256!==stored.postSha256||captionsSha256!==stored.captionsSha256||videoSha256!==status.platformPackages?.instagram?.videoSha256)throw Error("Expert media or text changed; exact review required");
    return {...paths,...identity,contentHash:hash,baseContentHash:hash,videoSha256,postSha256,captionsSha256,coverSha256};
  }
  lab ??= await readCtaLab();
  const stored = status.platformPackages?.[platform];
  // Historical single-Instagram packages remain readable; they cannot
  // authorize YouTube using an Instagram file.
  if (!stored && platform !== "instagram")
    throw new Error(
      `${platform} export is missing. Render the required platform package first.`,
    );
  const paths = platformPackagePaths(base.id, platform);
  const episode =
    platform === "instagram" ? base : await readJson(paths.episode);
  if (stored) {
    const expected = preparePlatformCtaDraft(base, lab, platform);
    expected.ctaExperiment = episode.ctaExperiment;
    // TikTok imports a separately voiced ending. The platform draft has
    // pending audio by design; compare authored content separately there.
    const separateVoice=usesSeparateCtaVoice(base,platform);
    const matchesDraft = separateVoice
      ? JSON.stringify(ctaCopySnapshot(expected)) === JSON.stringify(ctaCopySnapshot(episode)) &&
        JSON.stringify(ctaContextSnapshot(expected)) === JSON.stringify(ctaContextSnapshot(episode)) &&
        episode.voiceTextHash === narrationHash(episode) &&
        episode.captionSource === "gemini-word-timestamps" &&
        Boolean(episode.audioSrc && episode.captions?.length) &&
        JSON.stringify(base.scenes.slice(0, -1)) === JSON.stringify(episode.scenes.slice(0, -1))
      : episodeContentHash(expected) === episodeContentHash(episode);
    if (
      stored.baseContentHash !== episodeContentHash(base) ||
      stored.contentHash !== episodeContentHash(episode) ||
      stored.ctaExperimentId !== episode.ctaExperiment?.id ||
      !matchesDraft
    )
      throw new Error(
        `${platform} export no longer matches the current lesson/CTA. Render again.`,
      );
    if (!separateVoice) assertSharedLesson(base, episode);
  }
  const validation = validateCtaEpisode(episode, lab);
  if (!validation.valid)
    throw new Error(
      "CTA rejasi yangilanishi kerak:\n" + validation.errors.join("\n"),
    );
  for (const file of [paths.video, paths.captions, paths.post])
    await fs.access(file);
  const hash = await videoHash(paths.video);
  if (stored?.videoSha256 && stored.videoSha256 !== hash)
    throw new Error(
      `${platform} rendered video changed. Render and review again.`,
    );
  const coverSha256 = requireCover || stored?.coverSha256
    ? await verifyVideoCover(paths.cover, stored?.coverSha256)
    : undefined;
  let postSha256;
  if(platform==="threads"){
    postSha256=await videoHash(paths.post);
    if(stored?.postSha256!==postSha256)throw Error("Threads exact post text changed; review again");
    const text=(await fs.readFile(paths.post,"utf8")).split(/\n\nТема:/u)[0].trim();
    const expected=usesSeparateCtaVoice(base,platform)?threadsLessonPostText(episode,lab):threadsSharedPostText(episode);
    if(text!==expected)throw Error("Threads post text does not match the approved CTA/format");
  }
  return {
    ...paths,
    ...(coverSha256 ? { coverSha256 } : {}),
    contentHash: episodeContentHash(episode),
    baseContentHash: episodeContentHash(base),
    ctaExperimentId: episode.ctaExperiment.id,
    ctaCopyHash: episode.ctaExperiment.copyHash,
    ctaRuleVersion: validation.ruleVersion,
    videoSha256: hash,
    ...(postSha256?{postSha256}:{}),
  };
}

export async function requireApprovedPlatformPackages(
  base,
  status,
  approval,
  { lab } = {},
) {
  if(base.kind==="expert"){
    const policy=(await readJson(path.join(PROJECT_ROOT,"content/creative-formats.json"))).expertPolicy;
    requireExpertPublicationGate(policy);
    if(approval.state!=="approved-for-zernio-publishing"||approval.episodeId!==base.id||approval.contentHash!==episodeContentHash(base)||approval.contentVersionId!==expertExportIdentity(base).contentVersionId||approval.endingPolicy!=="no-cta")throw Error("Expert approval identity is stale");
    for(const target of approval.publicationIntent.platforms){
      const current=await requirePlatformPackage(base,status,target.platform);
      assertExpertApprovedPackage(approval.platformPackages?.[target.platform],current);
    }
    return;
  }
  // The owner explicitly authorized this feature-flag rollout.
  // The flag only lifts semantic-specific blocking. Valid platform exports,
  // hashes, the exact-preview consent and publication guards still apply.
  if (base.semanticVisual) {
    const flag = await readJson(path.join(PROJECT_ROOT, "content", "semantic-visual-system.json"));
    if (flag.productionEnabled !== true)
      throw new Error("Semantic video is review-only; production publishing remains disabled.");
  }
  for (const target of approval.publicationIntent.platforms) {
    const current = await requirePlatformPackage(
      base,
      status,
      target.platform,
      { lab },
    );
    const approved = approval.platformPackages?.[target.platform];
    if (
      (!approved && target.platform !== "instagram") ||
      (approved &&
        (approved.contentHash !== current.contentHash ||
          approved.videoSha256 !== current.videoSha256 ||
          approved.coverSha256 !== current.coverSha256))
    )
      throw new Error(
        `${target.platform} video or cover is not the exact owner-approved export.`,
      );
  }
}
