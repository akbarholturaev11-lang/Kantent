import {programTime} from "./studio/professional-program.mjs";
import {createHash} from "node:crypto";
import {publicationScheduledFor,validatePublicationSchedule,validatePublicationTarget} from "./publication-policy.mjs";
import {assertExpertReservedTarget} from "./expert-schedule.mjs";
import {expertDuplicateDestination,expertSpecialScheduleConfig,zernioTargetAccount} from "./video-credentials.mjs";
import {configuredLanguages} from "./language-context.mjs";
import {validatePublicationMapping} from "./content-attribution.mjs";
const SHA=/^[a-f0-9]{64}$/;
const fields=["contentHash","baseContentHash","videoSha256","postSha256","captionsSha256","coverSha256"];
export function requireExpertPublicationGate(policy) {
 if(policy?.productionEnabled!==true||policy.publicationEnabled!==true||policy.renderReviewEnabled!==true||policy.voiceReviewEnabled!==true)throw Error("Expert publication disabled; all production/review/publication gates must be enabled after integration QA");
}
export function assertExpertApprovedPackage(approved,current){
 if(!approved||!current||!/^expert-[a-z0-9-]+-[a-f0-9]{24}$/.test(current.contentVersionId??"")||approved.contentVersionId!==current.contentVersionId||approved.endingPolicy!=="no-cta"||current.endingPolicy!=="no-cta"||approved.ctaExperimentId!==undefined||current.ctaExperimentId!==undefined||fields.some(k=>!SHA.test(current[k]??"")||approved[k]!==current[k]))throw Error("Expert exact owner-approved package differs from current content/media/text hashes");
 return true;
}
export function expertDuplicateApprovalFilename(contentVersionId,platform,accountId){
 if(!/^expert-[a-z0-9-]+-[a-f0-9]{24}$/.test(contentVersionId??"")||!expertDuplicateDestination("ru",platform,accountId))
   throw Error("Invalid exact Expert secondary approval identity");
 return contentVersionId+"-"+platform+"-"+accountId+".json";
}
export function assertExpertPublicationIntent({episode,intent,packages,destinations,preview,calendar,records=[],now=Date.now()}){
 if(episode.kind!=="expert"||episode.contentIdentity?.type!=="expert"||episode.contentIdentity?.id!==episode.id||!configuredLanguages().includes(episode.contentIdentity?.language)||!SHA.test(episode.contentIdentity.sourceHash??"")||intent?.mode!=="scheduled"||intent.timezone!=="Asia/Shanghai"||!Array.isArray(intent.platforms)||intent.platforms.length<1||intent.platforms.length>(episode.contentIdentity.language==="ru"?5:4))throw Error("Expert requires exact scheduled owner preview, never an unassigned immediate post");
 const errors=validatePublicationSchedule(intent,now),seen=new Set();
 for(const target of intent.platforms){
  errors.push(...validatePublicationTarget(target));
  const duplicate=expertDuplicateDestination(episode.contentIdentity.language,target.platform,target.accountId);
  const spec=duplicate??destinations[episode.contentIdentity.language]?.platforms?.[target.platform],p=packages[target.platform],approved=preview?.[target.platform];
  if(seen.has(target.platform)||spec?.ownerAuthorized!==true||spec.zernioPublishingAuthorized!==true||spec.verifiedAccountId!==target.accountId||spec.account.replace(/^@/,"")!==target.accountName.replace(/^@/,""))errors.push("Expert destination is not the exact authorized account (manual accounts stay manual)");
  seen.add(target.platform);
  const scheduled=publicationScheduledFor(intent,target.platform);
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(scheduled??"")||Date.parse(scheduled)<=now+20*60000)errors.push("Expert requires exact future Shanghai schedule on its assigned calendar date");
  try{
   if(duplicate)assertExpertSecondarySchedule({episodeId:episode.id,language:episode.contentIdentity.language,platform:target.platform,accountId:target.accountId,
     contentVersionId:p?.contentVersionId,contentHash:p?.contentHash,videoSha256:p?.videoSha256,caption:target.caption,scheduledFor:scheduled,mode:intent.mode,records,now});
   else assertExpertReservedTarget(calendar,episode.id,episode.contentIdentity.language,target.platform,target.accountId,scheduled);
  }catch(error){errors.push(error.message);}
  if(!approved||approved.caption!==target.caption||approved.accountId!==target.accountId||approved.scheduledFor!==scheduled)errors.push("Expert approval must bind the exact displayed caption/account/time");
  try{assertExpertApprovedPackage(approved,p);}catch(error){errors.push(error.message);}
 }
 if(errors.length)throw Error(errors.join("; "));
 return true;
}

/** One real identity per content type. Preserve legacy CTA ticket shape. */
export function publicationVersionFields({episodeId,contentHash,ctaExperimentId,contentVersionId}){
 const expert=/^expert-[a-z0-9-]+$/.test(episodeId??"");
 if(expert){
  if(ctaExperimentId||!SHA.test(contentHash??"")||contentVersionId!==episodeId+"-"+contentHash.slice(0,24))throw Error("Invalid CTA-free Expert transfer identity");
  return {contentVersionId,endingPolicy:"no-cta"};
 }
 if(contentVersionId){
  if(ctaExperimentId||!SHA.test(contentHash??"")||contentVersionId!==episodeId+"-"+contentHash.slice(0,24))throw Error("Invalid CTA-free transfer identity");
  return {contentVersionId,endingPolicy:"no-cta"};
 }
 if(typeof ctaExperimentId!=="string"||!ctaExperimentId.trim())throw Error("Invalid legacy CTA transfer identity");
 return {ctaExperimentId};
}
export function assertSamePublicationVersion(a,b){
 if(a.contentVersionId!==b.contentVersionId||a.ctaExperimentId!==b.ctaExperimentId||a.endingPolicy!==b.endingPolicy)throw Error("Publication transfer version differs from exact preview");
}
/** Standalone Expert account reservation: explicit owned route and exact reviewed
 * media, never a dependency on another account. Read-only at every gate. */
export function assertExpertSecondarySchedule(input){
 const cfg=expertSpecialScheduleConfig();
 if(cfg?.scheduleMode!=="independent")return assertExpertDuplicateSchedule(input);
 return assertIndependentExpertSchedule(input,cfg);
}

export function assertIndependentExpertSchedule(input,cfg){
 const {episodeId,language,platform,accountId,contentVersionId,contentHash,videoSha256,caption,scheduledFor,mode,records,now=Date.now()}=input;
 const spec=expertDuplicateDestination(language,platform,accountId);
 const when=Date.parse(scheduledFor);
 if(!spec||spec.ownerAuthorized!==true||spec.zernioPublishingAuthorized!==true||language!=="ru"||!["instagram","tiktok"].includes(platform)||mode!=="scheduled"||!/^expert-[a-z0-9-]+$/.test(episodeId??"")||!SHA.test(contentHash??"")||!SHA.test(videoSha256??"")||contentVersionId!==episodeId+"-"+contentHash.slice(0,24)||typeof caption!=="string"||!caption.trim()||!Array.isArray(records)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(scheduledFor??"")||!Number.isFinite(when)||when<=now+20*60000)throw Error("Expert special account needs the exact reviewed RU format-4 package and future time");
 const planned=programTime(cfg,scheduledFor.slice(0,10),episodeId,caption);
 if(planned&&planned!==scheduledFor)throw Error("Incorrect daily Expert slot");
 if(!Array.isArray(cfg.reservations))throw Error("Invalid Expert special account reservations");
 const matching=cfg.reservations.filter(r=>r.episodeId===episodeId&&r.platform===platform&&r.accountId===accountId);
 const row=matching[0];
 if(matching.length!==1||row.contentVersionId!==contentVersionId||row.contentHash!==contentHash||row.videoSha256!==videoSha256||row.captionSha256!==createHash("sha256").update(caption).digest("hex")||row.scheduledFor!==scheduledFor||!row.ownerWording?.trim()||!Number.isFinite(Date.parse(row.checkedAt))||Date.parse(row.checkedAt)>now||!row.source?.trim())throw Error("Expert special account needs a matching separately approved reservation");
 if(cfg.reservations.some(r=>r!==row&&r.accountId===accountId&&r.platform===platform&&Math.abs(Date.parse(r.scheduledFor)-when)<30*60000))throw Error("Expert special account reservation collision");
 for(const r of records){
  if(r.platform!==platform||r.accountId!==accountId)continue;
  if(r.content?.id===episodeId)throw Error("Expert special account already has receipt; reconcile, never repost");
  if(["scheduled","processing","published"].includes(r.status)&&Math.abs(Date.parse(r.scheduledFor??r.publishedAt)-when)<30*60000)throw Error("Expert special account provider slot is occupied");
 }
 return {independent:true,scheduledFor};
}

/** Secondary accounts reuse identical verified primary video bytes. Actual
 * primary publication time, not planned calendar time, anchors the window. */
export function assertExpertDuplicateSchedule({episodeId,language,platform,accountId,contentVersionId,contentHash,videoSha256,scheduledFor,mode,records,now=Date.now()}){
 const spec=expertDuplicateDestination(language,platform,accountId);
 if(!spec||mode!=="scheduled"||language!=="ru"||!/^expert-[a-z0-9-]+$/.test(episodeId??"")||
    !SHA.test(contentHash??"")||contentVersionId!==episodeId+"-"+contentHash.slice(0,24)||!SHA.test(videoSha256??"")||
    !Array.isArray(records)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(scheduledFor??""))
   throw Error("Expert duplicate requires exact RU format-4 version and scheduled target");
 const primary=zernioTargetAccount(language,platform,{}).accountId;
 const matches=records.filter(r=>r.content?.id===episodeId&&r.content?.language===language&&r.content?.type==="expert"&&
   r.platform===platform&&r.accountId===primary&&r.status==="published"&&r.endingPolicy==="no-cta"&&r.contentVersionId===contentVersionId&&
   r.contentHash===contentHash&&r.videoSha256===videoSha256&&r.approvedVideoSha256===videoSha256&&
   /^[A-Za-z0-9_-]{6,100}$/.test(r.platformPostId??"")&&/^[a-f0-9]{24}$/.test(r.zernioPostId??"")&&Number.isFinite(Date.parse(r.publishedAt))&&
   Date.parse(r.publishedAt)<=Date.parse(r.source?.lastReadback?.verifiedAt??r.verifiedAt)&&
   Date.parse(r.source?.lastReadback?.verifiedAt??r.verifiedAt)<=now&&
   (!r.source?.lastReadback||(r.source.lastReadback.accountId===primary&&r.source.lastReadback.zernioPostId===r.zernioPostId))&&
   validatePublicationMapping(r).length===0);
 if(matches.length!==1)throw Error("Expert duplicate requires one verified actual same-platform primary publication with identical media");
 if(records.some(r=>r.content?.id===episodeId&&r.content?.language===language&&r.platform===platform&&r.accountId===accountId))
   throw Error("Expert duplicate already has provider receipt; reconcile, never repost");
 const anchor=Date.parse(matches[0].publishedAt),scheduled=Date.parse(scheduledFor),gap=(scheduled-anchor)/3600000;
 if(!Number.isFinite(scheduled)||scheduled<=now+20*60000||gap<24||gap>36)
   throw Error("Expert duplicate must be 24–36 hours after verified primary publication and 20+ minutes in the future");
 return {primaryAccountId:primary,primaryPostId:matches[0].zernioPostId,primaryNativePostId:matches[0].platformPostId,primaryPublishedAt:matches[0].publishedAt,delayHours:gap,scheduledFor};
}

/** Verify the live source post again before presigning and before creation.
 * A ledger receipt binds the approved bytes; the API binds current actual status. */
export function assertExpertPrimaryReadback(evidence,platform,value){
 const post=value?.post??value,rows=post?.platforms;
 const entry=Array.isArray(rows)&&rows.length===1?rows[0]:null;
 const account=typeof entry?.accountId==="string"?entry.accountId:entry?.accountId?._id??entry?.accountId?.id;
 const publishedAt=entry?.publishedAt??post?.publishedAt;
 if((post?._id??post?.id)!==evidence.primaryPostId||post?.status!=="published"||
    entry?.platform!==platform||account!==evidence.primaryAccountId||
    (entry?.status!=null&&entry.status!=="published")||
    String(entry?.platformPostId??"")!==String(evidence.primaryNativePostId)||
    !Number.isFinite(Date.parse(publishedAt))||
    Date.parse(publishedAt)!==Date.parse(evidence.primaryPublishedAt))
   throw Error("Live primary Expert publication no longer matches the verified account, native post, actual time or published status");
 return true;
}

/** One secondary post per Expert episode/account. Rescheduling or changing
 * metadata must not mint another provider idempotency key. */
export function expertDuplicatePostKey({episodeId,language,platform,accountId}){
 if(!/^expert-[a-z0-9-]+$/.test(episodeId??"")||!expertDuplicateDestination(language,platform,accountId))
   throw Error("Invalid Expert secondary post identity");
 return "codex-"+createHash("sha256").update(["expert-secondary",episodeId,language,platform,accountId].join("\n")).digest("hex").slice(0,56);
}

export function assertExpertDispatchApproval({episode,status,storedApproval,platform,current,approval}){
 if(storedApproval?.state!=="approved-for-zernio-publishing"||storedApproval.episodeId!==episode.id||storedApproval.contentHash!==status.contentHash||storedApproval.contentVersionId!==current.contentVersionId||storedApproval.endingPolicy!=="no-cta")throw Error("Exact Expert preview approval is missing or stale");
 assertExpertApprovedPackage(storedApproval.platformPackages?.[platform],current);
 const intent=storedApproval.publicationIntent,target=intent?.platforms?.find(t=>t.platform===platform);
 if(!target||intent.mode!=="scheduled"||approval.mode!==intent.mode||approval.target.accountId!==target.accountId||approval.content!==target.caption||approval.scheduledFor!==publicationScheduledFor(intent,platform)||approval.videoSha256!==current.videoSha256||approval.postSha256!==current.postSha256||approval.coverSha256!==current.coverSha256)throw Error("Expert dispatch differs from exact approved target/caption/time/media");
 const expected=platform==="instagram"?target.instagramSettings:platform==="youtube"?{...target.youtubeSettings,categoryId:"27"}:platform==="tiktok"?{tiktokSettings:target.tiktokSettings}:{};
 const stable=o=>o&&typeof o==="object"?Object.fromEntries(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)])):o;
 if(JSON.stringify(stable(expected))!==JSON.stringify(stable(approval.settings)))throw Error("Expert platform settings changed since approval");
 return true;
}

export function expertIntentHash(approval){
 const stable=o=>o&&typeof o==="object"?Object.fromEntries(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)])):o;
 return createHash("sha256").update(JSON.stringify(stable({mode:approval.mode,platform:approval.platform,language:approval.language,accountId:approval.target.accountId,caption:approval.content,settings:approval.settings,scheduledFor:approval.scheduledFor,videoSha256:approval.videoSha256,postSha256:approval.postSha256,coverSha256:approval.coverSha256,coverBytes:approval.coverBytes}))).digest("hex");
}
