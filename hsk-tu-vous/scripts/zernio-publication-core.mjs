/**
 * Exact owner-approved publication policy. Pure functions; safe to run in CI.
 * This never initiates an API request, uploads a file or publishes a post.
 */
import { createHash } from "node:crypto";
import path from "node:path";
import { zernioTargetAccount, assertZernioPublishingAuthorized } from "./video-credentials.mjs";
import { assertFinalMediaFaceReview } from "./studio/face-review-policy.mjs";

const SHA256 = /^[0-9a-f]{64}$/;
const ID = /^[a-f0-9]{24}$/;
const INT = /^[1-9]\d{6,15}$/;
const LOCAL_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\+08:00)$/;

export const APPROVAL_SENTENCES = Object.freeze({
  draft: "SAVE_EXACT_VIDEO_AS_DRAFT",
  scheduled: "APPROVE_EXACT_VIDEO_AND_SCHEDULE",
  now: "APPROVE_EXACT_VIDEO_AND_PUBLISH_NOW",
});

export function validateApprovedIntent(raw, env = process.env, now = Date.now()) {
  return validateIntent(raw,env,now,false);
}
/** Inspect an expired exact approval only to recover an existing local
 * dispatch receipt. The returned intent cannot construct a new post. */
export function validateHistoricalApprovalForReadback(raw,env=process.env){
  return validateIntent(raw,env,Date.now(),true);
}
function validateIntent(raw,env,now,readbackOnly){
  if (!raw || typeof raw !== "object") throw Error("Missing publication approval intent.");
  const { runId, language, platform, mode, videoSha256, postSha256, confirmation } = raw;
  if (!INT.test(String(runId ?? ""))) throw Error("Review run_id must be a numeric GitHub Actions run ID.");
  let target;
  try {
    target = zernioTargetAccount(language, platform, env,raw.accountId);
    assertZernioPublishingAuthorized(language, platform,raw.accountId);
  }
  catch (error) { throw Error("This language/platform target is disabled: " + error.message); }
  if (!["draft", "scheduled", "now"].includes(mode)) throw Error("Choose draft, scheduled or now.");
  if (confirmation !== APPROVAL_SENTENCES[mode])
    throw Error("Missing the exact mode-specific owner consent text.");
  if (!SHA256.test(videoSha256 ?? "") || !SHA256.test(postSha256 ?? ""))
    throw Error("Owner must supply exact 64-character video and post preview SHA-256 hashes.");
  const content = String(raw.content ?? "");
  if (content !== content.trim() || !content || [...content].length > (platform === "youtube" ? 5000 : platform==="threads"?500:2200) ||
      /пакет готов к ручной проверке|баста барои баррасии дастӣ|paket qo[‘'']?lda tekshirishga tayyor|package ready for manual review/iu.test(content)) {
    throw Error("Approved post caption is empty, contains internal review labels or exceeds target length.");
  }
  const scheduledFor = String(raw.scheduledFor ?? "");
  if (mode === "scheduled") {
    if (!LOCAL_TIME.test(scheduledFor) || !Number.isFinite(Date.parse(scheduledFor)) ||
        (!readbackOnly&&Date.parse(scheduledFor) <= now + 20 * 60 * 1000))
      throw Error("Scheduled approval needs exact future Asia/Shanghai YYYY-MM-DDTHH:mm:ss+08:00, 20+ min ahead.");
    if (new Date(Date.parse(scheduledFor)).toLocaleString("sv-SE", { timeZone: "Asia/Shanghai", hour12: false }).replace(" ", "T") !== scheduledFor.slice(0,19))
      throw Error("Scheduled timestamp must match Asia/Shanghai local time.");
  } else if (scheduledFor) throw Error("scheduledFor must be empty except for scheduled mode.");

  const previewAccountId = String(raw.accountId ?? "");
  if (!ID.test(previewAccountId) || previewAccountId !== target.accountId)
    throw Error("Owner-approved account ID must exactly match this language/platform Actions variable.");
  const settings = {};
  if (platform === "youtube") {
    const title = String(raw.title ?? "");
    if (!title || title.trim() !== title || title.length > 100) throw Error("YouTube needs an exact approved title <=100 chars.");
    if (!["private", "unlisted", "public"].includes(raw.visibility)) throw Error("YouTube visibility must be explicitly selected.");
    if (!["true", "false"].includes(String(raw.madeForKids)) ||
        !["true", "false"].includes(String(raw.containsSyntheticMedia)))
      throw Error("YouTube audience and synthetic-media declarations must be explicitly supplied.");
    settings.title = title;
    settings.visibility = raw.visibility;
    settings.madeForKids = String(raw.madeForKids) === "true";
    settings.containsSyntheticMedia = String(raw.containsSyntheticMedia) === "true";
    settings.categoryId = "27";
  } else if (platform === "instagram") {
    if (!["true", "false"].includes(String(raw.shareToFeed)))
      throw Error("Instagram shareToFeed setting must be explicit.");
    if (!["true", "false"].includes(String(raw.isAiGenerated)))
      throw Error("Instagram AI-generated media disclosure must be explicit.");
    settings.shareToFeed = String(raw.shareToFeed) === "true";
    settings.isAiGenerated = String(raw.isAiGenerated) === "true";
  } else if (platform === "tiktok") {
    const tiktok = raw.tiktokSettings;
    const privacyLevels = ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"];
    const commercialContentTypes = ["none", "brand_organic", "brand_content"];
    if (!tiktok || typeof tiktok !== "object" || Array.isArray(tiktok))
      throw Error("TikTok preview must include explicit tiktokSettings.");
    const expectedKeys = ["privacy_level", "allow_comment", "allow_duet", "allow_stitch",
      "content_preview_confirmed", "express_consent_given", "video_made_with_ai", "commercialContentType"];
    if (Object.keys(tiktok).some((key) => !expectedKeys.includes(key)) ||
        expectedKeys.some((key) => !Object.hasOwn(tiktok, key)))
      throw Error("TikTok settings must contain only the complete approved settings set.");
    if (!privacyLevels.includes(tiktok.privacy_level))
      throw Error("TikTok privacy_level must be one of the supported creator visibility values.");
    for (const key of ["allow_comment", "allow_duet", "allow_stitch", "video_made_with_ai"])
      if (typeof tiktok[key] !== "boolean") throw Error("TikTok " + key + " must be explicitly true or false.");
    if (tiktok.content_preview_confirmed !== true || tiktok.express_consent_given !== true)
      throw Error("TikTok requires explicit content preview confirmation and express consent.");
    if (!commercialContentTypes.includes(tiktok.commercialContentType))
      throw Error("TikTok commercialContentType must be explicitly none, brand_organic or brand_content.");
    settings.tiktokSettings = structuredClone(tiktok);
  }
  const cover = raw.coverSha256 == null && raw.coverBytes == null ? null : validateCoverIdentity(raw);
  const faceReview =
    raw.faceReview !== undefined ||
    raw.requireFaceReview === true ||
    raw.externalFootage === true
      ? assertFinalMediaFaceReview({
          videoSha256,
          coverSha256: cover?.coverSha256,
          faceReview: raw.faceReview,
          requireMovingTrack: raw.externalFootage === true,
        })
      : null;
  return { runId: String(runId), language, platform, mode, target, content, settings,
    ...(cover ?? {}),
    ...(faceReview ? { faceReview } : {}),
    videoSha256, postSha256, scheduledFor,
    // Never put an unverified untrusted publication mode in a render job.
    publicationAuthorized: !readbackOnly, ownerExplicitlyConfirmed: true };
}

// The common 5 MiB limit stays within all four platform cover limits.
export const MAX_COVER_BYTES = 5 * 1024 * 1024;
export function validateCoverIdentity(raw) {
  if (!SHA256.test(raw?.coverSha256 ?? "") || !Number.isInteger(raw?.coverBytes) ||
      raw.coverBytes < 4 || raw.coverBytes > MAX_COVER_BYTES)
    throw Error("An exact approved JPEG cover SHA-256 and byte size are required.");
  return { coverSha256: raw.coverSha256, coverBytes: raw.coverBytes };
}
// Inspect the JPEG start-of-frame dimensions, not merely the file extension.
function jpegDimensions(bytes) {
  for (let i=2; i+4<=bytes.length;) {
    if (bytes[i++]!==255) break;
    while(bytes[i]===255)i++;
    const marker=bytes[i++];
    if(marker===0xda || marker===0xd9)break;
    if(i+2>bytes.length)break;
    const length=bytes.readUInt16BE(i);
    if(length<2 || i+length>bytes.length)break;
    if([0xc0,0xc1,0xc2].includes(marker) && length>=8)
      return [bytes.readUInt16BE(i+5),bytes.readUInt16BE(i+3)];
    i+=length;
  }
  return [];
}
export function assertCoverBytes(bytes, identity) {
  const approved = validateCoverIdentity(identity);
  if (bytes.length !== approved.coverBytes || bytes[0] !== 255 || bytes[1] !== 216 ||
      bytes[bytes.length - 2] !== 255 || bytes[bytes.length - 1] !== 217 ||
      createHash("sha256").update(bytes).digest("hex") !== approved.coverSha256)
    throw Error("Cover bytes do not match the exact approved JPEG.");
  const [width,height]=jpegDimensions(bytes);
  if(width!==1080 || height!==1920)throw Error("Cover must be a 1080 x 1920 JPEG.");
  return approved;
}
/** Validate actual ffprobe output before either existing transfer route
 * stages an approved Threads MP4; file extension and planned frames are not proof. */
export function validateThreadsVideoProbe(probe,bytes){
 const streams=probe?.streams??[],video=streams.filter(s=>s.codec_type==="video"),audio=streams.filter(s=>s.codec_type==="audio");
 const duration=Number(probe?.format?.duration),container=String(probe?.format?.format_name??"").split(",");
 if(video.length!==1||audio.length!==1||video[0].codec_name!=="h264"||audio[0].codec_name!=="aac"||
    !container.includes("mp4")||!Number.isFinite(duration)||duration<=0||duration>300||
    !Number.isSafeInteger(bytes)||bytes<8000||bytes>1_000_000_000)
   throw Error("Threads requires one MP4 H.264 video with AAC audio, actual duration up to 300 seconds and size up to 1 GB");
 return true;
}

export function selectApprovedArtifact(manifest, approval) {
  if(approval.target?.expertDuplicate || /^expert-/u.test(manifest?.episodeId??""))
    throw Error("Expert must use its exact local CTA-free approval path, not the legacy CTA artifact publisher");
  if (manifest?.schemaVersion !== 1 || manifest?.published !== false ||
      manifest?.publicationAuthorized !== false ||
      manifest?.state !== "rendered-pending-owner-approval" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(manifest?.episodeId ?? "") ||
      !/^[0-9a-f]{40}$/.test(manifest?.sourceCommit ?? "")) {
    throw Error("Untrusted or altered review manifest.");
  }
  const artifact = manifest.languages?.[approval.language]?.[approval.platform];
  if(approval.platform==="threads"&&(!Number.isFinite(artifact?.durationSec)||artifact.durationSec>300||
      !Number.isInteger(artifact?.bytes)||artifact.bytes>1_000_000_000))
    throw Error("Threads requires a verified single video within the provider duration and size limits");
  const ctaFree = artifact?.endingPolicy === "no-cta" &&
      typeof artifact?.contentVersionId === "string" &&
      SHA256.test(artifact?.contentHash ?? "") &&
      artifact.contentVersionId === manifest.episodeId + "-" + artifact.contentHash.slice(0, 24) &&
      artifact.ctaExperimentId == null;
  if (!artifact || artifact.video !== approval.language + "/" + approval.platform + "/video.mp4" ||
      artifact.sha256 !== approval.videoSha256 ||
      artifact.postSha256 !== approval.postSha256 ||
      !SHA256.test(artifact.contentHash ?? "") ||
      (!ctaFree && (typeof artifact.ctaExperimentId !== "string" || !artifact.ctaExperimentId)))
    throw Error("Owner-approved hashes do not match an exact verified language/platform review package.");
  const hasCover = artifact.cover != null || artifact.coverSha256 != null || approval.coverSha256 != null;
  if (hasCover && (artifact.cover !== approval.language + "/" + approval.platform + "/cover.jpg" ||
      artifact.coverSha256 !== approval.coverSha256 || !SHA256.test(approval.coverSha256 ?? "")))
    throw Error("Owner-approved cover hash does not match the exact review artifact.");
  if (
    artifact.faceReview !== undefined ||
    artifact.externalFootage === true ||
    approval.faceReview !== undefined
  ) {
    assertFinalMediaFaceReview({
      videoSha256: artifact.sha256,
      coverSha256: hasCover ? artifact.coverSha256 : undefined,
      faceReview: artifact.faceReview ?? approval.faceReview,
      requireMovingTrack: artifact.externalFootage === true,
    });
  }
  return {
    ...(hasCover ? { coverRel: artifact.cover } : {}),
    episodeId: manifest.episodeId, sourceCommit: manifest.sourceCommit,
    videoRel: artifact.video,
    postRel: approval.language + "/" + approval.platform + "/post.md",
    contentHash: artifact.contentHash,
    ...(ctaFree ? { contentVersionId: artifact.contentVersionId, endingPolicy: "no-cta" } : { ctaExperimentId: artifact.ctaExperimentId }),
  };
}

export function publicationBody(approval, publicUrl, coverUrl) {
  if(approval.publicationAuthorized!==true)throw Error("Readback-only or unapproved intent cannot create a post.");
  if (!/^https:\/\/media\.zernio\.com\/[^\s?#]+(?:\?[^\s#]+)?$/i.test(publicUrl))
    throw Error("Invalid Zernio public media URL; refuse post.");
  const body = {
    content: approval.content,
    mediaItems: [{type:"video",url:publicUrl}],
    platforms: [{
      platform: approval.platform, accountId: approval.target.accountId,
      ...(["instagram", "youtube"].includes(approval.platform)
        ? { platformSpecificData: approval.settings } : {}),
    }],
  };
  if (approval.platform === "tiktok") body.tiktokSettings = { ...approval.settings.tiktokSettings };
  if (approval.coverSha256 || coverUrl) {
    validateCoverIdentity(approval);
    let url;
    try { url = new URL(coverUrl); } catch { throw Error("Missing verified Zernio cover URL."); }
    if (url.protocol !== "https:" || url.hostname !== "media.zernio.com" ||
        url.username || url.password || url.hash)
      throw Error("Invalid Zernio cover URL.");
    if (approval.platform === "instagram")
      body.platforms[0].platformSpecificData = { ...approval.settings, instagramThumbnail: url.toString() };
    else if (approval.platform === "tiktok") body.tiktokSettings.video_cover_image_url = url.toString();
    else if (["youtube", "facebook"].includes(approval.platform)) body.mediaItems[0].thumbnail = url.toString();
    // Threads video payload has no documented custom-cover parameter.
    // The local review cover remains hash-verified but is never submitted.
    else if(approval.platform!=="threads")throw Error("Unsupported cover platform.");
  }
  if (approval.mode === "draft") body.isDraft = true;
  else if (approval.mode === "now") body.publishNow = true;
  else { body.scheduledFor = approval.scheduledFor; body.timezone = "Asia/Shanghai"; }
  return body;
}

export function finalCoverDelivery(platform) {
  return platform==="threads"?"review-only-not-platform-supported":"submitted-not-platform-verified";
}

export function deterministicPostKey(manifest, approval) {
  const data = [manifest.episodeId, approval.runId, approval.language, approval.platform,
    approval.videoSha256, approval.postSha256, approval.content, approval.mode, approval.scheduledFor,JSON.stringify(approval.settings),
    ...(approval.target?.credentialGroup==="ru-facebook-threads"?[approval.target.accountId]:[])].join("\n");
  return "hsk-" + createHash("sha256").update(data).digest("hex").slice(0,56);
}

export function safeSignedUploadUrl(url) {
  const value = new URL(url);
  if (value.protocol !== "https:" || value.username || value.password ||
      !/^[a-z0-9.-]+\.r2\.cloudflarestorage\.com$/i.test(value.hostname))
    throw Error("Zernio presign response had an untrusted upload host.");
  return value.toString();
}

export function parseZernioPostReply(value, approval) {
  const post = value?.post;
  const id = post?._id ?? post?.id;
  const reportedAccountId = post?.platforms?.[0]?.accountId;
  const accountId = typeof reportedAccountId === "string" ? reportedAccountId
    : reportedAccountId && typeof reportedAccountId === "object"
      ? String(reportedAccountId._id ?? reportedAccountId.id ?? "") : "";
  if (!ID.test(id ?? "")) throw Error("Zernio create response did not return a real post ID. Check Zernio before retrying.");
  if (!Array.isArray(post.platforms) || post.platforms.length !== 1 ||
      post.platforms[0].platform !== approval.platform ||
      accountId !== approval.target.accountId)
    throw Error("Zernio response did not confirm the exact target account; manual investigation required.");
  const platformResult = post.platforms[0];
  // Zernio's lifecycle status is on the post; a scheduled platform row may
  // correctly remain `pending` until its scheduled time.
  const status = post.status ?? platformResult.status;
  if (approval.mode === "draft" && status !== "draft") throw Error("Zernio did not confirm draft-only status.");
  const scheduledFor = platformResult.scheduledFor ?? post.scheduledFor ?? null;
  if (approval.mode === "scheduled") {
    if (!["scheduled","pending_approval"].includes(status))
      throw Error("Zernio did not confirm scheduled/pending status.");
    if (!scheduledFor || !Number.isFinite(Date.parse(scheduledFor)) ||
        Date.parse(scheduledFor) !== Date.parse(approval.scheduledFor))
      throw Error("Zernio readback did not confirm the exact approved scheduled time.");
  }
  if (approval.mode === "now" && status !== "published")
    throw Error("Zernio did not fully publish this video; inspect the returned post before any retry.");
  return {postId:id,zernioPostId:id,status,platformStatus:platformResult.status??null,platform:approval.platform,
    accountId:approval.target.accountId,
    platformPostId:platformResult.platformPostId??null,
    platformPostUrl:platformResult.platformPostUrl??platformResult.publishedUrl??null,
    publishedAt:platformResult.publishedAt??post.publishedAt??null,
    scheduledFor};
}

export function artifactAbsolutePath(root, relative) {
  const allowed = /^[a-z]{2}\/(?:instagram|youtube|tiktok|facebook|threads)\/(?:video\.mp4|post\.md|captions\.srt|cover\.jpg)$/;
  if (!allowed.test(relative)) throw Error("Unexpected artifact path");
  const resolved=path.resolve(root,relative);
  if (!resolved.startsWith(path.resolve(root)+path.sep))throw Error("Artifact escaped its root");
  return resolved;
}
