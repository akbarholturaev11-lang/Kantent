import {publicationScheduledFor,validatePublicationSchedule,validatePublicationTarget} from "./publication-policy.mjs";
const SHA=/^[a-f0-9]{64}$/;
const fields=["contentHash","baseContentHash","videoSha256","postSha256","captionsSha256","coverSha256"];
export function requireExpertPublicationGate(policy) {
 if(policy?.productionEnabled!==true||policy.publicationEnabled!==true||policy.renderReviewEnabled!==true||policy.voiceReviewEnabled!==true)throw Error("Expert publication disabled; all production/review/publication gates must be enabled after integration QA");
}
export function assertExpertApprovedPackage(approved,current){
 if(!approved||!current||!/^expert-[a-z0-9-]+-[a-f0-9]{24}$/.test(current.contentVersionId??"")||approved.contentVersionId!==current.contentVersionId||approved.endingPolicy!=="no-cta"||current.endingPolicy!=="no-cta"||approved.ctaExperimentId!==undefined||current.ctaExperimentId!==undefined||fields.some(k=>!SHA.test(current[k]??"")||approved[k]!==current[k]))throw Error("Expert exact owner-approved package differs from current content/media/text hashes");
 return true;
}
export function assertExpertPublicationIntent({episode,intent,packages,destinations,preview,now=Date.now()}){
 if(episode.kind!=="expert"||episode.contentIdentity?.type!=="expert"||episode.contentIdentity?.id!==episode.id||!["ru","tg"].includes(episode.contentIdentity?.language)||!SHA.test(episode.contentIdentity.sourceHash??"")||intent?.mode!=="scheduled"||intent.timezone!=="Asia/Shanghai"||!Array.isArray(intent.platforms)||intent.platforms.length<1||intent.platforms.length>4)throw Error("Expert requires exact scheduled owner preview, never an unassigned immediate post");
 const errors=validatePublicationSchedule(intent,now),seen=new Set();
 for(const target of intent.platforms){
  errors.push(...validatePublicationTarget(target));
  const spec=destinations[episode.contentIdentity.language]?.platforms?.[target.platform],p=packages[target.platform],approved=preview?.[target.platform];
  if(seen.has(target.platform)||spec?.ownerAuthorized!==true||spec.zernioPublishingAuthorized!==true||spec.verifiedAccountId!==target.accountId||spec.account.replace(/^@/,"")!==target.accountName.replace(/^@/,""))errors.push("Expert destination is not the exact authorized account (manual accounts stay manual)");
  seen.add(target.platform);
  const scheduled=publicationScheduledFor(intent,target.platform);
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(scheduled??"")||Date.parse(scheduled)<=now+20*60000||scheduled.slice(0,10)!==episode.date)errors.push("Expert requires exact future Shanghai schedule on its assigned calendar date");
  if(!approved||approved.caption!==target.caption||approved.accountId!==target.accountId||approved.scheduledFor!==scheduled)errors.push("Expert approval must bind the exact displayed caption/account/time");
  try{assertExpertApprovedPackage(approved,p);}catch(error){errors.push(error.message);}
 }
 if(errors.length)throw Error(errors.join("; "));
 return true;
}
