/** Pure account-only planning. Existing schedule and approval guards own dispatch. */
import {programTime,programId} from "./studio/professional-program.mjs";
import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {getEpisode,readStatus,PROJECT_ROOT} from "./lib.mjs";
import {requirePlatformPackage} from "./platform-exports.mjs";
import {firstBookedTime} from "./expert-schedule.mjs";
import {assertIndependentExpertSchedule} from "./expert-publication.mjs";

const SHA=/^[a-f0-9]{64}$/;
export function specialExpertCalendar({cfg,evidence,episodeId,date,packages,platforms,records=[],ownerDecision,now=Date.now()}){
 const checked=Date.parse(evidence?.checkedAt);
 if(cfg?.scheduleMode!=="independent"||cfg.language!=="ru"||cfg.contentType!=="expert"||
    !/^expert-[a-z0-9-]+$/.test(episodeId??"")||!/^\d{4}-\d{2}-\d{2}$/.test(date??"")||
    !Array.isArray(cfg.reservations)||!Array.isArray(records)||!Array.isArray(platforms)||!platforms.length||
    new Set(platforms).size!==platforms.length||platforms.some(p=>!["instagram","tiktok"].includes(p))||
    evidence?.complete!==true||!Array.isArray(evidence.records)||!Array.isArray(evidence.accountKeys)||
    !evidence.source?.trim()||!Number.isFinite(checked)||checked>now||now-checked>30*60000)
   throw Error("Special Expert planning requires an exact date, scoped accounts and fresh complete provider readback");
 const existing=[...records,...evidence.records];
 const booked=cfg.reservations.map(r=>({...r,status:"scheduled",content:{id:r.episodeId}}));
 const proposals=platforms.map(platform=>{
  const spec=cfg.platforms?.[platform],p=packages?.[platform],accountId=spec?.verifiedAccountId;
  if(spec?.ownerAuthorized!==true||spec.zernioPublishingAuthorized!==true||!evidence.accountKeys.includes(platform+"/"+accountId)||
     !p||p.endingPolicy!=="no-cta"||!SHA.test(p.videoSha256??"")||!SHA.test(p.contentHash??"")||
     p.contentVersionId!==episodeId+"-"+p.contentHash.slice(0,24)||!p.caption?.trim())throw Error("Special Expert planning requires the canonical account and exact rendered preview");
  if([...existing,...booked].some(r=>r.platform===platform&&r.accountId===accountId&&r.content?.id===episodeId))
    throw Error("Existing Expert special-account dispatch; reconcile, never repost");
  const planned=programTime(cfg,date,episodeId,p.caption);
  const preferred=planned??date+"T"+cfg.preferredShanghaiTime+":00+08:00";
  const scheduledFor=firstBookedTime({calendar:{},records:[...existing,...booked],platform,accountId,contentId:episodeId,preferred,now});
  if(planned&&scheduledFor!==planned)throw Error("Expert program slot unavailable, reconcile first");
  return {episodeId,platform,accountId,account:spec.account,contentVersionId:p.contentVersionId,contentHash:p.contentHash,videoSha256:p.videoSha256,caption:p.caption,scheduledFor};
 });
 if(!ownerDecision)return {publicationAuthorized:false,proposals};
 if(!ownerDecision.wording?.trim()||!Array.isArray(ownerDecision.approved)||ownerDecision.approved.length!==proposals.length||
    proposals.some(p=>!ownerDecision.approved.some(a=>Object.keys(p).every(k=>a[k]===p[k]))))
  throw Error("Special account reservation must match the exact owner-approved preview");
 const next=structuredClone(cfg);
 for(const p of proposals){
  const {caption:_caption,account:_account,...binding}=p;
  next.reservations.push({...binding,captionSha256:createHash("sha256").update(p.caption).digest("hex"),checkedAt:evidence.checkedAt,source:evidence.source,ownerWording:ownerDecision.wording});
  assertIndependentExpertSchedule({...binding,caption:p.caption,language:"ru",mode:"scheduled",records:existing,now},next);
 }
 return {publicationAuthorized:false,proposals,config:next};
}

// A Studio master has no legacy lesson-art draft. Only propose the verified
// master for review. A technical receipt is not a publishable Expert export.
export async function programPreview(input,inspect){
 const {planProduction}=await import("./studio/production-control.mjs");
 const {weekOf}=await import("./studio/cloud/keys.mjs");
 const plan=planProduction({lane:"professional",language:"ru",week:weekOf(input.date),storyId:input.episodeId});
 if(!plan.calendar||plan.calendar.scheduledFor.slice(0,10)!==input.date)throw Error("Wrong program date");
 const receipt=await inspect(plan);
 if(receipt.id!==plan.id||receipt.status!=="technical-review"||receipt.scriptHash!==plan.scriptHash||
    receipt.publication!==false||!SHA.test(receipt.sha256??""))
   throw Error("Studio master not ready for review: "+receipt.status);
 const contentHash=plan.source.slice("story:".length);
 return {contentHash,contentVersionId:input.episodeId+"-"+contentHash.slice(0,24),
   caption:plan.caption,videoSha256:receipt.sha256,endingPolicy:plan.endingPolicy};
}

async function main(){
 const input=JSON.parse(await fs.readFile(process.argv[2],"utf8"));
 const routes=JSON.parse(await fs.readFile(path.join(PROJECT_ROOT,"content/publication-destinations.json"),"utf8"));
 const {records}=JSON.parse(await fs.readFile(path.join(PROJECT_ROOT,"content/feedback/publications.json"),"utf8"));
 const exported=await fs.access(path.join(PROJECT_ROOT,"review",input.episodeId,"episode.json")).then(()=>true,()=>false);
 if(programId(input.episodeId)&&!exported){
  if(input.ownerDecision)throw Error("Private Studio review only. Use a reviewed publishing export for approval");
  const p=await programPreview(input,async plan=>{
   const {inspectProduction}=await import("./studio/cloud/receipt.mjs");
   const {store}=await import("./studio/cloud/factory-store.mjs");
   const grant=(await fs.readFile(path.join(PROJECT_ROOT,"review/server/.transfer"),"utf8")).trim();
   if(!SHA.test(grant))throw Error("Private Studio review grant required");
   return inspectProduction(store(plan.lane,grant),plan);
  });
  const packages=Object.fromEntries(input.platforms.map(platform=>[platform,p]));
  const result=specialExpertCalendar({cfg:routes.expertDuplicateDestinations,evidence:input.evidence,episodeId:input.episodeId,date:input.date,platforms:input.platforms,packages,records});
  console.log(JSON.stringify({...result,stage:"private-review"},null,2));
  return;
 }
 const {episode}=await getEpisode(input.episodeId,{seed:false,requireEditorialReview:true});
 if(episode.kind!=="expert"||episode.languageCode!=="ru-RU")throw Error("Only reviewed RU Expert media is permitted");
 const status=await readStatus(input.episodeId),packages={};
 for(const platform of input.platforms??[]){
  if(!["instagram","tiktok"].includes(platform))throw Error("Only existing Expert special Instagram and TikTok routes are supported");
  const p=await requirePlatformPackage(episode,status,platform);
  const caption=(await fs.readFile(p.post,"utf8")).split(/\n\nТема:/u)[0].trim();
  packages[platform]={...p,caption};
 }
 const result=specialExpertCalendar({cfg:routes.expertDuplicateDestinations,evidence:input.evidence,episodeId:input.episodeId,date:input.date,platforms:input.platforms,ownerDecision:input.ownerDecision,packages,records});
 console.log(JSON.stringify(result,null,2)); // Plan / proposed config only; no writes or posts.
}
if(import.meta.url===pathToFileURL(process.argv[1]??"").href) main().catch(e=>{console.error(e.message);process.exitCode=1;});
