// The existing owner preview remains the sole approval. The editorial signature
// covers words and visual directions, NOT subsequent media or platform settings.
import {isDeepStrictEqual} from "node:util";
import {createHash} from "node:crypto";
import {publicationScheduledFor} from "./publication-policy.mjs";

export function mediaDigest(pkg){
  const {editorial,contentHash,platform,videoSha256,postSha256,coverSha256,captionsSha256,
    ctaExperimentId,ctaCopyHash,ctaRuleVersion,contentVersionId,endingPolicy}=pkg;
  if(!editorial || pkg.auditVerified!==true || platform!==editorial.platform || !editorial.accountId ||
    ![editorial.scriptHash,contentHash,videoSha256,postSha256,coverSha256,captionsSha256]
      .every(s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s)))throw Error("Incomplete native media identity");
  if(editorial.ctaRoute==="comment-keyword"?
     (ctaExperimentId!=="cta-native-"+editorial.scriptHash || !ctaRuleVersion ||
      !/^[a-f0-9]{64}$/.test(ctaCopyHash??"") || contentVersionId || endingPolicy):
     (endingPolicy!=="no-cta" || contentVersionId!==editorial.id+"-"+contentHash.slice(0,24) ||
      ctaExperimentId||ctaCopyHash||ctaRuleVersion))throw Error("Invalid native CTA identity");
  return createHash("sha256").update(JSON.stringify([editorial.id,editorial.language,platform,
    editorial.accountId,editorial.scriptHash,contentHash,videoSha256,postSha256,coverSha256,
    captionsSha256,ctaExperimentId,ctaCopyHash,ctaRuleVersion,contentVersionId,endingPolicy])).digest("hex");
}

export function exactNativeTarget(intent,pkg){
  const target=intent?.platforms?.[0];
  if(!target||intent.platforms.length!==1||target.accountId!==pkg.editorial.accountId||
     target.platform!==pkg.platform||target.nativeMediaSha256!==mediaDigest(pkg)||
     target.caption!==pkg.approvedPostText)
    throw Error("Native preview requires exactly the rendered account, text and media digest");
  if(pkg.editorial.ctaRoute==="comment-keyword" &&
     ((target.platform==="tiktok"&&target.tiktokSettings?.allow_comment!==true)||
      (target.platform==="youtube"&&target.youtubeSettings?.madeForKids!==false)))
    throw Error("Comment keyword is unavailable with the requested platform settings");
  return target;
}

export function assertNativeApproval(stored,pkg,request){
  const intent=stored?.publicationIntent;
  const target=exactNativeTarget(intent,pkg);
  const old=stored.platformPackages?.[pkg.platform];
  if(stored.state!=="approved-for-zernio-publishing"||stored.episodeId!==pkg.editorial.id||
     stored.contentHash!==pkg.contentHash||stored.ctaExperimentId!==pkg.ctaExperimentId||
     stored.contentVersionId!==pkg.contentVersionId||!old||mediaDigest(old)!==mediaDigest(pkg)||
     old.approvedPostText!==pkg.approvedPostText)
    throw Error("Missing or stale native owner approval");
  if(!request)return;
  const settings=target.platform==="tiktok"?{tiktokSettings:target.tiktokSettings}:
    target.platform==="youtube"?{...target.youtubeSettings,categoryId:"27"}:
    target.platform==="instagram"?target.instagramSettings:{};
  if(request.language!==pkg.editorial.language||request.platform!==pkg.platform||
     request.target?.accountId!==target.accountId||request.content!==target.caption||
     request.mode!==intent.mode||request.videoSha256!==pkg.videoSha256||
     request.postSha256!==pkg.postSha256||request.coverSha256!==pkg.coverSha256||
     request.ownerExplicitlyConfirmed!==true||!isDeepStrictEqual(settings,request.settings)||
     (intent.mode==="scheduled" && Date.parse(publicationScheduledFor(intent,pkg.platform))!==Date.parse(request.scheduledFor)))
    throw Error("Dispatch differs from the exact native owner approval");
}
