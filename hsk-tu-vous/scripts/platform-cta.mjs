import { ctaEndingByKind, unifiedCommentCtaRule, validateCtaEndings } from "./cta-endings.mjs";
import { configuredLanguageCodes, languageFromCode } from "./language-context.mjs";
import { zernioTargetAccount } from "./video-credentials.mjs";

export const CTA_PLATFORMS = Object.freeze([
  "instagram", "youtube", "tiktok", "facebook",
]);

const isText = (value) => typeof value === "string" && value.trim().length > 0;

function labLanguage(lab) {
  return languageFromCode(lab?.languageCode ?? "ru-RU");
}

// Only the independently verified Instagram lesson route can use a separate
// HSK-comment offer. The shared profile offer and every other platform stay intact.
// Retain the existing format ID for compatibility with the registration machinery.
export const INSTAGRAM_DM_FORMAT="instagram-hsk-keyword-dm";
export const SHARED_PRIVATE_MESSAGE_PLATFORMS=Object.freeze(["instagram","facebook"]);
export function sharedPrivateMessageOfferId(lab){
 return "hsk-ai-"+labLanguage(lab)+"-shared-private-message-v1";
}
export function sharedPrivateMessageEvidence(lab,platform){
 const shared=lab?.platformVariants?.instagram?.reviewVariant;
 const e=shared?.destinations?.[platform];
 if(!SHARED_PRIVATE_MESSAGE_PLATFORMS.includes(platform)||!e||
    e.configuredVerified!==true||e.active!==true||e.keyword!=="HSK"||e.trigger!=="comment"||
    !["exact","word"].includes(e.matchMode)||!(/^[a-f0-9]{24}$/).test(e.accountId??"")||
    !(/^[a-f0-9]{24}$/).test(e.automationId??"")||
    e.downloadUrl!=="https://hskai.app/download?utm_source="+platform+"&utm_medium=social&utm_campaign=bio")return null;
 try{
   const target=zernioTargetAccount(labLanguage(lab),platform,{});
   if(e.accountId!==target.accountId||String(e.username).replace(/^@/,"").toLowerCase()!==target.expectedUsername.replace(/^@/,"").toLowerCase())return null;
 }catch{return null;}
 return e;
}
/** Accept owner-attested delivery for the exact configured route without
 * pretending the provider independently observed a send. */
function sharedDeliveryEvidence(e){
  if(!e)return null;
  if(e.deliveryVerified===true)return "provider-observed";
  const a=e.ownerDeliveryConfirmation;
  if(a?.source==="owner-confirmation"&&/^\d{4}-\d{2}-\d{2}$/.test(a.confirmedAt??"")&&
     ["accountId","automationId","keyword","matchMode","downloadUrl"].every(key=>a[key]===e[key]))
    return "owner-confirmation";
  return null;
}
/** Explicit owner rollout after actual preview QA and accepted delivery
 * evidence on both independent destinations. */
export function sharedPrivateMessageProductionEnabled(lab,episode){
  const contentType = episode?.contentIdentity?.type ?? (episode?.kind === "advertisement" ? "advertisement" : "lesson");
  if(episode?.ctaMode==="unified-comment-hsk"||unifiedCommentCtaRule(lab,{contentType,date:episode?.date}))return false;
  if(lab?.platformVariants?.instagram?.reviewVariant?.productionEnabled!==true||
     episode?.kind==="expert"||episode?.contentIdentity?.type!=="lesson"||episode.ctaEnding!==undefined)return false;
  // The canonical original RU lab predates an explicit languageCode field.
  // Its legacy default is RU, never a fallback for a Tajik source.
  if((lab.languageCode??"ru-RU")!==episode.languageCode)throw Error("Shared private-message production locale mismatch");
  for(const platform of SHARED_PRIVATE_MESSAGE_PLATFORMS){
    const state=getPlatformCtaStatus(lab,platform,{reviewOnly:true});
    if(!state.readyForDraft||state.deliveryAccepted!==true)
      throw Error("Shared private-message production requires verified configuration and actual delivery evidence on "+platform);
  }
  return true;
}
export function instagramDmOffer(lab,episode){
  if(episode?.ctaMode==="unified-comment-hsk")return null;
  const production=episode?.ctaSharedPrivateMessage===true;
  const shared=production||episode?.ctaReviewOnly===true;
  const variant=shared?lab?.platformVariants?.instagram?.reviewVariant:lab?.platformVariants?.instagram;
  if((production?(!SHARED_PRIVATE_MESSAGE_PLATFORMS.includes(episode.ctaPlatform)||episode.ctaReviewOnly===true||!sharedPrivateMessageProductionEnabled(lab,episode)):episode?.ctaPlatform!=="instagram")||episode.ctaEnding!==undefined||
     episode.kind==="expert"||episode.contentIdentity?.type!=="lesson"||
     variant?.deliveryMode!=="keyword-dm"||variant.copySource!=="platform"||
     variant.status!=="approved"||variant.automationVerified!==true||
     (shared&&(variant.destinationVerified!==true||variant.publishingAuthorized!==false))||
     variant.keyword!=="HSK"||variant.offerId!==(shared?sharedPrivateMessageOfferId(lab):`hsk-ai-${labLanguage(lab)}-instagram-hsk-dm-v1`)||
     (shared&&(!sharedPrivateMessageEvidence(lab,"instagram")||!sharedPrivateMessageEvidence(lab,"facebook"))))
    return null;
  return variant;
}

export function validatePlatformCtaConfig(lab) {
  const errors = [];
  const variants = lab?.platformVariants;
  if (!variants || typeof variants !== "object" || Array.isArray(variants)) {
    return ["platformVariants is required in content/cta-lab.json"];
  }
  // Threads is currently authorized for RU only.
  if (labLanguage(lab) !== "ru" && Object.hasOwn(variants,"threads"))
    errors.push("Threads CTA is authorized for RU only");
  for (const platform of [...CTA_PLATFORMS,...(Object.hasOwn(variants,"threads")?["threads"]:[])]) {
    const item = variants[platform];
    if (!item || typeof item !== "object") {
      errors.push(`Missing CTA variant: ${platform}`);
      continue;
    }
    if (!["approved", "pending-owner-configuration"].includes(item.status))
      errors.push(`Invalid CTA variant status: ${platform}`);
    if (item.status === "approved") {
      const template = item.sceneTemplate;
      if (!template || template.kind !== "cta" || template.id !== "cta" ||
          !Array.isArray(template.visualBeats) || !template.visualBeats.length ||
          !isText(template.headline) || !isText(template.editPlan) ||
          "narration" in template || "cta" in template || "ctaExperiment" in template) {
        errors.push(`${platform} needs a cue-linked CTA sceneTemplate without duplicated narration or registrations`);
      }
    }
    if (platform==="facebook" && item.copySource !== "offer")
      errors.push("facebook must reference the language's canonical offer; do not duplicate its wording");
    if(platform==="instagram" && item.copySource!=="offer"){
      const expected=`hsk-ai-${labLanguage(lab)}-instagram-hsk-dm-v1`;
      if(item.copySource!=="platform"||item.deliveryMode!=="keyword-dm"||item.keyword!=="HSK"||![expected,sharedPrivateMessageOfferId(lab)].includes(item.offerId))
        errors.push("Instagram separate CTA requires an exact locale-specific HSK keyword offer");
    }
    if (platform === "threads") {
      if (item.copySource !== "platform" || item.deliveryMode !== "post-text-link" ||
          typeof item.postUrl !== "string" ||
          item.postUrl !== "https://hskai.app/download")
        errors.push("Threads requires its own approved post-text-link CTA and exact download URL");
      if (item.sceneTemplate?.visualBeats?.some(beat=>beat.screenImage || ["comment","direct-message"].includes(beat.actionIcon)))
        errors.push("Threads CTA must not fabricate UI or request a comment/DM");
    }
    if (platform === "tiktok" && item.copySource !== "platform")
      errors.push(`${platform} needs its own platform CTA wording in the same lab`);
    if (platform === "youtube" && !["offer", "platform"].includes(item.copySource))
      errors.push("YouTube must reference the canonical offer or its own platform CTA wording");
    if (item.status === "approved" && item.copySource === "platform") {
      const template = item.sceneTemplate ?? item;
      if (!isText(item.canonicalRussian)) errors.push(`${platform}: approved copy missing`);
      if (!Array.isArray(template.visualBeats) || !template.visualBeats.length)
        errors.push(`${platform}: approved visual beats missing`);
      if (!isText(template.headline) || !isText(template.screenCaption) || !isText(template.editPlan))
        errors.push(`${platform}: approved scene fields missing`);
      // The renderer only searches forward for each beat's cue: a beat whose
      // word is spoken earlier than the previous beat's never syncs and the
      // later beats collapse into the last second (real TG TikTok 2026-11-30).
      let cueAt = -1;
      for (const beat of Array.isArray(template.visualBeats) ? template.visualBeats : []) {
        if (!isText(beat.syncCueText) || !isText(item.canonicalRussian)) continue;
        const copy = item.canonicalRussian.toLocaleLowerCase("und"), cue = beat.syncCueText.toLocaleLowerCase("und");
        if (!copy.includes(cue)) continue;
        const at = copy.indexOf(cue, cueAt + 1);
        if (at < 0) errors.push(`${platform}: beat cue "${beat.syncCueText}" is out of spoken order; list visual beats in the order their words are spoken`);
        else cueAt = at;
      }
      if (item.deliveryMode === "keyword-dm" && item.automationVerified !== true)
        errors.push(`${platform}: keyword DM cannot be approved before real automation is verified`);
      if (!isText(item.deliveryMode))
        errors.push(`${platform}: deliveryMode missing`);
    }
    if (platform === "youtube" && item.status === "approved" && item.copySource === "offer" &&
        !isText(item.deliveryMode))
      errors.push("youtube: deliveryMode missing");
    if (platform === "facebook" && item.status === "approved" &&
        (!isText(item.deliveryMode) || item.publishingAuthorized !== true))
      errors.push(`${platform}: approved video destination needs deliveryMode and explicit owner authorization`);
    if (item.status !== "approved" && item.copySource === "platform" &&
      (isText(item.canonicalRussian) || (Array.isArray(item.visualBeats) && item.visualBeats.length))) {
      // Draft text may be worked on, but an unapproved variant must never be rendered.
    }
    if (platform === "youtube" && item.publishingAuthorized !== true)
      errors.push("YouTube Shorts is an owner-authorized publication destination");
    if (platform === "tiktok" && item.publishingAuthorized !== true)
      errors.push("TikTok destination authorization must be explicit in its language CTA lab");
  }
  if (!isText(lab.offer?.canonicalRussian))
    errors.push("Canonical Instagram offer copy is missing");
  errors.push(...validateCtaEndings(lab));
  return errors;
}

export function getPlatformCtaStatus(lab, platform,{reviewOnly=false}={}) {
  if (!CTA_PLATFORMS.includes(platform) &&
      !(platform==="threads" && labLanguage(lab)==="ru" && lab.platformVariants?.threads)) {
    throw new Error(`Unsupported video platform "${platform}"`);
  }
  const errors = validatePlatformCtaConfig(lab);
  if (errors.length) throw new Error(errors.join("; "));
  if(reviewOnly&&(!SHARED_PRIVATE_MESSAGE_PLATFORMS.includes(platform)||!lab.platformVariants.instagram.reviewVariant))
    throw Error("No explicit shared private-message review variant");
  if(reviewOnly&&platform==="facebook"&&(lab.platformVariants.facebook.reviewVariant?.source!=="platformVariants.instagram.reviewVariant"||lab.platformVariants.facebook.reviewVariant?.mediaOwner!=="instagram"||lab.platformVariants.facebook.reviewVariant?.publishingAuthorized!==false))
    throw Error("Facebook must reference the shared Instagram media source");
  const variant = reviewOnly?lab.platformVariants.instagram.reviewVariant:lab.platformVariants[platform];
  if(reviewOnly){
    const overlay={...lab,platformVariants:{...lab.platformVariants,instagram:variant}};
    const invalid=validatePlatformCtaConfig(overlay);
    if(invalid.length)throw Error(invalid.join("; "));
  }
  const text = variant.copySource === "offer"
    ? lab.offer.canonicalRussian : variant.canonicalRussian;
  const lang = labLanguage(lab);
  const ctaLabPath = lang === "ru"
    ? "content/cta-lab.json"
    : `content/locales/${lang}/cta-lab.json`;
  const copySourcePath = variant.copySource === "offer"
    ? "offer.canonicalRussian"
    : reviewOnly?"platformVariants.instagram.reviewVariant.canonicalRussian":`platformVariants.${platform}.canonicalRussian`;
  const template = variant.sceneTemplate ?? variant;
  const missing = [];
  if (variant.status !== "approved") missing.push("owner approval of platform CTA");
  if (!isText(text)) missing.push("platform-specific CTA text");
  if (variant.copySource === "platform" &&
    (!Array.isArray(template.visualBeats) || !template.visualBeats.length))
    missing.push("platform-specific CTA visual beats/screenshots");
  if (variant.copySource === "platform" &&
    (!isText(template.headline) || !isText(template.screenCaption) || !isText(template.editPlan)))
    missing.push("approved CTA scene layout and cue instructions");
  if (variant.deliveryMode === "keyword-dm" && variant.automationVerified !== true)
    missing.push("real keyword-DM automation verification");
  if(reviewOnly && variant.destinationVerified!==true)
    missing.push("exact Instagram account username reconciliation");
  const evidence=reviewOnly?sharedPrivateMessageEvidence(lab,platform):null;
  if(reviewOnly&&!evidence)missing.push("exact account-specific HSK rule and link");
  if(reviewOnly&&(!sharedPrivateMessageEvidence(lab,"instagram")||!sharedPrivateMessageEvidence(lab,"facebook")))
    missing.push("both shared destinations must have independently verified configuration");
  if(reviewOnly&&(variant.offerId!==sharedPrivateMessageOfferId(lab)||variant.publishingAuthorized!==false))
    missing.push("shared private-message review-only offer identity");
  if(reviewOnly&&(/\b(?:direct|messenger|instagram|facebook)\b/i.test([text,template.headline,template.screenCaption,...(template.visualBeats??[]).map(b=>[b.hero,b.meaning,b.syncCueText].join(" "))].join(" "))))
    missing.push("platform-neutral private-message creative");
  return {
    platform,
    status: variant.status,
    readyForDraft: missing.length === 0,
    readyForRendering: !reviewOnly && missing.length === 0 && variant.publishingAuthorized === true,
    copySource: `${ctaLabPath}#${copySourcePath}`,
    copy: missing.length === 0 ? text : null,
    deliveryMode: variant.deliveryMode,
    ...(platform==="threads"?{postUrl:variant.postUrl}:{}),
    ...(reviewOnly?{mediaOwner:"instagram",accountEvidence:evidence,deliveryVerified:evidence?.deliveryVerified===true,
      deliveryAccepted:Boolean(sharedDeliveryEvidence(evidence)),deliveryEvidence:sharedDeliveryEvidence(evidence)}:{}),
    requiresVoiceAndWordCues: true,
    missing,
    publishingAuthorized: variant.publishingAuthorized,
    destinationVerified: variant.destinationVerified === true,
    automationVerified: variant.automationVerified === true,
    warning: variant.destinationVerified !== true
      ? platform === "instagram"
        ? "Owner-approved instruction; the profile-link destination and app availability are not independently verified."
        : platform === "youtube"
          ? "Owner-approved YouTube CTA; the linked destination is not independently verified."
          : "Owner-authorized language-matched video destination; verify the linked destination before making availability claims."
      : null,
  };
}

/** Existing separate-ending review pipeline: unified-comment episodes reuse one voice for all comment platforms and body-only audio for Threads. */
export function usesSeparateCtaVoice(episode,platform,lab) {
  if(episode?.kind==="expert"||episode?.ctaMode==="unified-comment-hsk")return false;
  const contentType=episode?.contentIdentity?.type??(episode?.kind==="advertisement"?"advertisement":"lesson");
  if(lab && unifiedCommentCtaRule(lab,{contentType,date:episode?.date}))return false;
  return platform==="tiktok" ||
    (platform==="threads" && episode?.languageCode==="ru-RU" &&
      episode?.contentIdentity?.type==="lesson" && episode.ctaEnding===undefined);
}

export function assertSeparateCtaReview(episode,platform,{variant=false}={}) {
  if(!["tiktok","threads","instagram"].includes(platform))throw Error("Unsupported separate CTA review platform");
  if(platform==="instagram"&&(!configuredLanguageCodes().includes(episode?.languageCode)||episode?.contentIdentity?.type!=="lesson"||episode.kind==="expert"||episode.ctaEnding!==undefined||(variant&&(episode.ctaPlatform!=="instagram"||episode.ctaReviewOnly!==true))))
    throw Error("Instagram separate CTA is an explicit review-only lesson");
  if(platform==="threads" && (episode?.languageCode!=="ru-RU" ||
      episode?.contentIdentity?.type!=="lesson" || episode.ctaEnding!==undefined ||
      (variant && episode.ctaPlatform!==platform)))
    throw Error("Threads separate CTA review requires a current RU lesson");
  return true;
}

/** The owner-approved link belongs in actual post text, never just video pixels.
 * Reuse the canonical lab URL and existing caption/post file path. */
export function threadsLessonPostText(episode,lab) {
  assertSeparateCtaReview(episode,"threads",{variant:true});
  const state=getPlatformCtaStatus(lab,"threads");
  if(!state.readyForDraft || episode.cta!==state.copy)throw Error("Threads CTA must match approved wording");
  const content="Учи китайский на реальных жизненных примерах с HSK AI.\n\n"+state.postUrl;
  if([...content].length>500)throw Error("Threads post text exceeds 500 characters");
  return content;
}

export function threadsNoCtaPostText(episode,lab) {
  if(episode?.languageCode!=="ru-RU" || episode?.threadsNoVideoCta!==true)
    throw Error("Threads no-CTA export requires a RU episode under unifiedCommentCta");
  const contentType=episode?.contentIdentity?.type??(episode?.kind==="advertisement"?"advertisement":"lesson");
  const unified=unifiedCommentCtaRule(lab,{contentType,date:episode?.date});
  if(!unified)throw Error("unifiedCommentCta rule is missing for Threads no-CTA post text");
  const baseCaption=String(episode.caption||episode.title||"").trim();
  const hashtags=(episode.hashtags??[]).join(" ").trim();
  const descLine=unified.threadsPostDescriptionLine;
  let content=[baseCaption,hashtags,descLine].filter(Boolean).join("\n\n").trim();
  if([...content].length>500)
    content=[baseCaption,descLine].filter(Boolean).join("\n\n").trim();
  if(!content||[...content].length>500)throw Error("Threads post text must contain 1–500 characters");
  if(!content.includes(unified.threadsPostUrl))throw Error("Threads post text must include the HSK AI download URL");
  return content;
}

export function threadsSharedPostText(episode) {
  if(episode?.languageCode!=="ru-RU" ||
    !(episode.kind==="expert" || ["advertisement","series-part"].includes(episode.contentIdentity?.type)))
    throw Error("Threads shared export requires RU ad, series or Expert");
  const content=[episode.caption||episode.title,(episode.hashtags??[]).join(" "),
    ...(episode.kind==="expert"?[]:[episode.cta])].filter(Boolean).join("\n\n").trim();
  if(!content||[...content].length>500)throw Error("Threads post text must contain 1–500 characters");
  if(/https?:\/\/hskai\.app\/download|utm_source=threads/i.test(content))
    throw Error("Threads lesson download CTA must not be added to ad, series or Expert");
  return content;
}

export function preparePlatformCtaDraft(baseEpisode, lab, platform,{reviewOnly=false}={}) {
  const status = getPlatformCtaStatus(lab, platform,{reviewOnly});
  if(reviewOnly)assertSeparateCtaReview(baseEpisode,"instagram");
  if (!status.readyForDraft) {
    throw new Error(`${platform} CTA is not ready: ${status.missing.join(", ")}. Do not substitute Instagram's CTA or fabricate wording.`);
  }
  if (!baseEpisode?.scenes?.length) throw new Error("A valid base lesson episode is required");
  const source = structuredClone(baseEpisode);
  const scene = source.scenes.find((item) => item.kind === "cta");
  if (!scene || source.scenes.filter((item) => item.kind === "cta").length !== 1)
    throw new Error("Exactly one CTA scene is required");
  const contentType = source.contentIdentity?.type ?? (source.kind === "advertisement" ? "advertisement" : "lesson");
  const unified = !reviewOnly ? unifiedCommentCtaRule(lab, { contentType, date: source.date }) : null;
  if (unified) {
    delete source.ctaEnding;
    if (unified.noVideoCtaPlatforms?.includes(platform)) {
      const ctaStartFrames = source.scenes.slice(0, -1).reduce((a, s) =>
        a + Math.max(1, s.durationFrames ?? Math.ceil((s.durationSec ?? 4) * 30)), 0);
      const bodyDurationMs = Math.round((ctaStartFrames / 30) * 1000);
      source.scenes = source.scenes.slice(0, -1);
      source.endingPolicy = "no-cta";
      source.threadsNoVideoCta = true;
      source.ctaMode = "unified-comment-hsk";
      source.ctaPlatform = platform;
      delete source.cta;
      delete source.ctaExperiment;
      source.publishingStatus = "pending-owner-review";
      if (source.audioSrc !== undefined || source.audioDurationMs !== undefined) {
        source.audioTrimAfterFrames = ctaStartFrames;
        source.audioDurationMs = bodyDurationMs;
      }
      if (Array.isArray(source.captions)) {
        source.captions = source.captions
          .filter((caption) => (caption.startMs ?? 0) < bodyDurationMs)
          .map((caption) => ((caption.endMs ?? 0) > bodyDurationMs ? { ...caption, endMs: bodyDurationMs } : caption));
      }
      return source;
    }
    if (!unified.commentPlatforms?.includes(platform))
      throw new Error(`${platform} is not configured under unifiedCommentCta`);
    if (platform === "instagram") {
      if (source.cta !== unified.copy || scene.narration !== unified.copy)
        throw new Error("Instagram episode CTA does not match the canonical unified comment CTA. Re-assemble before rendering.");
      source.ctaMode = "unified-comment-hsk";
      return source;
    }
    const template = unified.sceneTemplate;
    const previousNarration = source.scenes.map((item) => item.narration.trim()).join("\n\n");
    source.cta = unified.copy;
    scene.narration = unified.copy;
    scene.headline = template.headline;
    scene.screenCaption = template.screenCaption;
    scene.editPlan = template.editPlan;
    scene.visualBeats = structuredClone(template.visualBeats);
    scene.cards = structuredClone(template.cards ?? []);
    source.ctaPlatform = platform;
    source.ctaMode = "unified-comment-hsk";
    const nextNarration = source.scenes.map((item) => item.narration.trim()).join("\n\n");
    const sameSceneDurations = source.scenes.length === baseEpisode.scenes.length &&
      source.scenes.every((item, index) =>
        (item.durationFrames ?? item.durationSec ?? null) ===
        (baseEpisode.scenes[index].durationFrames ?? baseEpisode.scenes[index].durationSec ?? null));
    const narrationChanged = previousNarration !== nextNarration || !sameSceneDurations;
    delete source.ctaExperiment;
    source.publishingStatus = "pending-owner-review";
    if (narrationChanged) {
      delete source.audioSrc;
      delete source.audioSha256;
      delete source.audioDurationMs;
      delete source.sourceAudioDurationMs;
      delete source.audioTrimAfterFrames;
      delete source.voiceTextHash;
      delete source.captions;
      source.captionSource = "pending-gemini-generation";
      for (const item of source.scenes) {
        delete item.startMs;
        delete item.endMs;
        delete item.durationFrames;
        delete item.audioSrc;
        delete item.audioHash;
        delete item.audioDurationMs;
      }
    }
    return source;
  }
  if (source.ctaEnding !== undefined && platform !== "tiktok") {
    // The ad/serial ending remains shared on Instagram/YouTube/Facebook.
    // TikTok has a separately voiced universal install-help CTA.
    const ending = ctaEndingByKind(lab, source.ctaEnding);
    if (!ending || source.cta !== ending.copy || scene.narration !== ending.copy)
      throw new Error(`${source.ctaEnding} ending does not match the approved contentTypeEndings copy. Re-materialize the working copy.`);
    if (platform === "instagram") return source;
    source.ctaPlatform = platform;
    delete source.ctaExperiment;
    source.publishingStatus = "pending-owner-review";
    return source;
  }
  if (platform === "tiktok") delete source.ctaEnding;
  if (platform === "instagram"&&!reviewOnly) {
    if (source.cta !== status.copy || scene.narration !== status.copy)
      throw new Error("Instagram episode CTA does not match the canonical approved offer. Register a new version in the working copy before rendering.");
    return source;
  }
  const variant = reviewOnly?lab.platformVariants.instagram.reviewVariant:lab.platformVariants[platform];
  const template = variant.sceneTemplate ?? variant;
  const previousNarration = source.scenes
    .map((item) => item.narration.trim())
    .join("\n\n");
  source.cta = status.copy;
  scene.narration = status.copy;
  scene.headline = template.headline;
  scene.screenCaption = template.screenCaption;
  scene.editPlan = template.editPlan;
  scene.visualBeats = structuredClone(template.visualBeats);
  scene.cards = structuredClone(template.cards ?? []);
  source.ctaPlatform = reviewOnly?"instagram":platform;
  if(reviewOnly)source.ctaReviewOnly=true;
  const nextNarration = source.scenes
    .map((item) => item.narration.trim())
    .join("\n\n");
  const sameSceneDurations = source.scenes.length === baseEpisode.scenes.length &&
    source.scenes.every((item, index) =>
      (item.durationFrames ?? item.durationSec ?? null) ===
      (baseEpisode.scenes[index].durationFrames ?? baseEpisode.scenes[index].durationSec ?? null));
  const narrationChanged = previousNarration !== nextNarration || !sameSceneDurations;
  // A platform variant always needs its own CTA registration and render
  // approval. Reuse speech/cue files when the spoken script and scene timing
  // are byte-for-byte equivalent; only the last CTA visuals then change.
  delete source.ctaExperiment;
  source.publishingStatus = "pending-owner-review";
  if (narrationChanged) {
    delete source.audioSrc;
    delete source.audioSha256;
    delete source.audioDurationMs;
    delete source.sourceAudioDurationMs;
    delete source.audioTrimAfterFrames;
    delete source.voiceTextHash;
    delete source.captions;
    source.captionSource = "pending-gemini-generation";
    for (const item of source.scenes) {
      delete item.startMs;
      delete item.endMs;
      delete item.durationFrames;
      delete item.audioSrc;
      delete item.audioHash;
      delete item.audioDurationMs;
    }
  }
  return source;
}
