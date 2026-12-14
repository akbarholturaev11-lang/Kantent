import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  createCtaExperiment,
  ctaExperimentMetadata,
  ctaContextSnapshot,
  ctaCopySnapshot,
  readCtaLab,
  writeCtaLab,
  validateCtaEpisode,
} from "./cta-lab.mjs";
import {
  getPlatformCtaStatus,
  preparePlatformCtaDraft, usesSeparateCtaVoice, threadsLessonPostText, threadsNoCtaPostText, threadsSharedPostText,
  sharedPrivateMessageProductionEnabled, SHARED_PRIVATE_MESSAGE_PLATFORMS, INSTAGRAM_DM_FORMAT,
} from "./platform-cta.mjs";
import {reviewVideoPlatforms} from "./video-credentials.mjs";
import {activeLanguage, languageFromCode} from "./language-context.mjs";
import {assertUnpostedComparison} from "./publication-ledger.mjs";
import { APPROVED_PUBLICATION_PLATFORMS, publicationScheduledFor } from "./publication-policy.mjs";
import { verifyVideoCover } from "./video-cover.mjs";
import { assertExpertNarration } from "./expert-source.mjs";
import {requireExpertPublicationGate,assertExpertApprovedPackage} from "./expert-publication.mjs";
import {ctaFreeEpisode, unifiedCommentCtaRule} from "./cta-endings.mjs";

// These destinations reuse the lesson's spoken CTA. TikTok has a separate
// spoken AI-install-help CTA for all new video types, rendered by its own voice workflow.
const SHARED_VOICE_PLATFORMS = Object.freeze([
  "instagram", "youtube", "facebook",
]);
import {
  episodeContentHash,
  assertInstagramReviewBase,
  narrationHash,
  readStatus,
  writeStatus,
  writeJson,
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
  if (variant?.threadsNoVideoCta === true) {
    const bodyDurationMs = Math.round((ranges.ctaStart / FPS) * 1000);
    const expectedCaptions = Array.isArray(base.captions)
      ? base.captions
          .filter((caption) => (caption.startMs ?? 0) < bodyDurationMs)
          .map((caption) => ((caption.endMs ?? 0) > bodyDurationMs ? { ...caption, endMs: bodyDurationMs } : caption))
      : base.captions;
    const expectedAudioDurationMs = base.audioDurationMs !== undefined ? bodyDurationMs : undefined;
    if (
      variant.endingPolicy !== "no-cta" ||
      variant.ctaMode !== "unified-comment-hsk" ||
      JSON.stringify(base.scenes.slice(0, -1)) !== JSON.stringify(variant.scenes) ||
      variant.audioTrimAfterFrames !== ranges.ctaStart ||
      variant.audioDurationMs !== expectedAudioDurationMs ||
      [
        "languageCode",
        "audioSrc",
        "voiceTextHash",
        "voiceProfileId",
        "backgroundMusicSrc",
        "captionSource",
      ].some((key) => base[key] !== variant[key]) ||
      JSON.stringify(expectedCaptions) !== JSON.stringify(variant.captions)
    ) {
      throw new Error(
        "Platform CTA changed shared narration, timing or lesson. Import matching speech before exporting; do not reuse stale audio.",
      );
    }
    return;
  }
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

/** Exact content version of a CTA-free serial part or no-CTA Threads export. */
export function ctaFreeExportIdentity(episode) {
  if (episode?.endingPolicy !== "no-cta" || episode.kind === "expert") throw Error("Only a CTA-free serial part or no-CTA Threads export has a no-CTA export identity");
  return {contentVersionId:episode.id+"-"+episodeContentHash(episode).slice(0,24),endingPolicy:"no-cta"};
}
/** Expert or CTA-free serial part: the identity every package and approval is bound to. */
export function noCtaExportIdentity(episode) {
  return episode?.kind==="expert"?expertExportIdentity(episode):ctaFreeExportIdentity(episode);
}

export function prepareExportEpisodes(base, lab) {
  if(base.editorial){
    if(base.kind==="expert")expertExportIdentity(base);
    else {
      const validation=validateCtaEpisode(base,lab);
      if(!validation.valid)throw Error(validation.errors.join("; "));
    }
    return {episodes:{[base.editorial.platform]:structuredClone(base)},registrations:[]};
  }
  const language=base.languageCode?languageFromCode(base.languageCode):activeLanguage();
  const reviewPlatforms=reviewVideoPlatforms(language);
  if(base.kind==="expert"){
    expertExportIdentity(base);
    return {episodes:Object.fromEntries(reviewPlatforms.map(platform=>[platform,structuredClone(base)])),registrations:[]};
  }
  if(base.endingPolicy==="no-cta"){
    // Owner rule 2026-12-07: a serial part ends on its question with no CTA, so
    // every authorized platform (TikTok and Threads included) gets this video.
    const validation=validateCtaEpisode(base,lab);
    if(!validation.valid)throw new Error("CTA rejasi yangilanishi kerak:\n"+validation.errors.join("\n"));
    ctaFreeExportIdentity(base);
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
  const contentType = base.contentIdentity?.type ?? (base.kind === "advertisement" ? "advertisement" : "lesson");
  const unified = unifiedCommentCtaRule(lab, { contentType, date: base.date });
  const sharedProduction=sharedPrivateMessageProductionEnabled(lab,base);
  // Keep the legacy internal base used by the YouTube shared-voice renderer,
  // but do not render a second, obsolete Facebook ending in the active lesson route.
  const sharedPlatforms = unified
    ? reviewPlatforms.filter((p) => unified.commentPlatforms?.includes(p) || unified.noVideoCtaPlatforms?.includes(p))
    : [...SHARED_VOICE_PLATFORMS.filter(p=>reviewPlatforms.includes(p)&&(!sharedProduction||p!=="facebook")),
       ...(reviewPlatforms.includes("threads") && base.ctaEnding!==undefined ? ["threads"]:[])];
  for (const platform of sharedPlatforms) {
    const platformStatus = getPlatformCtaStatus(lab, platform);
    if (!platformStatus.publishingAuthorized && platform!=="threads") continue;
    if (!unified && !(platform==="threads"?platformStatus.readyForDraft:platformStatus.readyForRendering))
      throw new Error(`${platform} CTA is not approved for rendering.`);
    const episode = preparePlatformCtaDraft(base, lab, platform);
    assertSharedLesson(base, episode);
    if (episode.endingPolicy === "no-cta") {
      episodes[platform] = episode;
      continue;
    }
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
          keyword: base.ctaExperiment.keyword ?? lab.offer.keyword,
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

export function platformPackagePaths(id, platform,{sharedMediaOwner=null}={}) {
  if (!APPROVED_PUBLICATION_PLATFORMS.includes(platform) ||
      (platform==="threads"&&!reviewVideoPlatforms(activeLanguage()).includes("threads")))
    throw new Error("Unsupported export platform for the selected language.");
  if(sharedMediaOwner!==null){
    if(sharedMediaOwner!=="instagram"||!SHARED_PRIVATE_MESSAGE_PLATFORMS.includes(platform))
      throw Error("Invalid shared private-message media owner");
    const media=path.join(reviewDir(id),"instagram");
    const folder=path.join(reviewDir(id),platform);
    return {platform,folder,episode:path.join(folder,platform==="instagram"?"production-episode.json":"episode.json"),
      video:path.join(media,"video.mp4"),captions:path.join(media,"captions.srt"),
      post:path.join(folder,"post.md"),cover:path.join(media,"cover.jpg")};
  }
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

/** Project only publication metadata from the one already rendered creative.
 * No voice, cue, visual, or MP4 is copied into another renderer. */
export function projectSharedPrivateMessageEpisode(candidate,platform){
  if(candidate?.ctaReviewOnly!==true||candidate.ctaPlatform!=="instagram"||
      !SHARED_PRIVATE_MESSAGE_PLATFORMS.includes(platform))
    throw Error("Shared production requires the original isolated creative");
  const episode=structuredClone(candidate);
  delete episode.ctaReviewOnly;
  episode.ctaSharedPrivateMessage=true;
  episode.ctaPlatform=platform;
  if(platform==="facebook")delete episode.ctaExperiment;
  return episode;
}

function sharedFacebookPost(text){
  const marker="\nПлатформа: instagram\n";
  if(text.split(marker).length!==2)throw Error("Missing exact shared preview platform footer");
  return text.replace(marker,"\nПлатформа: facebook\n");
}

async function sharedReviewEvidence(base,lab){
  if(!sharedPrivateMessageProductionEnabled(lab,base))throw Error("Shared private-message production is not activated");
  const root=reviewDir(base.id),folder=path.join(root,"instagram");
  const candidate=await readJson(path.join(folder,"episode.json"));
  const rendered=await readJson(path.join(folder,"status.json"));
  assertInstagramReviewBase(base,candidate);
  const valid=validateCtaEpisode(candidate,lab);
  if(!valid.valid||candidate.voiceTextHash!==narrationHash(candidate)||
     candidate.captionSource!=="gemini-word-timestamps"||!candidate.captions?.length||
     !candidate.audioSrc||!candidate.audioSha256||
     rendered.stage!=="rendered-pending-owner-approval"||rendered.ctaReviewOnly!==true||
     rendered.publicationAuthorized!==false||rendered.sharedMediaOwner!=="instagram"||
     rendered.contentHash!==episodeContentHash(candidate)||rendered.ctaReviewBaseHash!==episodeContentHash(base)||
     rendered.ctaExperimentId!==candidate.ctaExperiment.id)
    throw Error("Shared private-message preview is stale or unverified");
  const publicRoot=await fs.realpath(path.join(PROJECT_ROOT,"public"));
  const audio=await fs.realpath(path.resolve(publicRoot,candidate.audioSrc));
  if(!audio.startsWith(publicRoot+path.sep)||await videoHash(audio)!==candidate.audioSha256)
    throw Error("Shared private-message imported voice changed");
  const files=platformPackagePaths(base.id,"instagram",{sharedMediaOwner:"instagram"});
  const [videoSha256,postSha256,captionsSha256,coverSha256]=await Promise.all([
    videoHash(files.video),videoHash(files.post),videoHash(files.captions),verifyVideoCover(files.cover,rendered.coverSha256)]);
  if(videoSha256!==rendered.videoSha256||postSha256!==rendered.postSha256||
     captionsSha256!==rendered.captionsSha256||coverSha256!==rendered.coverSha256)
    throw Error("Shared private-message preview media or text changed");
  const accounts={};
  for(const platform of SHARED_PRIVATE_MESSAGE_PLATFORMS){
    const state=getPlatformCtaStatus(lab,platform,{reviewOnly:true});
    const old=rendered.sharedReviewTargets?.[platform];
    if(!old||old.accountId!==state.accountEvidence.accountId||
       old.automationId!==state.accountEvidence.automationId||
       old.videoSha256!==videoSha256||old.publicationAuthorized!==false)
      throw Error("Shared private-message preview destination changed: "+platform);
    accounts[platform]=state.accountEvidence;
  }
  return {candidate,accounts,videoSha256,postSha256,captionsSha256,coverSha256,
    instagramPost:await fs.readFile(files.post,"utf8")};
}

function sharedPackageRecord(base,episode,platform,evidence,postSha256){
  const paths=platformPackagePaths(base.id,platform,{sharedMediaOwner:"instagram"});
  return {...paths,sharedMediaOwner:"instagram",contentHash:episodeContentHash(episode),
    baseContentHash:episodeContentHash(base),ctaExperimentId:episode.ctaExperiment.id,
    ctaCopyHash:episode.ctaExperiment.copyHash,ctaRuleVersion:episode.ctaExperiment.ruleVersion,
    videoSha256:evidence.videoSha256,coverSha256:evidence.coverSha256,captionsSha256:evidence.captionsSha256,
    postSha256,accountId:evidence.accounts[platform].accountId,automationId:evidence.accounts[platform].automationId};
}

/** Root status remains the sole production registry. Preserve the isolated
 * candidate and share its exact media. Metadata/registrations are per target. */
export async function materializeSharedPrivateMessagePackages(base,{lab}={}){
  lab??=await readCtaLab();
  const root=reviewDir(base.id),guard=()=>assertUnpostedComparison({root:PROJECT_ROOT,reviewRoot:root,id:base.id,language:activeLanguage()});
  guard();
  const status=await readStatus(base.id);
  if(status.stage!=="rendered-pending-owner-approval"||status.contentHash!==episodeContentHash(base))
    throw Error("Shared private-message production requires the current root review");
  const evidence=await sharedReviewEvidence(base,lab);
  const ig=projectSharedPrivateMessageEpisode(evidence.candidate,"instagram");
  const fb=projectSharedPrivateMessageEpisode(evidence.candidate,"facebook");
  const prefix=base.id+"-facebook-shared-cta-v";
  for(const record of [...lab.experiments].reverse().filter(e=>e.episodeId===base.id&&e.id.startsWith(prefix))){
    fb.ctaExperiment=ctaExperimentMetadata(record);
    if(validateCtaEpisode(fb,lab).valid)break;
    delete fb.ctaExperiment;
  }
  if(!fb.ctaExperiment){
    let version=1;while(lab.experiments.some(e=>e.id===prefix+version))version++;
    const record=createCtaExperiment({lab,episode:fb,id:prefix+version,formatId:INSTAGRAM_DM_FORMAT,keyword:"HSK",
      hypothesis:"Same verified shared creative, separate Facebook publication and native observations; no performance claim.",
      comparisonGroupId:evidence.candidate.ctaExperiment.comparisonGroupId+"-facebook",
      acknowledgedCorrectionIds:[...evidence.candidate.ctaExperiment.acknowledgedCorrectionIds]});
    lab.experiments.push(record);lab=await writeCtaLab(lab);fb.ctaExperiment=ctaExperimentMetadata(record);
  }
  for(const episode of [ig,fb]){
    const validation=validateCtaEpisode(episode,lab);
    if(!validation.valid)throw Error(validation.errors.join("; "));
  }
  const facebookPost=sharedFacebookPost(evidence.instagramPost);
  const igFiles=platformPackagePaths(base.id,"instagram",{sharedMediaOwner:"instagram"});
  const fbFiles=platformPackagePaths(base.id,"facebook",{sharedMediaOwner:"instagram"});
  guard();
  await fs.mkdir(fbFiles.folder,{recursive:true});
  await writeJson(igFiles.episode,ig);
  await writeJson(fbFiles.episode,fb);
  await fs.writeFile(fbFiles.post,facebookPost,"utf8");
  const packages={instagram:sharedPackageRecord(base,ig,"instagram",evidence,evidence.postSha256),
    facebook:sharedPackageRecord(base,fb,"facebook",evidence,await videoHash(fbFiles.post))};
  const next={...status,sharedPrivateMessageProduction:true,platformPackages:{...status.platformPackages,...packages},
    video:igFiles.video,captions:igFiles.captions,post:igFiles.post,cover:igFiles.cover};
  guard();
  await writeStatus(base.id,next);
  return next;
}

async function requireSharedPrivateMessagePackage(base,status,platform,lab){
  const evidence=await sharedReviewEvidence(base,lab);
  const exports={};
  for(const target of SHARED_PRIVATE_MESSAGE_PLATFORMS){
    const stored=status.platformPackages?.[target],paths=platformPackagePaths(base.id,target,{sharedMediaOwner:"instagram"});
    if(!stored||stored.sharedMediaOwner!=="instagram"||status.sharedPrivateMessageProduction!==true||
       status.contentHash!==episodeContentHash(base))throw Error("Missing activated shared private-message export");
    const episode=await readJson(paths.episode);
    const expected=projectSharedPrivateMessageEpisode(evidence.candidate,target);
    if(target==="facebook")expected.ctaExperiment=episode.ctaExperiment;
    if(episodeContentHash(expected)!==episodeContentHash(episode)||!validateCtaEpisode(episode,lab).valid)
      throw Error("Shared private-message production metadata changed");
    const post=await fs.readFile(paths.post,"utf8");
    if(post!==(target==="instagram"?evidence.instagramPost:sharedFacebookPost(evidence.instagramPost)))
      throw Error("Shared private-message exact destination post changed");
    const current=sharedPackageRecord(base,episode,target,evidence,await videoHash(paths.post));
    if(Object.keys(current).some(key=>current[key]!==stored[key]))
      throw Error("Shared private-message export no longer matches exact review");
    exports[target]=current;
  }
  if(exports.instagram.ctaExperimentId===exports.facebook.ctaExperimentId)
    throw Error("Shared creative requires separate platform approval registrations");
  return exports[platform];
}

/** Bind a destination to its actual rendered ending, never to the other video. */
export async function requirePlatformPackage(
  base,
  status,
  platform,
  { lab, requireCover = false } = {},
) {
  if(base.editorial){
    const checked=await (await import("./editorial.mjs")).assertCurrentEditorial(base);
    const stored=status.platformPackages?.[platform];
    const files=platformPackagePaths(base.id,platform);
    const contentHash=episodeContentHash(base);
    if(platform!==base.editorial.platform||!stored||status.contentHash!==contentHash||
       stored.contentHash!==contentHash||stored.baseContentHash!==contentHash||stored.sharedMediaOwner||
       JSON.stringify(stored.editorial)!==JSON.stringify(base.editorial)||
       episodeContentHash(await readJson(files.episode))!==contentHash||
       Object.keys(files).some(key=>stored[key]!==files[key]))
      throw Error("Native package does not match the reviewed platform and episode");
    for(const field of ["video","cover","captions","post"]){
      if(await videoHash(files[field])!==stored[field+"Sha256"])throw Error("Changed native "+field);
    }
    const post=await fs.readFile(files.post,"utf8");
    if(!post.startsWith(checked.post+"\n\n") ||
       (base.ctaExperiment && (stored.ctaExperimentId!==base.ctaExperiment.id ||
        stored.ctaRuleVersion!==base.ctaExperiment.ruleVersion || stored.ctaCopyHash!==base.ctaExperiment.copyHash)))
      throw Error("Stale native post or CTA");
    const {mediaDigest}=await import("./editorial-media.mjs");
    if(mediaDigest(stored)!==stored.nativeMediaSha256)throw Error("Stale native media digest");
    return {...stored,approvedPostText:checked.post};
  }
  if(ctaFreeEpisode(base)){
    const label=base.kind==="expert"?"Expert":"CTA-free serial part";
    if(base.kind!=="expert"){
      const validation=validateCtaEpisode(base,lab??await readCtaLab());
      if(!validation.valid)throw new Error("CTA rejasi yangilanishi kerak:\n"+validation.errors.join("\n"));
    }
    const stored=status.platformPackages?.[platform],paths=platformPackagePaths(base.id,platform);
    const variant=platform==="instagram"?base:await readJson(paths.episode);
    const identity=noCtaExportIdentity(base),hash=episodeContentHash(base);
    noCtaExportIdentity(variant);
    if(!stored||stored.contentHash!==hash||stored.baseContentHash!==hash||episodeContentHash(variant)!==hash||stored.contentVersionId!==identity.contentVersionId||stored.endingPolicy!=="no-cta"||stored.ctaExperimentId!==undefined)throw Error(label+" export does not match exact CTA-free content version");
    const videoSha256=await videoHash(paths.video),postSha256=await videoHash(paths.post),captionsSha256=await videoHash(paths.captions);
    const coverSha256=await verifyVideoCover(paths.cover,stored.coverSha256);
    if(videoSha256!==stored.videoSha256||postSha256!==stored.postSha256||captionsSha256!==stored.captionsSha256||videoSha256!==status.platformPackages?.instagram?.videoSha256)throw Error(label+" media or text changed; exact review required");
    return {...paths,...identity,contentHash:hash,baseContentHash:hash,videoSha256,postSha256,captionsSha256,coverSha256};
  }
  lab ??= await readCtaLab();
  const stored = status.platformPackages?.[platform];
  if(SHARED_PRIVATE_MESSAGE_PLATFORMS.includes(platform)&&
     (stored?.sharedMediaOwner||sharedPrivateMessageProductionEnabled(lab,base)))
    return requireSharedPrivateMessagePackage(base,status,platform,lab);
  // Historical single-Instagram packages remain readable; they cannot
  // authorize YouTube using an Instagram file.
  if (!stored && platform !== "instagram")
    throw new Error(
      `${platform} export is missing. Render the required platform package first.`,
    );
  const paths = platformPackagePaths(base.id, platform);
  const episode =
    platform === "instagram" ? base : await readJson(paths.episode);
  const noCtaThreads = platform === "threads" && (episode?.threadsNoVideoCta === true || stored?.threadsNoVideoCta === true);
  if (stored) {
    const expected = preparePlatformCtaDraft(base, lab, platform);
    if (!noCtaThreads) expected.ctaExperiment = episode.ctaExperiment;
    // TikTok imports a separately voiced ending before unifiedCommentCta. The platform draft has
    // pending audio by design; compare authored content separately there.
    const separateVoice=usesSeparateCtaVoice(base,platform,lab);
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
      (noCtaThreads ? stored.ctaExperimentId !== undefined || stored.endingPolicy !== "no-cta" : stored.ctaExperimentId !== episode.ctaExperiment?.id) ||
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
  const captionsSha256 = noCtaThreads ? await videoHash(paths.captions) : undefined;
  if (noCtaThreads && stored?.captionsSha256 && stored.captionsSha256 !== captionsSha256)
    throw new Error(
      `${platform} captions changed. Render and review again.`,
    );
  const coverSha256 = requireCover || stored?.coverSha256
    ? await verifyVideoCover(paths.cover, stored?.coverSha256)
    : undefined;
  let postSha256;
  if(platform==="threads"){
    postSha256=await videoHash(paths.post);
    if(stored?.postSha256!==postSha256)throw Error("Threads exact post text changed; review again");
    const text=(await fs.readFile(paths.post,"utf8")).split(/\n\n(?:Тема|Мавзӯъ|Mavzu):/u)[0].trim();
    const expected = noCtaThreads
      ? threadsNoCtaPostText(episode, lab)
      : (usesSeparateCtaVoice(base,platform,lab)?threadsLessonPostText(episode,lab):threadsSharedPostText(episode));
    if(text!==expected)throw Error("Threads post text does not match the approved CTA/format");
  }
  if (noCtaThreads) {
    const identity = noCtaExportIdentity(episode);
    return {
      ...paths,
      ...(coverSha256 ? { coverSha256 } : {}),
      ...identity,
      threadsNoVideoCta: true,
      ctaMode: episode.ctaMode,
      contentHash: episodeContentHash(episode),
      baseContentHash: episodeContentHash(base),
      ctaRuleVersion: validation.ruleVersion,
      videoSha256: hash,
      captionsSha256,
      postSha256,
    };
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

/** The common video does not mean common account/post approval. Bind every
 * exact destination field, including the independent registration and cues. */
export function assertSharedPrivateMessageApprovedExport(approved,current,target){
  const keys=["platform","sharedMediaOwner","baseContentHash","contentHash","ctaExperimentId","ctaCopyHash","ctaRuleVersion",
    "videoSha256","coverSha256","captionsSha256","postSha256","accountId","automationId"];
  if(current?.sharedMediaOwner!=="instagram"||!["instagram","facebook"].includes(current.platform)||
     !approved||!target||target.platform!==current.platform||target.accountId!==current.accountId||
     keys.some(key=>current[key]===undefined||current[key]===null||approved[key]!==current[key]))
    throw Error("Shared private-message destination lacks its exact owner-approved export");
  return true;
}
export function assertSharedPrivateMessageDispatchApproval({episodeId,storedApproval,current,approval}){
  const intent=storedApproval?.publicationIntent;
  const target=intent?.platforms?.find(t=>t.platform===current.platform);
  if(storedApproval?.state!=="approved-for-zernio-publishing"||
     storedApproval.episodeId!==episodeId||storedApproval.contentHash!==current.contentHash||
     storedApproval.ctaExperimentId!==current.ctaExperimentId||!target||
     target.accountId!==approval.target.accountId||target.caption!==approval.content||
     intent.mode!==approval.mode||current.videoSha256!==approval.videoSha256||
     current.postSha256!==approval.postSha256||current.coverSha256!==approval.coverSha256||
     (approval.mode==="scheduled"&&Date.parse(publicationScheduledFor(intent,current.platform))!==Date.parse(approval.scheduledFor))||
     (current.platform==="instagram"&&(target.instagramSettings?.shareToFeed!==approval.settings?.shareToFeed||
       target.instagramSettings?.isAiGenerated!==approval.settings?.isAiGenerated)))
    throw Error("Shared private-message dispatch requires its own exact owner approval, including platform settings");
  return assertSharedPrivateMessageApprovedExport(storedApproval.platformPackages?.[current.platform],current,target);
}
export async function requireApprovedPlatformPackages(
  base,
  status,
  approval,
  { lab } = {},
) {
  if(base.editorial){
    const pkg=await requirePlatformPackage(base,status,base.editorial.platform);
    const {assertNativeApproval}=await import("./editorial-media.mjs");
    assertNativeApproval(approval,pkg);
  }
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
  if(base.endingPolicy==="no-cta"){
    const identity=ctaFreeExportIdentity(base);
    if(approval.state!=="approved-for-zernio-publishing"||approval.episodeId!==base.id||approval.contentHash!==episodeContentHash(base)||
       approval.contentVersionId!==identity.contentVersionId||approval.endingPolicy!=="no-cta"||approval.ctaExperimentId!==undefined)
      throw Error("CTA-free serial approval identity is stale");
    const keys=["contentVersionId","endingPolicy","contentHash","videoSha256","coverSha256","postSha256","captionsSha256"];
    for(const target of approval.publicationIntent.platforms){
      const current=await requirePlatformPackage(base,status,target.platform,{lab});
      const approved=approval.platformPackages?.[target.platform];
      if(!approved||keys.some(key=>!current[key]||approved[key]!==current[key]))
        throw Error(`${target.platform} CTA-free serial package is not the exact owner-approved export`);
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
    if(current.sharedMediaOwner)assertSharedPrivateMessageApprovedExport(approved,current,target);
    if (
      (!approved && target.platform !== "instagram") ||
      (approved &&
        (approved.contentHash !== current.contentHash ||
          approved.videoSha256 !== current.videoSha256 ||
          approved.coverSha256 !== current.coverSha256 ||
          (target.platform==="threads"&&approved.postSha256!==current.postSha256)))
    )
      throw new Error(
        `${target.platform} video or cover is not the exact owner-approved export.`,
      );
  }
}
