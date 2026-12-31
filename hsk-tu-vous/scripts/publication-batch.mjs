/** One local video publication entry point. Creative QA and consent are still
 * required; all provider operations use the existing guarded local publisher. */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {packageDir,postJson,reviewedCoverIdentity,sharedWeeklyApprovalIntent,nextWeekStart} from "./weekly-autopilot.mjs";
import {addCalendarDays} from "./content-schedule.mjs";
import {publicationScheduledFor,validatePublicationTarget} from "./publication-policy.mjs";
import {assertWeeklyExpert} from "./weekly-expert.mjs";
import {expertDuplicateApprovalFilename} from "./expert-publication.mjs";
import {runLocalPublication,reconcileLocalPublication} from "./codex-local-video-publish.mjs";
import {assertFinalMediaFaceReview} from "./studio/face-review-policy.mjs";
import {atomicJson,readJson,optionalJson,batchFile,isPublicationPaused,assertPublicationRunning,pausePublication,resumePublication,withPublicationLock,PublicationPaused} from "./publication-control.mjs";

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const hashFile=file=>sha(fs.readFileSync(file));
const validHash=x=>/^[a-f0-9]{64}$/.test(x??"");
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const config=(root,file)=>readJson(path.join(root,"content",file));
const key=t=>[t.id,t.language,t.platform,t.accountId].join("/");
const currentRoute=(root,t)=>{
  const c=config(root,"publication-destinations.json");
  const spec=t.secondary?c.expertDuplicateDestinations?.platforms?.[t.platform]:c.videoDestinations?.[t.language]?.platforms?.[t.platform];
  if(t.secondary&&(c.expertDuplicateDestinations?.language!==t.language||!t.id.startsWith("expert-")))throw Error("Invalid Expert secondary route");
  if(!spec||spec.ownerAuthorized!==true||spec.zernioPublishingAuthorized!==true||spec.verifiedAccountId!==t.accountId)throw Error("Exact destination no longer authorized");
  return spec;
};
function registered(root,t){
  const dir=packageDir(root,t.id,t.language,"instagram"),status=readJson(path.join(dir,"status.json")),p=status.platformPackages?.[t.platform];
  if(!p||p.platform!==t.platform||!validHash(p.videoSha256)||!validHash(p.coverSha256)||!validHash(p.contentHash))throw Error("Missing exact rendered package");
  const episode=readJson(path.join(dir,"episode.json"));
  if(episode.id!==t.id||episode.contentIdentity?.language!==t.language)throw Error("Review identity changed");
  const postFile=path.resolve(dir,p.post??"");
  if(!postFile.startsWith(dir+path.sep))throw Error("Invalid post preview path");
  const postSha256=hashFile(postFile);
  if(p.postSha256&&p.postSha256!==postSha256)throw Error("Post preview changed");
  const faceReview=p.faceReview??status.faceReview;
  const externalFootage=episode.externalFootage===true||p.externalFootage===true;
  if(faceReview!==undefined||externalFootage){
    assertFinalMediaFaceReview({videoSha256:p.videoSha256,coverSha256:p.coverSha256,faceReview,requireMovingTrack:externalFootage});
  }
  return {dir,p,status,episode,identity:{videoSha256:p.videoSha256,coverSha256:p.coverSha256,postSha256,contentHash:p.contentHash}};
}
function approvedDetails(intent,target,cover){
  const errors=validatePublicationTarget(target);
  if(errors.length)throw Error(errors.join("; "));
  if(!["scheduled","now"].includes(intent.mode)||intent.timezone!=="Asia/Shanghai")throw Error("Exact approval mode/timezone is invalid");
  const settings=target.platform==="instagram"?target.instagramSettings:target.platform==="youtube"?target.youtubeSettings:target.platform==="tiktok"?{tiktokSettings:target.tiktokSettings}:{};
  return {content:target.caption,...settings,...cover,...(intent.mode==="scheduled"?{scheduledFor:publicationScheduledFor(intent,target.platform)}:{})};
}
function manualTask(root,id,language,file,target,secondary=false,now=Date.now()){
  const a=readJson(file),intent=a.publicationIntent;
  if(a.state!=="approved-for-zernio-publishing"||a.episodeId!==id||!intent||!Number.isFinite(Date.parse(a.approvedAt)))throw Error("No exact saved owner approval");
  if(a.authority==="weekly-expert"||Object.hasOwn(intent,"weeklyExpert")){
    if(secondary||a.authority!=="weekly-expert")throw Error("Invalid weekly Expert approval");
    assertWeeklyExpert(root,id,language,intent,{now,platform:target.platform});
  }
  const t={id,language,platform:target.platform,accountId:target.accountId,secondary,mode:intent.mode,approvalFile:path.relative(root,file),approvalSha256:hashFile(file)};
  const spec=currentRoute(root,t);
  if(String(target.accountName).replace(/^@/,"").toLowerCase()!==String(spec.account).replace(/^@/,"").toLowerCase())throw Error("Approved account name changed");
  const {p,identity,status}=registered(root,t),approved=a.platformPackages?.[t.platform];
  if(a.contentHash!==status.contentHash)throw Error("Saved approval is for a different base review");
  if(!approved||["videoSha256","coverSha256","contentHash"].some(k=>approved[k]!==p[k])||(approved.postSha256&&approved.postSha256!==identity.postSha256))throw Error("Approved media no longer matches review");
  return {...t,identity,post:approvedDetails(intent,target,reviewedCoverIdentity(root,id,language,t.platform))};
}
function selectManual(root,id,language,secondary,now){
  const dir=packageDir(root,id,language,"instagram"),tasks=[],errors=[];
  const add=(file,target)=>{try{tasks.push(manualTask(root,id,language,file,target,secondary,now));}catch(e){errors.push({target:id+"/"+language+"/"+target.platform,status:"blocked",error:String(e.message).slice(0,300)});}};
  if(!secondary){
    const file=path.join(dir,"approval.json"),a=readJson(file);
    if(!Array.isArray(a.publicationIntent?.platforms)||!a.publicationIntent.platforms.length)throw Error("No approved targets");
    for(const t of a.publicationIntent.platforms)add(file,t);
    return {tasks,errors};
  }
  const c=config(root,"publication-destinations.json").expertDuplicateDestinations;
  if(c?.language!==language||!id.startsWith("expert-"))throw Error("Not an Expert secondary selection");
  const status=readJson(path.join(dir,"status.json"));
  for(const [platform,spec] of Object.entries(c.platforms??{})){
    const version=status.platformPackages?.[platform]?.contentVersionId;
    if(!version)continue;
    const file=path.join(dir,"approvals",expertDuplicateApprovalFilename(version,platform,spec.verifiedAccountId));
    const a=optionalJson(file);
    if(!a)continue;
    const target=a.publicationIntent?.platforms?.find(t=>t.platform===platform&&t.accountId===spec.verifiedAccountId);
    if(!target)throw Error("Invalid saved Expert secondary approval");
    add(file,target);
  }
  if(!tasks.length&&!errors.length)throw Error("No exact Expert secondary approval");
  return {tasks,errors};
}
function weeklyTasks(root,date,language,now){
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  const start=nextWeekStart(today);
  if(date<start||date>addCalendarDays(start,6))throw Error("Standing approval is only for the next complete Monday–Sunday week");
  const items=config(root,"calendar.json").items.filter(x=>x.date===date);
  if(items.length!==1||items[0].id.startsWith("expert-"))throw Error("Expected one primary calendar item");
  const id=items[0].id,policy=config(root,"weekly-autopilot.json");
  if(!policy.enabled||!policy.approval?.standingOwnerApproval)throw Error("Weekly standing approval disabled");
  const routes=config(root,"publication-destinations.json").videoDestinations?.[language]?.platforms??{};
  const tasks=[],errors=[];
  for(const [platform,spec] of Object.entries(routes)){
    if(!spec.ownerAuthorized||!spec.zernioPublishingAuthorized||spec.weeklyStandingApproval===false)continue;
    try{
      const t={id,language,platform,accountId:spec.verifiedAccountId,mode:"scheduled",date,weekly:true};
      const {p,identity}=registered(root,t);
      tasks.push({...t,identity,post:postJson({root,date,language,platform}),shared:p.sharedMediaOwner==="instagram"});
    }catch(e){errors.push({target:id+"/"+language+"/"+platform,status:"blocked",error:String(e.message).slice(0,300)});}
  }
  return {tasks,errors};
}
const allowedLanguages=(root,mode)=>{
  const langs=config(root,"languages.json");
  const defaults=langs.defaultProductionLanguages??[];
  const base=Object.keys(langs.languages??{});
  if(mode==="weekly-qa-passed"){
    const autopilot=optionalJson(path.join(root,"content","weekly-autopilot.json"));
    const configured=Array.isArray(autopilot?.run?.languages)&&autopilot.run.languages.length?autopilot.run.languages:defaults;
    return [...new Set([...defaults,...configured])];
  }
  return [...new Set([...defaults,...base])];
};
export function buildBatch(root,mode,selections,now=new Date()){
  if(!["approved","secondary","weekly-qa-passed"].includes(mode)||!selections.length)throw Error("Use publish approved ID:lang ... or publish weekly-qa-passed DATE:lang ... (Expert secondary: publish secondary ID:lang).");
  const languages=allowedLanguages(root,mode);
  const tasks=[],errors=[],keys=new Set();
  for(const input of selections){
    const [id,language,...extra]=input.split(":");
    if(extra.length||!languages.includes(language)||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id??"")))throw Error("Invalid selection: "+input);
    try{
      const part=mode==="weekly-qa-passed"?weeklyTasks(root,id,language,now):selectManual(root,id,language,mode==="secondary",now.getTime());
      errors.push(...part.errors);
      for(const t of part.tasks)if(!keys.has(key(t))){keys.add(key(t));tasks.push(t);}
    }catch(e){errors.push({target:input,status:"blocked",error:String(e.message).slice(0,300)});}
  }
  return {schemaVersion:1,tasks,errors};
}
/** Never treat a create response, pending record or an old different hash as
 * success. Existing verified records are the only skip evidence. */
export function priorOutcome(records,t){
  const matching=records.filter(r=>r.content?.id===t.id&&r.content?.language===t.language&&r.platform===t.platform&&r.accountId===t.accountId);
  if(!matching.length)return null;
  const r=matching[0];
  if(matching.length===1&&r.videoSha256===t.identity.videoSha256&&r.coverSha256===t.identity.coverSha256&&
     r.postPreviewSha256===t.identity.postSha256&&/^[a-f0-9]{24}$/.test(r.zernioPostId??"")&&
     ["Zernio GET /v1/posts/{id}","Zernio posts_get"].includes(r.source?.endpoint??r.resultVerifiedBy)&&Number.isFinite(Date.parse(r.verifiedAt))&&["scheduled","published"].includes(r.status)&&
     (t.mode==="scheduled"?Date.parse(r.scheduledFor)===Date.parse(t.post.scheduledFor):!r.scheduledFor&&r.status==="published"))
    return {status:r.status,postId:r.zernioPostId,skipped:true};
  throw Error("Existing publication history requires reconciliation; never repost");
}
function priorAttempt(dir,t){
  const names=fs.readdirSync(dir).filter(n=>/^codex-local-publication-[a-f0-9]{24}\.json$/.test(n));
  const matches=names.map(n=>readJson(path.join(dir,n))).filter(r=>r.episodeId===t.id&&r.language===t.language&&r.platform===t.platform&&r.accountId===t.accountId);
  const uncertain=matches.filter(r=>["post-dispatched-needs-reconciliation","post-created-awaiting-verification","published","scheduled","processing","partial","pending_approval"].includes(r.status));
  if(!uncertain.length)return null;
  if(uncertain.length===1&&uncertain[0].status==="post-dispatched-needs-reconciliation"&&uncertain[0].videoSha256===t.identity.videoSha256&&uncertain[0].postSha256===t.identity.postSha256&&uncertain[0].coverSha256===t.identity.coverSha256)return uncertain[0].requestId;
  throw Error("Existing local attempt needs reconciliation; do not repost");
}
function ensureSharedApproval(root,t,dir,p){
  if(!t.weekly||!t.shared)return;
  const archived=path.join(dir,"approvals",p.ctaExperimentId+".json");
  if(optionalJson(archived))return; // Existing local publisher validates the exact archive.
  if(optionalJson(path.join(dir,"approval.json")))throw Error("Existing approval must not be overwritten");
  const intent=sharedWeeklyApprovalIntent({root,date:t.date,language:t.language}).publicationIntent;
  assertPublicationRunning(root);
  execFileSync(process.execPath,[path.join(root,"scripts/approve-package.mjs"),t.id,JSON.stringify(intent)],{cwd:root,env:{...process.env,HSK_CONTENT_LANGUAGE:t.language},stdio:"pipe"});
}
import {assertActive} from "./ai-operations.mjs";
export async function dispatch(root,t,{publish=runLocalPublication,reconcilePublish=reconcileLocalPublication,now=Date.now()}={}){
  assertActive(root,t.language);
  const allowed=allowedLanguages(root,t.weekly?"weekly-qa-passed":"approved");
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t.id??"")||!allowed.includes(t.language))throw Error("Invalid saved target");
  const spec=currentRoute(root,t),{dir,p,identity}=registered(root,t);
  if(!same(identity,t.identity))throw Error("Saved batch no longer matches exact reviewed media");
  if(t.weekly){
    const items=config(root,"calendar.json").items.filter(x=>x.date===t.date);
    if(t.mode!=="scheduled"||t.secondary||t.id.startsWith("expert-")||t.shared!==(p.sharedMediaOwner==="instagram")||items.length!==1||items[0].id!==t.id||spec.weeklyStandingApproval===false||!same(postJson({root,date:t.date,language:t.language,platform:t.platform}),t.post))throw Error("Weekly approval/schedule changed");
  }else{
    const approval=path.resolve(root,t.approvalFile??"");
    if(!approval.startsWith(dir+path.sep)||hashFile(approval)!==t.approvalSha256)throw Error("Saved exact approval changed; approve and publish again");
    const a=readJson(approval),target=a.publicationIntent?.platforms?.find(x=>x.platform===t.platform&&x.accountId===t.accountId);
    if(!target||!same(manualTask(root,t.id,t.language,approval,target,Boolean(t.secondary),now),t))throw Error("Saved dispatch differs from the actual approved target");
  }
  const ledger=config(root,"feedback/publications.json");
  if(ledger.schemaVersion!==1||!Array.isArray(ledger.records))throw Error("Invalid publication ledger");
  const done=priorOutcome(ledger.records,t);
  if(done)return done;
  // Older invocations may have left a receipt or an ambiguous attempt in a separate platform folder.
  const oldDir=packageDir(root,t.id,t.language,t.platform);
  for(const folder of new Set([dir,oldDir])){
    const local=optionalJson(path.join(folder,"publications.json"));
    if(local){
      if(local.schemaVersion!==1||!Array.isArray(local.records)||local.records.some(r=>!Array.isArray(r.platforms)))throw Error("Invalid local publication ledger");
      const prior=priorOutcome(local.records.flatMap(r=>r.platforms.map(p=>({...p,content:p.contentIdentity}))),t);
      if(prior)return prior;
    }
    if(folder!==dir&&fs.existsSync(folder)&&priorAttempt(folder,t))throw Error("Existing separate-platform dispatch needs read-only reconciliation; never repost");
  }
  const reconcile=priorAttempt(dir,t);
  if(!reconcile)ensureSharedApproval(root,t,dir,p);
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"hsk-publication-"));
  try{
    const file=path.join(tmp,"post.json");atomicJson(file,t.post);
    const opts={"review-dir":dir,language:t.language,platform:t.platform,"account-id":t.accountId,"approved-post-json":file,mode:t.mode,confirmation:t.mode==="scheduled"?"APPROVE_EXACT_VIDEO_AND_SCHEDULE":"APPROVE_EXACT_VIDEO_AND_PUBLISH_NOW",...(reconcile?{reconcile}:{})};
    const receipt=reconcile?await reconcilePublish(opts,{log:()=>{}}):await publish(opts,{log:()=>{}});
    return {status:receipt.state,postId:receipt.zernioPostId??receipt.postId};
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
export async function runBatch(root,batch,execute=dispatch){
  if(batch?.schemaVersion!==1||!Array.isArray(batch.tasks)||!Array.isArray(batch.errors))throw Error("Invalid saved publication batch");
  const results=[...batch.errors];
  for(const t of batch.tasks){
    if(isPublicationPaused(root)){results.push({target:key(t),status:"paused"});continue;}
    try{results.push({target:key(t),...await execute(root,t)});}
    catch(e){results.push({target:key(t),status:e instanceof PublicationPaused?"paused":"blocked",error:String(e.message).slice(0,300)});}
  }
  return results;
}
function report(root,results){
  // Detailed receipt references for the existing weekly report; publication history remains the existing ledger.
  const file=path.join(root,"review",".publication-batch-result.json");
  atomicJson(file,{results});
  const counts={};for(const r of results)counts[r.status]=(counts[r.status]??0)+1;
  console.log(JSON.stringify({counts,blockers:results.filter(r=>!["published","scheduled","paused"].includes(r.status)),detailFile:path.relative(root,file)},null,2));
  if(results.some(r=>!["published","scheduled","paused"].includes(r.status)))process.exitCode=1;
}
async function main(){
  const [command,mode,...selections]=process.argv.slice(2);
  if(command==="pause"&&!mode){pausePublication(ROOT);console.log("Paused: new local video dispatches stop. Already scheduled Zernio posts are unchanged.");return;}
  if(command==="resume"&&!mode){
    await withPublicationLock(ROOT,async()=>{
      const saved=optionalJson(batchFile(ROOT));resumePublication(ROOT);
      if(saved)report(ROOT,await runBatch(ROOT,saved));
      else console.log("Resumed: no saved batch.");
    },{recover:true});return;
  }
  if(command!=="publish")throw Error("Use publish, pause or resume.");
  await withPublicationLock(ROOT,async()=>{
    assertPublicationRunning(ROOT);
    const batch=buildBatch(ROOT,mode,selections);atomicJson(batchFile(ROOT),batch);
    report(ROOT,await runBatch(ROOT,batch));
  });
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error("PUBLICATION_BLOCKED: "+String(e.message).slice(0,500));process.exitCode=1;});
