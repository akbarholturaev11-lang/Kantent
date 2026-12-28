import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
import {assertWeeklyExpert,weeklyExpertChecklist} from "./weekly-expert.mjs";
import {assertExpertDispatchApproval} from "./expert-publication.mjs";
import {buildBatch,dispatch} from "./publication-batch.mjs";
import {atomicJson,readJson,pausePublication} from "./publication-control.mjs";

const now=Date.parse("2026-12-27T07:00:00Z"),id="expert-weekly-fixture",platform="instagram";
const hash=v=>createHash("sha256").update(v).digest("hex");
const settings={instagram:{instagramSettings:{shareToFeed:true,isAiGenerated:true}}};
const cover=Buffer.from([255,216,255,192,0,17,8,7,128,4,56,3,1,17,0,2,17,0,3,17,0,255,217]);
function setup(t,language="uz"){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"weekly-expert-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir=path.join(root,"review",id,language==="ru"?"":language);
  const content=(key,value)=>atomicJson(path.join(root,"content",key+".json"),value);
  const policy=readJson(new URL("../content/weekly-autopilot.json",import.meta.url));
  content("weekly-autopilot",policy);
  content("languages",{languages:{ru:{},uz:{},tg:{}},defaultProductionLanguages:["ru","tg"]});
  content("feedback/publications",{schemaVersion:1,records:[]});
  content("creative-formats",{expertPolicy:{productionEnabled:true,publicationEnabled:true,renderReviewEnabled:true,voiceReviewEnabled:true}});
  const profile={status:"approved",profileId:"fixture",provider:"openrouter-fish-audio",ttsModel:"fish-audio/s3-pro:free"};
  content(language==="ru"?"expert-voice-profile":"locales/uz/expert-voice-profile",profile);
  const accountId="f".repeat(24),scheduledFor="2026-12-29T16:00:00+08:00";
  const route={ownerAuthorized:true,zernioPublishingAuthorized:true,verifiedAccountId:accountId,account:"@test"};
  const routes={videoDestinations:{[language]:{platforms:{instagram:route}}}};
  content("publication-destinations",routes);
  const slot={language,platform,accountKey:platform+"/"+accountId,auto:true,scheduledFor};
  const reservation={schemaVersion:2,priority:"first-booked",checkedAt:new Date(now).toISOString(),ownerWording:"test",source:"test",targets:[slot]};
  const calendar={items:[],expertQueue:{items:[{id,date:scheduledFor.slice(0,10),status:"reserved",reservation}]}};
  content("calendar",calendar);
  const episode={id,kind:"expert",learningFactSources:["fixture"],voiceProfileId:"fixture",audioSha256:hash("voice"),
    contentIdentity:{type:"expert",id,language,sourceHash:hash("source")}};
  atomicJson(path.join(dir,"episode.json"),episode);
  const post=path.join(dir,"post.md"),caption="Test";
  fs.writeFileSync(post,caption);fs.writeFileSync(path.join(dir,"cover.jpg"),cover);
  const contentHash=hash(id),contentVersionId=id+"-"+contentHash.slice(0,24),endingPolicy="no-cta";
  const p={contentHash,baseContentHash:contentHash,contentVersionId,endingPolicy,platform,post,videoSha256:hash("mp4"),
    captionsSha256:hash("srt"),postSha256:hash(caption),coverSha256:hash(cover)};
  const status={stage:"rendered-pending-owner-approval",updatedAt:"2026-12-27T06:40:00Z",voiceProfileId:"fixture",
    contentHash,contentVersionId,endingPolicy,platformPackages:{instagram:p}};
  atomicJson(path.join(dir,"status.json"),status);
  const intent=weeklyExpertChecklist(root,id,language,settings,now);
  const qa=intent.weeklyExpert;
  assert.ok(qa.gates.length>=7&&qa.gates.every(g=>!g.passed));
  assert.throws(()=>assertWeeklyExpert(root,id,language,intent,{approving:true,now}));
  qa.startedAt="2026-12-27T06:02:00Z";qa.reviewedAt="2026-12-27T06:55:00Z";
  for(const g of qa.gates)g.passed=true;
  Object.assign(qa.accounts[0],{connected:true,slotFree:true,settingsVerified:true,checkedAt:qa.reviewedAt});
  const approval={authority:"weekly-expert",episodeId:id,contentHash,contentVersionId,endingPolicy,state:"approved-for-zernio-publishing",
    publicationIntent:intent,platformPackages:status.platformPackages,approvedAt:new Date(now).toISOString()};
  return {root,dir,intent,approval,content,route,routes,episode,policy,status,p,slot,calendar};
}

for(const language of ["ru","uz"])test("weekly Expert "+language+" uses the exact scheduled primary package through the existing dispatcher",async t=>{
  const {root,dir,intent,approval,episode,status,p,policy,content}=setup(t,language);
  assertWeeklyExpert(root,id,language,intent,{approving:true,now});
  atomicJson(path.join(dir,"approval.json"),approval);
  assert.throws(()=>assertWeeklyExpert(root,id,language,intent,{approving:true,now}),/new renders/);
  const batch=buildBatch(root,"approved",[id+":"+language,id+":"+language],new Date(now));
  assert.deepEqual(batch.errors,[]);assert.equal(batch.tasks.length,1);
  const [task]=batch.tasks;
  let attempts=0;
  const publish=opts=>{
    attempts++;
    const post=readJson(opts["approved-post-json"]);
    assertExpertDispatchApproval({episode,status,storedApproval:approval,platform,current:p,approval:{
      mode:opts.mode,target:{accountId:opts["account-id"]},content:post.content,scheduledFor:post.scheduledFor,
      settings:settings.instagram.instagramSettings,videoSha256:p.videoSha256,postSha256:p.postSha256,coverSha256:p.coverSha256}});
    return {state:"scheduled"};
  };
  await dispatch(root,task,{publish,now});
  await assert.rejects(dispatch(root,{...task,secondary:true},{publish,now}));
  await assert.rejects(dispatch(root,{...task,mode:"now"},{publish,now}));
  await assert.rejects(dispatch(root,task,{publish,now:now+1800000}),/readback/);
  const fresh=now+1800000;
  const refresh={binding:intent.weeklyExpert.binding,accounts:[{...intent.weeklyExpert.accounts[0],checkedAt:new Date(fresh).toISOString()}]};
  atomicJson(path.join(dir,"weekly-expert-readback.json"),refresh);
  assert.equal(buildBatch(root,"approved",[id+":"+language],new Date(fresh)).tasks.length,1);
  refresh.accounts[0].connected=false;
  atomicJson(path.join(dir,"weekly-expert-readback.json"),refresh);
  await assert.rejects(dispatch(root,task,{publish,now:fresh}),/readback/);
  policy.fourthFormat.standingOwnerApproval=false;content("weekly-autopilot",policy);
  await assert.rejects(dispatch(root,task,{publish,now}),/disabled/);
  assert.equal(attempts,1);
});

test("weekly Expert rejects external targets, unresolved gates, stale readback, drift and paused lanes",t=>{
  const {root,dir,status,intent,route,routes,content,slot,calendar}=setup(t);
  atomicJson(path.join(dir,"status.json"),{...status,videoReused:true,renderedAt:"2026-12-20T06:40:00Z"});
  assert.throws(()=>assertWeeklyExpert(root,id,"uz",intent,{now,approving:true}),/new renders/);
  atomicJson(path.join(dir,"status.json"),status);
  const check=x=>assertWeeklyExpert(root,id,"uz",x,{now,approving:true});
  for(const mutate of [
    q=>q.weeklyExpert.task="comment",q=>q.weeklyExpert.startedAt="2026-12-26T06:00:00Z",q=>q.weeklyExpert.gates.pop(),
    q=>q.weeklyExpert.gates[0].passed=false,q=>q.weeklyExpert.accounts[0].slotFree=false,
    q=>q.weeklyExpert.accounts[0].connected=false,q=>q.weeklyExpert.accounts[0].settingsVerified=false,
    q=>q.platforms[0].caption="other",q=>q.platforms[0].instagramSettings.shareToFeed=false,
    q=>q.platforms[0].accountId="b".repeat(24),q=>q.exactExpertPreview.instagram.captionsSha256=hash("other"),
    q=>q.platforms[0].scheduledFor="2026-12-30T16:00:00+08:00",q=>q.mode="now"
  ]){
    const other=structuredClone(intent);mutate(other);assert.throws(()=>check(other));
  }
  assert.throws(()=>weeklyExpertChecklist(root,id,"tg",settings,now));
  assert.throws(()=>weeklyExpertChecklist(root,id,"uz",settings,now+7*86400000),/reservation/);
  route.weeklyStandingApproval=false;content("publication-destinations",routes);assert.throws(()=>check(intent));
  route.weeklyStandingApproval=true;content("publication-destinations",routes);
  content("feedback/publications",{records:[{accountId:route.verifiedAccountId,platform,status:"scheduled",scheduledFor:slot.scheduledFor,content:{id:"other"}}]});
  assert.throws(()=>check(intent),/occupied/);
  content("feedback/publications",{records:[]});
  slot.auto=false;content("calendar",calendar);assert.throws(()=>check(intent));
  slot.auto=true;content("calendar",calendar);
  pausePublication(root);assert.throws(()=>check(intent),/paused/);
});
