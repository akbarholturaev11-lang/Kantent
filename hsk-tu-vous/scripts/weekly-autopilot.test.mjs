import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import { scheduledFor, nextWeekStart, packageDir, postJson, voiceFallbackReady, sharedWeeklyApprovalIntent, validateRepairDiff, weekPlan } from "./weekly-autopilot.mjs";

test("scheduledFor converts audience local time into the +08:00 calendar zone", () => {
  assert.equal(scheduledFor("2026-11-23", { localTime: "16:00", timezone: "Europe/Moscow" }), "2026-11-23T21:00:00+08:00");
  assert.equal(scheduledFor("2026-11-23", { localTime: "16:00", timezone: "Asia/Dushanbe" }), "2026-11-23T19:00:00+08:00");
  assert.equal(scheduledFor("2026-11-23", { localTime: "23:30", timezone: "Europe/Moscow" }), "2026-11-24T04:30:00+08:00");
});

test("nextWeekStart returns the following Monday, even from a Monday or Sunday", () => {
  assert.equal(nextWeekStart("2026-11-22"), "2026-11-23");
  assert.equal(nextWeekStart("2026-11-23"), "2026-11-30");
  assert.equal(nextWeekStart("2026-11-17"), "2026-11-23");
});

test("packageDir maps language and platform folders", () => {
  assert.equal(packageDir("/r", "x", "ru", "instagram"), path.join("/r", "review", "x"));
  assert.equal(packageDir("/r", "x", "tg", "youtube"), path.join("/r", "review", "x", "tg", "youtube"));
});

test("postJson strips the metadata footer and sets platform settings", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autopilot-"));
  const write = (rel, data) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), typeof data === "string" ? data : JSON.stringify(data)); };
  write("content/calendar.json", { items: [{ id: "ep", date: "2026-11-23", topic: "T" }] });
  write("content/weekly-autopilot.json", { enabled:true,approval:{standingOwnerApproval:true},publishTimes: { default: { tg: { localTime: "16:00", timezone: "Asia/Dushanbe" } } } });
  write("content/publication-destinations.json",{videoDestinations:{tg:{platforms:Object.fromEntries(["youtube","tiktok"].map(p=>[p,{ownerAuthorized:true,zernioPublishingAuthorized:true}]))}}});
  write("review/ep/tg/youtube/post.md", "Caption line\n#hsk\n\nМавзӯъ: meta");
  write("review/ep/tg/youtube/episode.json", { title: "Ю".repeat(150) });
  write("review/ep/tg/tiktok/post.md", "Other\n\nМавзӯъ: x");
  write("review/ep/tg/tiktok/episode.json", {});
  const jpeg = Buffer.from([255,216,255,192,0,11,8,7,128,4,56,1,1,17,0,255,217]);
  for (const p of ["youtube","tiktok"]) fs.writeFileSync(path.join(root,"review/ep/tg",p,"cover.jpg"),jpeg);
  const coverSha256=createHash("sha256").update(jpeg).digest("hex");
  write("review/ep/tg/status.json",{platformPackages:Object.fromEntries(["youtube","tiktok"].map(platform=>[platform,{platform,coverSha256}]))});
  const yt = postJson({ root, date: "2026-11-23", language: "tg", platform: "youtube" });
  assert.equal(yt.coverBytes,jpeg.length); assert.match(yt.coverSha256,/^[a-f0-9]{64}$/);
  assert.equal(yt.content, "Caption line\n#hsk");
  assert.equal(yt.title.length, 100);
  assert.equal(yt.containsSyntheticMedia, true);
  assert.equal(yt.scheduledFor, "2026-11-23T19:00:00+08:00");
  const tt = postJson({ root, date: "2026-11-23", language: "tg", platform: "tiktok" });
  assert.equal(tt.tiktokSettings.video_made_with_ai, true);
  fs.writeFileSync(path.join(root,"review/ep/tg/tiktok/cover.jpg"),Buffer.concat([jpeg.subarray(0,-2),Buffer.from([0,255,217])]));
  assert.throws(()=>postJson({root,date:"2026-11-23",language:"tg",platform:"tiktok"}),/exact approved JPEG/);
  fs.rmSync(path.join(root,"review/ep/tg/status.json"));
  assert.throws(()=>postJson({root,date:"2026-11-23",language:"tg",platform:"youtube"}),/ENOENT/);
  assert.throws(() => postJson({ root, date: "2026-11-24", language: "tg", platform: "tiktok" }), /no calendar item/);
});

test("voiceFallbackReady reads flag and key presence from env or .env.local", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autopilot-env-"));
  assert.deepEqual(voiceFallbackReady(root, {}), { fallbackEnabled: false, openRouterKey: false });
  fs.writeFileSync(path.join(root, ".env.local"), "HSK_AI_OPENROUTER_FALLBACK_ENABLED=true\nOPENROUTER_API_KEY=x\n");
  assert.deepEqual(voiceFallbackReady(root, {}), { fallbackEnabled: true, openRouterKey: true });
  assert.deepEqual(voiceFallbackReady(fs.mkdtempSync(path.join(os.tmpdir(), "e-")), { HSK_AI_OPENROUTER_FALLBACK_ENABLED: "false", OPENROUTER_API_KEY: "k" }),
    { fallbackEnabled: false, openRouterKey: true });
});

test("packageDir maps an advertisement to review/promos/<id>/<lang>", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autopilot-promo-"));
  fs.mkdirSync(path.join(root, "review", "promos", "ad-x", "ru"), { recursive: true });
  assert.equal(packageDir(root, "ad-x", "ru", "instagram"), path.join(root, "review", "promos", "ad-x", "ru"));
  assert.equal(packageDir(root, "ad-x", "tg", "youtube"), path.join(root, "review", "promos", "ad-x", "tg", "youtube"));
});

test("weekly technical repair requires a narrow source, paired regression and experience evidence", () => {
  const source = "hsk-tu-vous/scripts/render-sfx-step.mjs";
  const evidence = "hsk-tu-vous/docs/audits/WORK_CONTEXT.md";
  const valid = [{status:"M",file:source},{status:"M",file:source.replace(".mjs",".test.mjs")},{status:"M",file:evidence}];
  assert.deepEqual(validateRepairDiff(valid), []);
  assert.match(validateRepairDiff(valid.slice(0,1)).join(" "), /Missing targeted regression/);
  assert.match(validateRepairDiff(valid.slice(0,2)).join(" "), /Missing shared experience/);
  assert.match(validateRepairDiff([]).join(" "), /No repair diff/);
  for (const file of ["hsk-tu-vous/content/voice-profile.json","hsk-tu-vous/content/cta-lab.json","hsk-tu-vous/content/weekly-autopilot.json","hsk-tu-vous/scripts/weekly-autopilot.mjs",".github/workflows/ci.yml","hsk-tu-vous/src/EpisodeComposition.tsx","hsk-tu-vous/content/publication-destinations.json","hsk-tu-vous/scripts/generate-voice-gemini.mjs"]) {
    assert.match(validateRepairDiff([...valid,{status:"M",file}]).join(" "), /Owner approval required/);
  }
  assert.match(validateRepairDiff([...valid,{status:"D",file:"hsk-tu-vous/scripts/voice-checkpoint.mjs"}]).join(" "), /Owner approval required/);
  assert.match(validateRepairDiff([...valid,{status:"R100",file:source}]).join(" "), /Owner approval required/);
});

test("owner-enabled RU Facebook and Threads reuse the primary weekly schedule; unapproved routes fail closed",()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"autopilot-new-accounts-"));
 try{
  const write=(rel,data)=>{const file=path.join(root,rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof data==="string"||Buffer.isBuffer(data)?data:JSON.stringify(data));};
  const real=JSON.parse(fs.readFileSync(new URL("../content/publication-destinations.json",import.meta.url),"utf8"));
  write("content/publication-destinations.json",real);
  write("content/calendar.json",{items:[{id:"ep",date:"2026-12-07",topic:"Fixture",contentType:"advertisement"}]});
  write("content/weekly-autopilot.json",{enabled:true,approval:{standingOwnerApproval:true},publishTimes:{default:{ru:{localTime:"16:00",timezone:"Europe/Moscow"}}}});
  const jpeg=Buffer.from([255,216,255,192,0,11,8,7,128,4,56,1,1,17,0,255,217]),coverSha256=createHash("sha256").update(jpeg).digest("hex");
  write("review/ep/status.json",{platformPackages:Object.fromEntries(["facebook","threads"].map(platform=>[platform,{platform,coverSha256}]))});
  for(const platform of ["facebook","threads"]){
   assert.equal(real.videoDestinations.ru.platforms[platform].weeklyStandingApproval,true);
   const dir="review/ep/"+platform+"/";
   write(dir+"post.md","Caption\\n\\nТема: fixture".replaceAll("\\n","\n"));write(dir+"episode.json",{title:"Fixture"});write(dir+"cover.jpg",jpeg);
   const body=postJson({root,date:"2026-12-07",language:"ru",platform});
   assert.equal(body.content,"Caption");assert.equal(body.scheduledFor,"2026-12-07T21:00:00+08:00");assert.equal(body.coverSha256,coverSha256);
   const blocked=structuredClone(real);blocked.videoDestinations.ru.platforms[platform].weeklyStandingApproval=false;
   write("content/publication-destinations.json",blocked);
   assert.throws(()=>postJson({root,date:"2026-12-07",language:"ru",platform}),/not covered by weekly standing approval/);
   write("content/publication-destinations.json",real);
  }
  assert.throws(()=>postJson({root,date:"2026-12-07",language:"tg",platform:"threads"}),/not covered by weekly standing approval/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test("existing weekly plan proposes only a delayed identical RU Expert duplicate",async()=>{
 const {expertDuplicateProposals}=await import("./weekly-autopilot.mjs");
 const hash="a".repeat(64),id="expert-fixture",primary={content:{id,type:"expert",language:"ru",sourceHash:hash},platform:"instagram",accountId:"6a411e989d9472faae10a430",accountUsername:"hskai.app",zernioPostId:"1".repeat(24),platformPostId:"123456789",videoSha256:hash,approvedVideoSha256:hash,contentHash:hash,contentVersionId:id+"-"+hash.slice(0,24),endingPolicy:"no-cta",status:"published",publishedAt:"2026-12-05T00:00:00Z",approvedAt:"2026-12-04T00:00:00Z",verifiedAt:"2026-12-05T01:00:00Z",source:{provider:"Zernio",endpoint:"posts.get"}};
 const config={language:"ru",contentType:"expert",platforms:{instagram:{account:"@hskai_app",verifiedAccountId:"6b145c28edc5856a8dab2afe",zernioPublishingAuthorized:false}}};
 const args={config,records:[primary],now:Date.parse("2026-12-05T02:00:00Z")};
 const p=expertDuplicateProposals(args);
 assert.equal(p.length,1);assert.equal(p[0].delayHours,30);assert.equal(p[0].publicationAuthorized,false);
 assert.equal(p[0].stage,"credential-verification-blocked");
 assert.deepEqual(expertDuplicateProposals({...args,records:[{...primary,content:{...primary.content,type:"lesson"}}]}),[]);
 assert.deepEqual(expertDuplicateProposals({...args,now:Date.parse("2026-12-07T00:00:00Z")}),[]);
 assert.deepEqual(expertDuplicateProposals({...args,records:[primary,{...primary,accountId:config.platforms.instagram.verifiedAccountId}]}),[]);
});

test("active shared weekly lesson uses one MP4 and two exact approval targets; no legacy fallback",()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"autopilot-shared-"));
 try{
  const write=(rel,data)=>{const file=path.join(root,rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof data==="string"||Buffer.isBuffer(data)?data:JSON.stringify(data));};
  const routes=JSON.parse(fs.readFileSync(new URL("../content/publication-destinations.json",import.meta.url),"utf8"));
  write("content/publication-destinations.json",routes);
  const lab=JSON.parse(fs.readFileSync(new URL("../content/cta-lab.json",import.meta.url),"utf8"));
  write("content/cta-lab.json",lab);
  write("content/calendar.json",{items:[{id:"ep",date:"2026-12-07",contentType:"lesson"}]});
  write("content/weekly-autopilot.json",{enabled:true,approval:{standingOwnerApproval:true},publishTimes:{default:{ru:{localTime:"16:00",timezone:"Europe/Moscow"}}}});
  const args={root,date:"2026-12-07",language:"ru"},base="review/ep/",hash=x=>createHash("sha256").update(x).digest("hex");
  const video=Buffer.from("synthetic video"),captions=Buffer.from("synthetic captions"),cover=Buffer.from([255,216,255,192,0,11,8,7,128,4,56,1,1,17,0,255,217]);
  write(base+"video.mp4","OLD PROFILE LINK");
  write(base+"instagram/video.mp4",video);write(base+"instagram/captions.srt",captions);write(base+"instagram/cover.jpg",cover);
  const packages={};
  for(const p of ["instagram","facebook"]){
   const post="HSK in comments\n\nТема: fixture\nПлатформа: "+p+"\n",id="fixture-"+p;
   write(base+p+"/post.md",post);
   write(base+p+"/"+(p==="instagram"?"production-episode.json":"episode.json"),{id:"ep",contentIdentity:{language:"ru"},ctaPlatform:p,ctaSharedPrivateMessage:true,ctaExperiment:{id}});
   packages[p]={platform:p,sharedMediaOwner:"instagram",accountId:routes.videoDestinations.ru.platforms[p].verifiedAccountId,baseContentHash:"fixture",ctaExperimentId:id,videoSha256:hash(video),captionsSha256:hash(captions),coverSha256:hash(cover),postSha256:hash(post)};
  }
  write(base+"status.json",{stage:"rendered-pending-owner-approval",sharedPrivateMessageProduction:true,contentHash:"fixture",platformPackages:packages});
  const intent=sharedWeeklyApprovalIntent({...args,now:0});
  assert.equal(intent.publicationAuthorized,false);assert.equal(intent.publicationIntent.platforms.length,2);
  assert.notEqual(intent.publicationIntent.platforms[0].accountId,intent.publicationIntent.platforms[1].accountId);
  for(const p of ["instagram","facebook"]){const body=postJson({...args,platform:p});assert.equal(body.content,"HSK in comments");assert.equal(body.coverSha256,hash(cover));}
  write("content/weekly-autopilot.json",{enabled:false,approval:{standingOwnerApproval:true}});
  assert.throws(()=>postJson({...args,platform:"instagram"}),/standing approval is disabled/);
  write("content/weekly-autopilot.json",{enabled:true,approval:{standingOwnerApproval:true},publishTimes:{default:{ru:{localTime:"16:00",timezone:"Europe/Moscow"}}}});
  const badLab=structuredClone(lab);delete badLab.platformVariants.instagram.reviewVariant.destinations.facebook.ownerDeliveryConfirmation;
  write("content/cta-lab.json",badLab);
  assert.throws(()=>postJson({...args,platform:"facebook"}),/actual delivery evidence/);
  fs.rmSync(path.join(root,"content/cta-lab.json"));
  assert.throws(()=>postJson({...args,platform:"instagram"}),/ENOENT/);
  write("content/cta-lab.json",lab);
  write(base+"instagram/video.mp4","tampered");
  assert.throws(()=>postJson({...args,platform:"facebook"}),/Current common/);
  assert.throws(()=>postJson({...args,platform:"instagram"}),/Current common/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test("weekPlan reports Expert policy and readiness without authorizing publication",()=>{
 const plan=weekPlan({weekStart:"2026-12-07",now:new Date("2026-12-07T00:00:00Z")});
 assert.equal(plan.independentLanguages,true);
 assert.ok(["whisper","gemini"].includes(plan.stt.tg));
 assert.ok(["whisper","gemini"].includes(plan.stt.ru));
 const mon=plan.days[0].items[0];
 assert.equal(mon.id,"duibuqi-meiguanxi-cafe-20261207");
 assert.equal(mon.liveEventActive,true);
 assert.equal(mon.languages.ru.liveEvents.trackAuthored,true);
 assert.equal(mon.languages.ru.liveEvents.coverAuthored,true);
 assert.equal(mon.languages.tg.liveEvents.trackAuthored,true);
 assert.equal(mon.languages.tg.liveEvents.coverAuthored,true);
 assert.equal(plan.fourthFormat.contentType,"expert");
 assert.equal(plan.fourthFormat.approvalMode,"owner-standing-approval-2026-12-19");
 assert.equal(plan.fourthFormat.dispatchGate,"weekly-expert-checklist");
 assert.equal(plan.fourthFormat.weeklyPrimaryBatchAllowed,false);
 assert.equal(plan.expert?.publicationAuthorized,false,"standing policy metadata does not authorize an individual post");
 assert.equal(plan.fourthFormat.ru.active,true);
 assert.equal(plan.fourthFormat.ru.liveEventAuthored,true);
 assert.equal(plan.fourthFormat.ru.coverAuthored,true);
 assert.equal(plan.fourthFormat.tg.paused,true);
 const sat=plan.days.find(d=>d.date==="2026-12-12").items[0];
 const sun=plan.days.find(d=>d.date==="2026-12-13").items[0];
 assert.equal(sat.sourceReady,true,sat.sourceReason??"");
 assert.equal(sun.sourceReady,true,sun.sourceReason??"");
 assert.equal(sat.noCta,true);
 assert.equal(sun.noCta,true);
 const proposalTargets=(plan.expert?.proposals??[]).flatMap(p=>p.targets??[]);
 assert.ok(proposalTargets.length>0);
 assert.ok(proposalTargets.every(t=>["ru","uz"].includes(t.language)));
 assert.ok(proposalTargets.some(t=>t.language==="uz"));
 assert.ok(plan.days[0].items[0].languages.uz);
 assert.equal(plan.fourthFormat.uz.active,true);
 const satUz=sat.languages.uz.targets.find(t=>t.platform==="instagram");
 assert.equal(satUz.account,"@hskai.uz");
 assert.equal(satUz.auto,true);
 assert.equal(satUz.scheduledFor,"2026-12-12T19:00:00+08:00");
 const elapsed=weekPlan({weekStart:"2026-12-07",now:new Date("2026-12-14T00:00:00Z")});
 assert.equal((elapsed.expert?.proposals??[]).flatMap(p=>p.targets??[]).length,0,"elapsed dates never generate Expert proposals");
});

test("unified comment CTA (2026-12-14+) bypasses legacy shared private-message package across all RU destinations",()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"autopilot-unified-"));
 try{
  const write=(rel,data)=>{const file=path.join(root,rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof data==="string"||Buffer.isBuffer(data)?data:JSON.stringify(data));};
  const routes=JSON.parse(fs.readFileSync(new URL("../content/publication-destinations.json",import.meta.url),"utf8"));
  write("content/publication-destinations.json",routes);
  write("content/cta-lab.json",JSON.parse(fs.readFileSync(new URL("../content/cta-lab.json",import.meta.url),"utf8")));
  write("content/calendar.json",{items:[{id:"ep-unified",date:"2026-12-14",contentType:"lesson"}]});
  write("content/weekly-autopilot.json",{enabled:true,approval:{standingOwnerApproval:true},publishTimes:{default:{ru:{localTime:"16:00",timezone:"Europe/Moscow"}}}});
  const cover=Buffer.from([255,216,255,192,0,11,8,7,128,4,56,1,1,17,0,255,217]);
  const base="review/ep-unified/";
  const coverSha=createHash("sha256").update(cover).digest("hex");
  const packages={};
  for(const p of ["instagram","facebook","youtube","tiktok","threads"]){
   const dir=p==="instagram"?base:base+p+"/";
   const caption=p==="threads"?"Скачать приложение HSK AI можно на сайте: https://hskai.app/download":"HSK CTA "+p;
   write(dir+"post.md",caption+"\n\nТема: fixture\nПлатформа: "+p+"\n");
   write(dir+"episode.json",{id:"ep-unified",date:"2026-12-14",title:"Fixture",languageCode:"ru-RU",contentIdentity:{type:"lesson",language:"ru"}});
   write(dir+"cover.jpg",cover);
   packages[p]={platform:p,cover:dir+"cover.jpg",coverSha256:coverSha};
  }
  write(base+"status.json",{stage:"rendered-pending-owner-approval",platformPackages:packages});
  for(const p of ["instagram","facebook","youtube","tiktok","threads"]){
   const body=postJson({root,date:"2026-12-14",language:"ru",platform:p});
   assert.ok(body.content.length>0);
   if(p==="threads")assert.ok(body.content.includes("https://hskai.app/download"));
  }
  assert.throws(()=>sharedWeeklyApprovalIntent({root,date:"2026-12-14",language:"ru",now:0}),/No active shared lesson/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
