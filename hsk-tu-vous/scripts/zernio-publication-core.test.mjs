import test from "node:test";
import assert from "node:assert/strict";
import { HUMAN_FACE_POLICY } from "./studio/face-review-policy.mjs";
import { createHash } from "node:crypto";
import {
 validateApprovedIntent,validateHistoricalApprovalForReadback,selectApprovedArtifact,publicationBody,assertCoverBytes,
 deterministicPostKey,safeSignedUploadUrl,parseZernioPostReply,artifactAbsolutePath,
} from "./zernio-publication-core.mjs";

const env={
 ZERNIO_RU_INSTAGRAM_ACCOUNT_ID:"6a411e989d9472faae10a430",
 ZERNIO_RU_YOUTUBE_ACCOUNT_ID:"6ac96e053f8f4ffc10b0655f",
 ZERNIO_TG_INSTAGRAM_ACCOUNT_ID:"6ae0f16205fd6f5357f8503d",
 ZERNIO_RU_FACEBOOK_ACCOUNT_ID:"6b145428ebb2edc0b5789da6",
 ZERNIO_TG_FACEBOOK_ACCOUNT_ID:"6ae161de384955d3b3ff194b",
};
const video="a".repeat(64),post="b".repeat(64),source="d".repeat(40),contentHash="c".repeat(64);
const fields={
 runId:"40552075736",language:"ru",platform:"instagram",accountId:env.ZERNIO_RU_INSTAGRAM_ACCOUNT_ID,
 mode:"draft",videoSha256:video,postSha256:post,confirmation:"SAVE_EXACT_VIDEO_AS_DRAFT",
 content:"Проверьте этот урок: 二 или 两? #HSKAI",shareToFeed:"true",isAiGenerated:"true",scheduledFor:"",
};
const manifest={schemaVersion:1,episodeId:"er-vs-liang-cafe-20261026",sourceCommit:source,
 state:"rendered-pending-owner-approval",published:false,publicationAuthorized:false,
 languages:{
  ru:{
   instagram:{video:"ru/instagram/video.mp4",sha256:video,postSha256:post,contentHash,ctaExperimentId:"cta-ru-ig"},
   youtube:{video:"ru/youtube/video.mp4",sha256:video,postSha256:post,contentHash,ctaExperimentId:"cta-ru-yt"},
  },
  tg:{instagram:{video:"tg/instagram/video.mp4",sha256:video,postSha256:post,contentHash,ctaExperimentId:"cta-tg-ig"}},
 }};
test("exact owner draft approval creates an unpublished Zernio draft payload",()=>{
 const a=validateApprovedIntent(fields,env);
 assert.deepEqual(a.target,{language:"ru",platform:"instagram",accountId:env.ZERNIO_RU_INSTAGRAM_ACCOUNT_ID,variable:"ZERNIO_RU_INSTAGRAM_ACCOUNT_ID",expectedUsername:"@hskai.app",credentialGroup:"ru-primary"});
 const target=selectApprovedArtifact(manifest,a);
 assert.equal(target.videoRel,"ru/instagram/video.mp4");
 assert.equal(target.postRel,"ru/instagram/post.md");
 const body=publicationBody(a,"https://media.zernio.com/temp/safe.mp4");
 assert.equal(body.isDraft,true);assert.equal(body.publishNow,undefined);
 assert.deepEqual(body.platforms,[{platform:"instagram",accountId:env.ZERNIO_RU_INSTAGRAM_ACCOUNT_ID,platformSpecificData:{shareToFeed:true,isAiGenerated:true}}]);
 assert.match(deterministicPostKey(manifest,a),/^hsk-[a-f0-9]{56}$/);
 assert.equal(deterministicPostKey(manifest,a),deterministicPostKey(manifest,a));
 assert.equal(deterministicPostKey(manifest,a),deterministicPostKey(manifest,{...a,coverSha256:"c".repeat(64),coverBytes:9000}),"Adding a cover must not mint a new key for an existing publication intent");
});
test("owner confirmation, hashes, post copy and account ID cannot be bypassed",()=>{
 const variations=[
  {confirmation:"APPROVE_EXACT_VIDEO_AND_PUBLISH_NOW"},
  {videoSha256:"0".repeat(64)},{postSha256:"0".repeat(64)},
  {accountId:env.ZERNIO_TG_INSTAGRAM_ACCOUNT_ID},
  {content:"пакет готов к ручной проверке"},
  {isAiGenerated:""},
  {content:" "},{content:"text "},{content:"x".repeat(2201)},
  {mode:"now"},{mode:"scheduled"},
  {scheduledFor:"2027-01-01T12:00:00+08:00"},
 ];
 for(const override of variations){
  const patched={...fields,...override};
  if("videoSha256" in override||"postSha256" in override){
   const a=validateApprovedIntent(patched,env);
   assert.throws(()=>selectApprovedArtifact(manifest,a));
  }else assert.throws(()=>validateApprovedIntent(patched,env),
   JSON.stringify(override));
 }
 assert.throws(()=>validateApprovedIntent({...fields,language:"tg",platform:"youtube"},env),/exactly match/);
 assert.throws(()=>validateApprovedIntent({...fields,language:"tg",accountId:env.ZERNIO_RU_INSTAGRAM_ACCOUNT_ID},{}),/exactly match/);
});
test("Tajik destination can only receive an approved Tajik Instagram video",()=>{
 const a=validateApprovedIntent({...fields,language:"tg",accountId:env.ZERNIO_TG_INSTAGRAM_ACCOUNT_ID,content:"Ду пиёла чой",shareToFeed:"false",isAiGenerated:"true"},env);
 assert.equal(a.target.accountId,env.ZERNIO_TG_INSTAGRAM_ACCOUNT_ID);
 assert.equal(selectApprovedArtifact(manifest,a).videoRel,"tg/instagram/video.mp4");
 assert.deepEqual(publicationBody(a,"https://media.zernio.com/temp/tg.mp4").platforms[0].platformSpecificData,{shareToFeed:false,isAiGenerated:true});
});
test("Facebook publishing binds the distinct RU and TJ accounts",()=>{
 const ru={...fields,platform:"facebook",accountId:env.ZERNIO_RU_FACEBOOK_ACCOUNT_ID};
 const tg={...fields,language:"tg",platform:"facebook",accountId:env.ZERNIO_TG_FACEBOOK_ACCOUNT_ID,
   content:"Видео дар бораи дарси имрӯза"};
 assert.equal(validateApprovedIntent(ru,env).target.accountId,env.ZERNIO_RU_FACEBOOK_ACCOUNT_ID);
 assert.throws(()=>validateApprovedIntent({...ru,accountId:env.ZERNIO_TG_FACEBOOK_ACCOUNT_ID},env),/exactly match/);
 assert.equal(validateApprovedIntent(tg,env).target.accountId,env.ZERNIO_TG_FACEBOOK_ACCOUNT_ID);
});
test("YouTube settings must be explicitly selected and match YouTube route",()=>{
 const yt={...fields,platform:"youtube",accountId:env.ZERNIO_RU_YOUTUBE_ACCOUNT_ID,
 content:"Урок HSK #Shorts",title:"二 и 两 — два по-китайски",
 visibility:"unlisted",madeForKids:"false",containsSyntheticMedia:"true"};
 const a=validateApprovedIntent(yt,env);
 assert.equal(selectApprovedArtifact(manifest,a).videoRel,"ru/youtube/video.mp4");
 const body=publicationBody(a,"https://media.zernio.com/temp/yt.mp4");
 assert.equal(body.platforms[0].platformSpecificData.title,yt.title);
 assert.equal(body.platforms[0].platformSpecificData.containsSyntheticMedia,true);
 for(const override of [{title:""},{title:"x".repeat(101)},{madeForKids:""},{visibility:"maybe"},{containsSyntheticMedia:""}]){
  assert.throws(()=>validateApprovedIntent({...yt,...override},env));
 }
});
test("scheduled mode requires explicit future Shanghai timestamp and schedules only after approval",()=>{
 const future=new Date("2027-01-01T03:00:00Z");
 const scheduled="2027-01-02T13:30:00+08:00";
 const a=validateApprovedIntent({...fields,mode:"scheduled",confirmation:"APPROVE_EXACT_VIDEO_AND_SCHEDULE",scheduledFor:scheduled},env,future.valueOf());
 const body=publicationBody(a,"https://media.zernio.com/temp/s.mp4");
 assert.equal(body.scheduledFor,scheduled);
 assert.equal(body.timezone,"Asia/Shanghai");
 assert.equal(body.publishNow,undefined);assert.equal(body.isDraft,undefined);
 for(const bad of ["2026-01-02T13:30:00+08:00","2027-01-02T13:30:00Z","2027-01-02T13:30:00+07:00","2027-01-01T03:01:00+08:00"]){
  assert.throws(()=>validateApprovedIntent({...fields,mode:"scheduled",confirmation:"APPROVE_EXACT_VIDEO_AND_SCHEDULE",scheduledFor:bad},env,future.valueOf()));
 }
 const now=validateApprovedIntent({...fields,mode:"now",confirmation:"APPROVE_EXACT_VIDEO_AND_PUBLISH_NOW"},env);
 assert.equal(publicationBody(now,"https://media.zernio.com/temp/s.mp4").publishNow,true);
});
test("response must prove matching account and actual status, never infer from 2xx",()=>{
 const a=validateApprovedIntent(fields,env);
 const good={post:{_id:"6ab31e989d9472faae10a4af",status:"draft",
  platforms:[{platform:"instagram",accountId:env.ZERNIO_RU_INSTAGRAM_ACCOUNT_ID,
    platformPostId:"17900000000000000",platformPostUrl:"https://www.instagram.com/reel/example/"}]}};
 assert.equal(parseZernioPostReply(good,a).status,"draft");
  const parsed=parseZernioPostReply({post:{...good.post,platforms:[{
    ...good.post.platforms[0],accountId:{_id:env.ZERNIO_RU_INSTAGRAM_ACCOUNT_ID,platform:"instagram",username:"hskai.app"},
  }]}},a);
  assert.equal(parsed.zernioPostId,good.post._id);
  assert.equal(parsed.platformPostId,"17900000000000000");
  assert.equal(parsed.platformPostUrl,"https://www.instagram.com/reel/example/");
 assert.throws(()=>parseZernioPostReply({post:{...good.post,status:"published"}},a),/draft-only/);
 assert.throws(()=>parseZernioPostReply({post:{...good.post,platforms:[{platform:"instagram",accountId:env.ZERNIO_TG_INSTAGRAM_ACCOUNT_ID}]}},a),/exact target/);
 assert.throws(()=>parseZernioPostReply({post:{status:"draft"}},a),/real post ID/);
});
test("refuse untrusted upload destinations, non-videos, cross-target artifact paths",()=>{
 assert.match(safeSignedUploadUrl("https://a.r2.cloudflarestorage.com/temp/object.mp4?X-Amz=abc"),/r2.cloudflarestorage.com/);
 for(const url of ["http://a.r2.cloudflarestorage.com/x","https://evil.com/x","https://x.r2.cloudflarestorage.com.evil.com/x"]){
  assert.throws(()=>safeSignedUploadUrl(url));
 }
 assert.throws(()=>artifactAbsolutePath("/tmp/download","../../etc/passwd"));
 assert.equal(artifactAbsolutePath("/tmp/download","tg/facebook/video.mp4"),"/tmp/download/tg/facebook/video.mp4");
 assert.throws(()=>artifactAbsolutePath("/tmp/download","tg/telegram/video.mp4"),/Unexpected artifact path/);
 assert.throws(()=>publicationBody(validateApprovedIntent(fields,env),"https://evil.com/test.mp4"));
 assert.throws(()=>selectApprovedArtifact({...manifest,published:true},validateApprovedIntent(fields,env)));
});

test("verified cover routes to each platform without mutating approved settings",()=>{
 const jpeg=Buffer.from([255,216,255,192,0,11,8,7,128,4,56,1,1,17,0,255,217]);
 const coverSha256=createHash("sha256").update(jpeg).digest("hex");
 const identity={coverSha256,coverBytes:jpeg.length};
 assert.deepEqual(assertCoverBytes(jpeg,identity),identity);
 assert.throws(()=>assertCoverBytes(Buffer.from([255,216,0,0]),identity));
 const wrong=Buffer.from(jpeg);wrong[8]=0;
 assert.throws(()=>assertCoverBytes(wrong,{coverSha256:createHash("sha256").update(wrong).digest("hex"),coverBytes:wrong.length}),/1080 x 1920/);
 assert.equal(artifactAbsolutePath("/tmp/review","ru/instagram/cover.jpg"),"/tmp/review/ru/instagram/cover.jpg");
 const videoUrl="https://media.zernio.com/temp/video.mp4",coverUrl="https://media.zernio.com/temp/cover.jpg";
 for(const platform of ["instagram","youtube","facebook","tiktok"]){
   const approval={platform,mode:"draft",target:{accountId:"example"},content:"lesson",publicationAuthorized:true,settings:platform==="tiktok"?{tiktokSettings:{allow_comment:true}}:{},...identity};
   const before=JSON.stringify(approval.settings);
   const body=publicationBody(approval,videoUrl,coverUrl);
   if(platform==="instagram")assert.equal(body.platforms[0].platformSpecificData.instagramThumbnail,coverUrl);
   if(platform==="youtube"||platform==="facebook")assert.equal(body.mediaItems[0].thumbnail,coverUrl);
   if(platform==="tiktok")assert.equal(body.tiktokSettings.video_cover_image_url,coverUrl);
   assert.equal(JSON.stringify(approval.settings),before);
   assert.throws(()=>publicationBody(approval,videoUrl));
   assert.throws(()=>publicationBody(approval,videoUrl,"https://evil.example/cover.jpg"));
 }
});

test("encrypted local ticket binds both media URLs, both hashes, and cover size",async()=>{
 const {buildLocalTicketMetadata,makeEphemeralTicketKeys,encryptTicket,decryptTicket,signLocalTicket,ticketMacMatches,localMediaSecretName}=await import("./zernio-local-transfer.mjs");
 const requestId="1".repeat(24), videoUrl="https://media.zernio.com/temp/video.mp4", coverUrl="https://media.zernio.com/temp/cover.jpg";
 const meta=buildLocalTicketMetadata({requestId,ticketRunId:"1234567",sourceCommit:"a".repeat(40),episodeId:"example",language:"ru",platform:"instagram",
 accountId:"b".repeat(24),expectedUsername:"example",credentialGroup:"ru-primary",videoSha256:"c".repeat(64),videoBytes:12000,coverSha256:"d".repeat(64),coverBytes:17000,
 postSha256:"e".repeat(64),contentHash:"f".repeat(64),ctaExperimentId:"cta-example",mode:"scheduled",scheduledFor:"2026-12-01T20:00:00+08:00",
 mediaUrlSecretName:localMediaSecretName(requestId),createdAt:"2026-11-30T12:00:00Z",uploadExpiresAt:"2026-11-30T12:20:00Z"});
 const key="test-only-key";
 meta.ticketMac=signLocalTicket(meta,videoUrl,key,coverUrl);
 assert.equal(ticketMacMatches(meta,videoUrl,key,coverUrl),true);
 assert.equal(ticketMacMatches(meta,videoUrl,key,"https://media.zernio.com/temp/other.jpg"),false);
 assert.equal(ticketMacMatches({...meta,coverSha256:"0".repeat(64)},videoUrl,key,coverUrl),false);
 assert.equal(ticketMacMatches({...meta,coverBytes:17001},videoUrl,key,coverUrl),false);
 assert.equal(ticketMacMatches(meta,"https://media.zernio.com/temp/other.mp4",key,coverUrl),false);
 const keys=makeEphemeralTicketKeys();
 const payload={requestId,publicUrl:videoUrl,coverPublicUrl:coverUrl,uploadUrl:"https://example.r2.cloudflarestorage.com/temp/video.mp4",coverUploadUrl:"https://example.r2.cloudflarestorage.com/temp/cover.jpg"};
 const envelope=encryptTicket(payload,keys.publicKeyBase64);
 assert.equal(JSON.stringify(envelope).includes(coverUrl),false);
 assert.deepEqual(decryptTicket(envelope,keys.privateKeyPem),payload);
});

test("Threads exact owner approval, RU account, limits and documented single-video payload",async()=>{
 const {finalCoverDelivery}=await import("./zernio-publication-core.mjs");
 const raw={...fields,platform:"threads",accountId:"6b0e4c4607c1f06a91c319ed",content:"Урок\n\nhttps://hskai.app/download"};
 const a=validateApprovedIntent(raw,env);
 assert.equal(a.target.credentialGroup,"ru-facebook-threads");
 assert.throws(()=>validateApprovedIntent({...raw,language:"tg"},env));
 assert.throws(()=>validateApprovedIntent({...raw,content:"a".repeat(501)},env));
 const copy=structuredClone(manifest);
 copy.languages.ru.threads={...copy.languages.ru.instagram,video:"ru/threads/video.mp4",durationSec:45,bytes:12000};
 assert.equal(selectApprovedArtifact(copy,a).videoRel,"ru/threads/video.mp4");
 assert.throws(()=>selectApprovedArtifact({...copy,episodeId:"expert-fixture"},a),/Expert must use/);
 copy.languages.ru.threads.durationSec=301;assert.throws(()=>selectApprovedArtifact(copy,a),/duration and size/);
 const cover={coverSha256:"c".repeat(64),coverBytes:10000};
 const payload=publicationBody({...a,...cover},"https://media.zernio.com/temp/video.mp4","https://media.zernio.com/temp/cover.jpg");
 assert.deepEqual(payload.mediaItems,[{type:"video",url:"https://media.zernio.com/temp/video.mp4"}]);
 assert.deepEqual(payload.platforms,[{platform:"threads",accountId:raw.accountId}]);
 assert.equal(payload.content,raw.content);
 assert.equal(finalCoverDelivery("threads"),"review-only-not-platform-supported");
});

test("Threads verifies actual container, codec, streams, duration and size",async()=>{
 const {validateThreadsVideoProbe}=await import("./zernio-publication-core.mjs");
 const good={format:{format_name:"mov,mp4,m4a,3gp,3g2,mj2",duration:"300"},streams:[{codec_type:"video",codec_name:"h264"},{codec_type:"audio",codec_name:"aac"}]};
 assert.equal(validateThreadsVideoProbe(good,1_000_000_000),true);
 for(const format of [{...good.format,duration:"300.01"},{...good.format,duration:"NaN"},{...good.format,format_name:"matroska,webm"}])
  assert.throws(()=>validateThreadsVideoProbe({...good,format},10000),/Threads requires/);
 for(const streams of [[good.streams[0]],[...good.streams,good.streams[0]],[{...good.streams[0],codec_name:"hevc"},good.streams[1]],[good.streams[0],{...good.streams[1],codec_name:"opus"}]])
  assert.throws(()=>validateThreadsVideoProbe({...good,streams},10000),/Threads requires/);
 assert.throws(()=>validateThreadsVideoProbe(good,1_000_000_001),/Threads requires/);
});

test("expired exact schedule can reconcile only; never authorize another create",()=>{
 const raw={...fields,mode:"scheduled",confirmation:"APPROVE_EXACT_VIDEO_AND_SCHEDULE",scheduledFor:"2020-01-02T13:30:00+08:00"};
 assert.throws(()=>validateApprovedIntent(raw,env),/future/);
 const readback=validateHistoricalApprovalForReadback(raw,env);
 assert.equal(readback.publicationAuthorized,false);
 assert.equal(readback.scheduledFor,raw.scheduledFor);
 assert.throws(()=>publicationBody(readback,"https://media.zernio.com/temp/s.mp4"),/cannot create/);
 assert.throws(()=>validateHistoricalApprovalForReadback({...raw,accountId:env.ZERNIO_TG_INSTAGRAM_ACCOUNT_ID},env),/exactly match/);
 assert.throws(()=>validateHistoricalApprovalForReadback({...raw,scheduledFor:"2020-01-02T13:30:00Z"},env),/Shanghai/);
});

test("Task 3.14: live publication intent and artifact selection reject missing, stale, or partial faceReview on external moving footage",()=>{
 const coverSha="e".repeat(64),trackSha="f".repeat(64);
 const validFaceReview={
  version:HUMAN_FACE_POLICY.version,result:"faceless-skin-verified",sourceType:"external-moving-video",
  videoSha256:video,coverSha256:coverSha,frameCount:90,coveredFrames:90,trackReviewHash:trackSha,
 };
 const extFields={...fields,coverSha256:coverSha,coverBytes:12000,externalFootage:true,faceReview:validFaceReview};
 const approved=validateApprovedIntent(extFields,env);
 assert.equal(approved.faceReview.trackReviewHash,trackSha);

 const extManifest={
  ...manifest,
  languages:{
   ...manifest.languages,
   ru:{
    ...manifest.languages.ru,
    instagram:{...manifest.languages.ru.instagram,cover:"ru/instagram/cover.jpg",coverSha256:coverSha,externalFootage:true,faceReview:validFaceReview},
   },
  },
 };
 assert.equal(selectApprovedArtifact(extManifest,approved).videoRel,"ru/instagram/video.mp4");

 assert.throws(()=>validateApprovedIntent({...extFields,faceReview:undefined},env),/human-face privacy review/);
 assert.throws(()=>validateApprovedIntent({...extFields,faceReview:{...validFaceReview,version:"2026-12-30"}},env),/stale-face-privacy-policy-version/);
 assert.throws(()=>validateApprovedIntent({...extFields,faceReview:{...validFaceReview,coveredFrames:89}},env),/incomplete-moving-video-frame-coverage/);
 assert.throws(()=>validateApprovedIntent({...extFields,faceReview:{...validFaceReview,coverSha256:"0".repeat(64)}},env),/face-review-cover-hash-mismatch/);
 assert.throws(()=>selectApprovedArtifact({
  ...extManifest,
  languages:{...extManifest.languages,ru:{...extManifest.languages.ru,instagram:{...extManifest.languages.ru.instagram,faceReview:undefined}}},
 },{...approved,faceReview:undefined}),/human-face privacy review/);
});
