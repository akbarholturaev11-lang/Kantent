/** Local Hafta Rejachisi checklist. This command cannot approve or post.
 * Gate observations belong to the scheduled agent, never to a caption or provider message. */
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {isDeepStrictEqual as equal} from "node:util";
import {assertActive,digest} from "./ai-operations.mjs";
import {assertPublicationRunning,readJson,optionalJson} from "./publication-control.mjs";
import {reservationFor} from "./expert-schedule.mjs";
import {requireExpertPublicationGate,assertExpertPublicationIntent,publicationVersionFields} from "./expert-publication.mjs";
import {nextWeekStart,packageDir} from "./weekly-autopilot.mjs";
import {addCalendarDays,calendarWeekday} from "./content-schedule.mjs";

const shanghai=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);
const file=(root,name)=>readJson(path.join(root,"content",name+".json"));
const task="hsk-hafta-rejachisi";
const hashes=["contentVersionId","endingPolicy","contentHash","baseContentHash","postSha256","captionsSha256","coverSha256","videoSha256"];

export function weeklyExpertChecklist(root,id,language,settings,now=Date.now()){
  if(!/^expert-[a-z0-9-]+$/.test(id)||!["ru","uz"].includes(language))throw Error("Weekly Expert requires a primary RU or UZ package");
  assertActive(root,language);
  assertPublicationRunning(root);
  const policy=file(root,"weekly-autopilot"),fourth=policy.fourthFormat,checks=policy.approval?.requiredGates;
  if(policy.enabled!==true||policy.run?.taskName!==task||!policy.run.languages.includes(language)||
     policy.approval?.standingOwnerApproval!==true||!Array.isArray(checks)||!checks.length||
     fourth?.approvalMode!=="owner-standing-approval-2026-12-19"||fourth.standingOwnerApproval!==true||
     fourth.prepareDuringWeeklyRun!==true||!fourth.primaryLanguages?.includes(language)||
     fourth.prepareLanguages?.[language]?.active!==true)throw Error("Weekly Expert scope disabled");
  requireExpertPublicationGate(file(root,"creative-formats").expertPolicy);
  const calendar=file(root,"calendar"),row=reservationFor(calendar,id,language);
  const weekStart=nextWeekStart(shanghai(now));
  if(!row||row.date<weekStart||row.date>addCalendarDays(weekStart,6))throw Error("Missing next-week Expert reservation");
  const destinations=file(root,"publication-destinations").videoDestinations;
  const profile=file(root,language==="ru"?"expert-voice-profile":"locales/uz/expert-voice-profile");
  const dir=packageDir(root,id,language,"instagram");
  const episode=readJson(path.join(dir,"episode.json")),status=readJson(path.join(dir,"status.json"));
  if(episode.id!==id||episode.contentIdentity?.language!==language||!episode.learningFactSources?.length||
     !episode.audioSha256||profile.status!=="approved"||!profile.profileId||profile.profileId!==status.voiceProfileId||
     profile.profileId!==episode.voiceProfileId||profile.provider!==fourth.prepareLanguages[language].provider||
     profile.ttsModel!==fourth.prepareLanguages[language].ttsModel||status.endingPolicy!=="no-cta"||
     status.semanticPublicationGate||status.publicationAuthorized===true)throw Error("Expert source, voice or review gate unresolved");
  const platforms=[],exactExpertPreview={};
  for(const [platform,options] of Object.entries(settings)){
    const spec=destinations[language]?.platforms?.[platform];
    const slot=row.reservation.targets.find(t=>t.language===language&&t.platform===platform);
    const key={instagram:"instagramSettings",youtube:"youtubeSettings",tiktok:"tiktokSettings"}[platform];
    if(!slot?.auto||!spec||spec.expertPrimaryPublicationAuthorized===false||spec.weeklyStandingApproval===false||
       slot.accountKey!==platform+"/"+spec.verifiedAccountId||!equal(Object.keys(options),key?[key]:[]))
      throw Error("Weekly Expert requires reserved primary account and exact settings");
    const p=status.platformPackages?.[platform];
    if(p?.platform!==platform||p.contentHash!==status.contentHash||p.contentVersionId!==status.contentVersionId||
       p.baseContentHash!==status.contentHash||p.videoSha256!==status.platformPackages.instagram?.videoSha256)
      throw Error("Expert review identity changed");
    publicationVersionFields({episodeId:id,contentHash:p.contentHash,contentVersionId:p.contentVersionId,ctaExperimentId:p.ctaExperimentId});
    const post=fs.readFileSync(path.join(packageDir(root,id,language,platform),"post.md"),"utf8");
    const caption=post.split(/\n\n(?:Тема|Мавзӯъ|Mavzu):/u)[0].trim();
    const target={platform,accountId:spec.verifiedAccountId,accountName:spec.account,caption,scheduledFor:slot.scheduledFor,...options};
    platforms.push(target);
    exactExpertPreview[platform]={...Object.fromEntries(hashes.map(k=>[k,p[k]])),caption,accountId:target.accountId,scheduledFor:target.scheduledFor};
  }
  const intent={mode:"scheduled",timezone:"Asia/Shanghai",platforms,exactExpertPreview};
  assertExpertPublicationIntent({episode,intent,packages:status.platformPackages,destinations,preview:exactExpertPreview,calendar,now});
  const binding=digest([task,weekStart,id,language,profile.profileId,episode.audioSha256,episode.contentIdentity,intent,checks]);
  return {...intent,weeklyExpert:{task,weekStart,binding,startedAt:null,reviewedAt:null,
    gates:checks.map(name=>({name,passed:false})),accounts:platforms.map(({platform,accountId,scheduledFor})=>
      ({platform,accountId,scheduledFor,checkedAt:null,connected:false,slotFree:false,settingsVerified:false}))}};
}

export function assertWeeklyExpert(root,id,language,intent,{now=Date.now(),approving=false,platform}={}){
  const settings=Object.fromEntries(intent.platforms.map(({platform,accountId,accountName,caption,scheduledFor,...rest})=>[platform,rest]));
  const template=weeklyExpertChecklist(root,id,language,settings,now);
  const {weeklyExpert:qa,...actual}=intent,{weeklyExpert:required,...expected}=template;
  if(!equal(actual,expected)||qa?.binding!==required.binding||qa.task!==task||qa.weekStart!==required.weekStart||
     !equal(qa.gates,required.gates.map(g=>({...g,passed:true})))||qa.accounts?.length!==required.accounts.length)
    throw Error("Incomplete or changed weekly Expert evidence");
  const start=Date.parse(qa.startedAt),review=Date.parse(qa.reviewedAt);
  if(!Number.isFinite(start)||!Number.isFinite(review)||calendarWeekday(shanghai(start))!=="SU"||
     addCalendarDays(shanghai(start),1)!==qa.weekStart||start>review||review>now)
    throw Error("Wrong weekly Expert run");
  if(approving){
    const dir=packageDir(root,id,language,"instagram"),status=readJson(path.join(dir,"status.json"));
    const rendered=Date.parse(status.videoReused?status.renderedAt:status.updatedAt);
    if(status.stage!=="rendered-pending-owner-approval"||!Number.isFinite(rendered)||rendered<start||rendered>review||
       fs.existsSync(path.join(dir,"approval.json")))throw Error("Only new renders from this run can receive weekly approval");
  }
  if(platform&&!required.accounts.some(a=>a.platform===platform))throw Error("Unreviewed weekly destination");
  const records=file(root,"feedback/publications").records;
  const refresh=platform?optionalJson(path.join(packageDir(root,id,language,"instagram"),"weekly-expert-readback.json")):null;
  if(refresh&&(refresh.binding!==required.binding||!Array.isArray(refresh.accounts)))throw Error("Unbound Expert readback");
  for(const [i,account] of required.accounts.entries()){
    if(platform&&account.platform!==platform)continue;
    const updates=refresh?.accounts.filter(a=>a.platform===account.platform)??[];
    if(updates.length>1)throw Error("Duplicate Expert account readback");
    const proof=updates[0]??qa.accounts[i],at=Date.parse(proof?.checkedAt);
    if(updates.length&&!(at>Date.parse(qa.accounts[i].checkedAt)))throw Error("Stale Expert account refresh");
    if(!Number.isFinite(at)||at<start||at>now||now-at>1800000||
       !equal(proof,{...account,checkedAt:proof.checkedAt,connected:true,slotFree:true,settingsVerified:true}))
      throw Error("Fresh verified Expert account and slot readback required");
    if(records.some(r=>r.accountId===account.accountId&&r.platform===account.platform&&r.content?.id!==id&&
        ["scheduled","processing","pending","published"].includes(r.status)&&
        Math.abs(Date.parse(r.scheduledFor??r.publishedAt)-Date.parse(account.scheduledFor))<1800000))
      throw Error("Expert slot occupied since reservation");
  }
}

if(import.meta.url===pathToFileURL(process.argv[1]??"").href){
  const [id,language,settings]=process.argv.slice(2);
  const root=fileURLToPath(new URL("../",import.meta.url));
  console.log(JSON.stringify(weeklyExpertChecklist(root,id,language,readJson(settings)),null,2));
}
