import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
import {buildBatch,dispatch,priorOutcome,runBatch} from "./publication-batch.mjs";
import {atomicJson,batchFile,readJson,isPublicationPaused,pausePublication,resumePublication,assertPublicationRunning,withPublicationLock} from "./publication-control.mjs";

const hash=b=>createHash("sha256").update(b).digest("hex");
const id="series-test",ig="a".repeat(24),yt="b".repeat(24),when="2026-12-08T21:00:00+08:00";
const fakeCover=Buffer.from([255,216,255,192,0,17,8,7,128,4,56,3,1,17,0,2,17,0,3,17,0,255,217]);
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"hsk-publish-test-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const write=(name,value)=>atomicJson(path.join(root,name),value);
  write("content/languages.json",{defaultProductionLanguages:["ru","tg"]});
  const routes={instagram:{account:"@ru",ownerAuthorized:true,zernioPublishingAuthorized:true,verifiedAccountId:ig},
    youtube:{account:"@ru-youtube",ownerAuthorized:true,zernioPublishingAuthorized:true,verifiedAccountId:yt}};
  write("content/publication-destinations.json",{videoDestinations:{ru:{platforms:routes},tg:{platforms:{}}}});
  write("content/calendar.json",{items:[{id,date:"2026-12-08",contentType:"series-part"}]});
  write("content/weekly-autopilot.json",{enabled:true,approval:{standingOwnerApproval:true},publishTimes:{default:{ru:{localTime:"16:00",timezone:"Europe/Moscow"}}}});
  write("content/feedback/publications.json",{schemaVersion:1,records:[]});
  const dir=path.join(root,"review",id),episode={id,kind:"series-part",title:"Series",contentIdentity:{id,language:"ru"}};
  const packages={};
  for(const platform of ["instagram","youtube"]){
    const folder=platform==="instagram"?dir:path.join(dir,platform);
    fs.mkdirSync(folder,{recursive:true});
    const post=path.join(folder,"post.md");
    fs.writeFileSync(post,"Exact preview\n\nТема: test");
    fs.writeFileSync(path.join(folder,"cover.jpg"),fakeCover);
    atomicJson(path.join(folder,"episode.json"),episode);
    packages[platform]={platform,post,contentHash:"c".repeat(64),videoSha256:"d".repeat(64),coverSha256:hash(fakeCover),postSha256:hash(fs.readFileSync(post))};
  }
  write("review/"+id+"/status.json",{stage:"owner-approved-for-zernio-publishing",contentHash:"c".repeat(64),platformPackages:packages});
  const intent={mode:"scheduled",timezone:"Asia/Shanghai",platforms:[
    {platform:"instagram",accountId:ig,accountName:"@ru",caption:"Exact preview",scheduledFor:when,instagramSettings:{shareToFeed:true,isAiGenerated:true}},
    {platform:"youtube",accountId:yt,accountName:"@ru-youtube",caption:"Exact preview",scheduledFor:when,youtubeSettings:{title:"Series",visibility:"public",madeForKids:false,containsSyntheticMedia:true}}
  ]};
  write("review/"+id+"/approval.json",{state:"approved-for-zernio-publishing",episodeId:id,approvedAt:"2026-12-06T05:00:00Z",contentHash:"c".repeat(64),platformPackages:packages,publicationIntent:intent});
  return {root,dir,write,packages,routes,intent};
}
const record=t=>({content:{id:t.id,language:t.language},platform:t.platform,accountId:t.accountId,videoSha256:t.identity.videoSha256,coverSha256:t.identity.coverSha256,postPreviewSha256:t.identity.postSha256,source:{endpoint:"Zernio GET /v1/posts/{id}"},verifiedAt:"2026-12-06T05:15:00Z",status:"scheduled",scheduledFor:t.post.scheduledFor,zernioPostId:"e".repeat(24)});

test("grouped exact owner approval produces only its approved targets, without API calls",t=>{
  const {root}=fixture(t);
  const b=buildBatch(root,"approved",[id+":ru",id+":ru"]);
  assert.equal(b.errors.length,0);
  assert.equal(b.tasks.length,2);
  assert.equal(b.tasks[0].post.scheduledFor,when);
  assert.equal(b.tasks[1].post.title,"Series");
  assert.equal(b.tasks[1].accountId,yt);
  assert.equal(buildBatch(root,"approved",[id+":tg"]).tasks.length,0);
});
test("weekly batch is limited to next-week QA-passed primary selections and authorized routes",t=>{
  const {root,routes,write}=fixture(t);
  routes.youtube.weeklyStandingApproval=false;
  write("content/publication-destinations.json",{videoDestinations:{ru:{platforms:routes}}});
  const now=new Date("2026-12-06T05:00:00Z");
  const b=buildBatch(root,"weekly-qa-passed",["2026-12-08:ru"],now);
  assert.equal(b.errors.length,0);
  assert.equal(b.tasks.length,1);
  assert.equal(b.tasks[0].post.scheduledFor,when);
  assert.equal(buildBatch(root,"weekly-qa-passed",["2026-12-15:ru"],now).tasks.length,0);
});
test("changed post or approval blocks only that target and cannot be replayed",async t=>{
  const {root,dir}=fixture(t),b=buildBatch(root,"approved",[id+":ru"]);
  let calls=0;
  const publisher=async()=>{calls++;return {state:"scheduled",postId:"e".repeat(24)};};
  await assert.rejects(dispatch(root,{...b.tasks[0],post:{...b.tasks[0].post,scheduledFor:"2026-12-09T21:00:00+08:00"}},{publish:publisher}),/actual approved target/);
  fs.writeFileSync(path.join(dir,"post.md"),"Changed");
  const revised=buildBatch(root,"approved",[id+":ru"]);
  assert.equal(revised.errors.length,1);
  assert.equal(revised.tasks.length,1);
  assert.equal(calls,0);
});
test("verified existing receipt is skipped, ambiguous attempt uses only readback, and distinct target continues",async t=>{
  const {root,dir,write}=fixture(t),b=buildBatch(root,"approved",[id+":ru"]),[one,two]=b.tasks;
  let publishCalls=0,reconcileCalls=0;
  const publish=async()=>{publishCalls++;throw Error("must not create");};
  write("content/feedback/publications.json",{schemaVersion:1,records:[record(one)]});
  assert.equal((await dispatch(root,one,{publish})).skipped,true);
  assert.throws(()=>priorOutcome([record(one)],{...one,identity:{...one.identity,videoSha256:"f".repeat(64)}}),/never repost/);
  const requestId="f".repeat(24);
  atomicJson(path.join(dir,"codex-local-publication-"+requestId+".json"),{requestId,episodeId:id,language:"ru",platform:two.platform,accountId:two.accountId,videoSha256:two.identity.videoSha256,postSha256:two.identity.postSha256,coverSha256:two.identity.coverSha256,status:"post-dispatched-needs-reconciliation"});
  const reconcilePublish=async opts=>{reconcileCalls++;assert.equal(opts.reconcile,requestId);return {state:"scheduled",postId:"9".repeat(24)};};
  assert.equal((await dispatch(root,two,{publish,reconcilePublish})).status,"scheduled");
  assert.equal(publishCalls,0);assert.equal(reconcileCalls,1);
});
test("pause persists; running batch stops at the next target, resume reuses saved exact batch",async t=>{
  const {root}=fixture(t),b=buildBatch(root,"approved",[id+":ru"]);
  atomicJson(batchFile(root),b);
  const called=[];
  const first=await runBatch(root,b,async(_root,item)=>{called.push(item.platform);pausePublication(root);return {status:"scheduled"};});
  assert.deepEqual(called,["instagram"]);
  assert.equal(first[1].status,"paused");
  assert.equal(isPublicationPaused(root),true);
  assert.throws(()=>assertPublicationRunning(root),/paused/);
  resumePublication(root);
  assert.equal(isPublicationPaused(root),false);
  const again=await runBatch(root,readJson(batchFile(root)),async(_root,item)=>item.platform==="instagram"?{status:"scheduled",skipped:true}:{status:"scheduled"});
  assert.equal(again.length,2);assert.equal(again[0].skipped,true);
});
test("local publish lock refuses simultaneous writers, and independent failure does not stop batch",async t=>{
  const {root}=fixture(t),b=buildBatch(root,"approved",[id+":ru"]);
  await withPublicationLock(root,async()=>{
    await assert.rejects(withPublicationLock(root,()=>{}),/already running/);
    await assert.rejects(withPublicationLock(root,()=>{},{recover:true}),/still running/);
    const results=await runBatch(root,b,async(_root,item)=>{if(item.platform==="instagram")throw Error("provider unavailable");return {status:"scheduled"};});
    assert.equal(results[0].status,"blocked");assert.equal(results[1].status,"scheduled");
  });
  await withPublicationLock(root,async()=>{});
});
