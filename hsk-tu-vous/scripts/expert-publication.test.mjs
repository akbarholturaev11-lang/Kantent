import test from "node:test";import assert from "node:assert/strict";
import {requireExpertPublicationGate,assertExpertApprovedPackage,assertExpertPublicationIntent,publicationVersionFields,assertSamePublicationVersion,assertExpertDispatchApproval,expertIntentHash} from "./expert-publication.mjs";
const hash="a".repeat(64),id="expert-fixture",version=id+"-"+hash.slice(0,24),p={contentVersionId:version,endingPolicy:"no-cta",contentHash:hash,baseContentHash:hash,videoSha256:hash,postSha256:hash,captionsSha256:hash,coverSha256:hash};
const episode={id,kind:"expert",date:null,contentIdentity:{id,type:"expert",language:"ru",sourceHash:hash}};
const time="2099-01-01T16:00:00+08:00",target={platform:"instagram",accountId:"1".repeat(24),accountName:"@fixture",caption:"Example",scheduledFor:time,instagramSettings:{shareToFeed:true,isAiGenerated:true}},intent={mode:"scheduled",timezone:"Asia/Shanghai",platforms:[target]},destinations={ru:{platforms:{instagram:{account:"@fixture",verifiedAccountId:"1".repeat(24),ownerAuthorized:true,zernioPublishingAuthorized:true}}}};
const calendar={items:[{date:"2099-01-01",id:"primary"}],expertQueue:{items:[{id,date:"2099-01-01",status:"reserved",reservation:{schemaVersion:1,checkedAt:"2026-12-02T00:00:00Z",source:"fixture",ownerWording:"fixture",targets:[{language:"ru",platform:"instagram",accountKey:"instagram/"+target.accountId,auto:true,primaryScheduledFor:"2099-01-01T21:00:00+08:00",scheduledFor:time,gapHours:5}]}}]}};
const args={episode,intent,packages:{instagram:p},destinations,calendar,preview:{instagram:{...p,caption:target.caption,accountId:target.accountId,scheduledFor:time}},now:0};
test("Expert publication gate requires all independent gates",()=>{assert.throws(()=>requireExpertPublicationGate({publicationEnabled:true}),/disabled/);assert.doesNotThrow(()=>requireExpertPublicationGate({productionEnabled:true,publicationEnabled:true,renderReviewEnabled:true,voiceReviewEnabled:true}));});
test("exact preview binds all hashes, account, time and CTA-free version",()=>{
 assert.equal(assertExpertPublicationIntent(args),true);
 for(const k of ["contentHash","baseContentHash","videoSha256","postSha256","captionsSha256","coverSha256","contentVersionId"]){assert.throws(()=>assertExpertApprovedPackage({...p,[k]:"b".repeat(64)},p));}
 assert.throws(()=>assertExpertApprovedPackage({...p,ctaExperimentId:"fake"},p));
 for(const key of ["caption","accountId","scheduledFor"]){assert.throws(()=>assertExpertPublicationIntent({...args,preview:{instagram:{...args.preview.instagram,[key]:"wrong"}}}));}
 assert.throws(()=>assertExpertPublicationIntent({...args,calendar:{items:[],expertQueue:{items:[]}}}));
 assert.throws(()=>assertExpertPublicationIntent({...args,destinations:{ru:{platforms:{instagram:{...destinations.ru.platforms.instagram,zernioPublishingAuthorized:false}}}}}));
});

test("Expert transfer version is independent of legacy CTA identifiers",()=>{
 const v=publicationVersionFields({episodeId:id,contentHash:hash,contentVersionId:version});
 assert.deepEqual(v,{contentVersionId:version,endingPolicy:"no-cta"});
 assert.deepEqual(publicationVersionFields({episodeId:"primary-fixture",ctaExperimentId:"legacy-cta"}),{ctaExperimentId:"legacy-cta"});
 assert.throws(()=>publicationVersionFields({episodeId:id,contentHash:hash,ctaExperimentId:"fake",contentVersionId:version}));
 assert.throws(()=>publicationVersionFields({episodeId:id,contentHash:hash,contentVersionId:"bad"}));
 assert.throws(()=>assertSamePublicationVersion(v,{...v,contentVersionId:"bad"}));
});
test("Expert local dispatch must match previously approved settings and every package hash",()=>{
 const storedApproval={episodeId:id,state:"approved-for-zernio-publishing",contentHash:hash,contentVersionId:version,endingPolicy:"no-cta",platformPackages:{instagram:p},publicationIntent:intent};
 const approval={mode:"scheduled",target:{accountId:target.accountId},content:target.caption,scheduledFor:time,videoSha256:hash,postSha256:hash,coverSha256:hash,settings:target.instagramSettings};
 const d={episode,status:{contentHash:hash},storedApproval,platform:"instagram",current:p,approval};
 assert.equal(assertExpertDispatchApproval(d),true);
 assert.throws(()=>assertExpertDispatchApproval({...d,approval:{...approval,settings:{...approval.settings,isAiGenerated:false}}}));
 assert.throws(()=>assertExpertDispatchApproval({...d,approval:{...approval,scheduledFor:"wrong"}}));
});

test("Expert ticket MAC binds version and exact normalized approval without changing legacy ticket shape",async()=>{
 const {buildLocalTicketMetadata,signLocalTicket,ticketMacMatches}=await import("./zernio-local-transfer.mjs");
 const approval={mode:"scheduled",platform:"instagram",language:"ru",target:{accountId:"a".repeat(24)},content:"Example",settings:{shareToFeed:true,isAiGenerated:true},scheduledFor:time,videoSha256:hash,postSha256:hash,coverSha256:hash,coverBytes:100};
 const intentHash=expertIntentHash(approval);
 assert.notEqual(intentHash,expertIntentHash({...approval,settings:{...approval.settings,isAiGenerated:false}}));
 const fields={requestId:"a".repeat(24),ticketRunId:"1234567",sourceCommit:"a".repeat(40),episodeId:id,language:"ru",platform:"instagram",accountId:"a".repeat(24),expectedUsername:"fixture",credentialGroup:"fixture",videoSha256:hash,videoBytes:10000,postSha256:hash,contentHash:hash,contentVersionId:version,approvedIntentSha256:intentHash,mode:"scheduled",scheduledFor:time,mediaUrlSecretName:"CODEX_ZERNIO_MEDIA_URL_"+"A".repeat(24),createdAt:"2026-12-02T00:00:00Z",uploadExpiresAt:"2026-12-02T00:10:00Z"};
 const ticket=buildLocalTicketMetadata(fields),url="https://media.zernio.com/temp/test.mp4",key="fixture-secret";
 ticket.ticketMac=signLocalTicket(ticket,url,key);
 assert.equal(ticketMacMatches(ticket,url,key),true);
 assert.equal(ticketMacMatches({...ticket,approvedIntentSha256:"b".repeat(64)},url,key),false);
 assert.throws(()=>buildLocalTicketMetadata({...fields,approvedIntentSha256:undefined}));
 const legacy=buildLocalTicketMetadata({...fields,episodeId:"primary-fixture",contentVersionId:undefined,ctaExperimentId:"legacy"});
 assert.equal(legacy.ctaExperimentId,"legacy");assert.equal(legacy.approvedIntentSha256,undefined);
});

test("secondary Expert route requires verified primary publication, exact bytes and 24–36h window",async()=>{
 const {assertExpertDuplicateSchedule}=await import("./expert-publication.mjs");
 const primary={content:{id,type:"expert",language:"ru",sourceHash:hash},platform:"instagram",accountId:"6a411e989d9472faae10a430",accountUsername:"hskai.app",zernioPostId:"1".repeat(24),platformPostId:"123456789",videoSha256:hash,approvedVideoSha256:hash,contentHash:hash,contentVersionId:version,endingPolicy:"no-cta",status:"published",publishedAt:"2026-12-05T00:00:00Z",approvedAt:"2026-12-04T00:00:00Z",verifiedAt:"2026-12-05T01:00:00Z",source:{provider:"Zernio",endpoint:"posts.get"}};
 const d={episodeId:id,language:"ru",platform:"instagram",accountId:"6b145c28edc5856a8dab2afe",contentVersionId:version,contentHash:hash,videoSha256:hash,mode:"scheduled",scheduledFor:"2026-12-06T14:00:00+08:00",records:[primary],now:Date.parse("2026-12-05T02:00:00Z")};
 assert.equal(assertExpertDuplicateSchedule(d).delayHours,30);
 for(const scheduledFor of ["2026-12-06T07:59:59+08:00","2026-12-06T20:00:01+08:00"])assert.throws(()=>assertExpertDuplicateSchedule({...d,scheduledFor}),/24–36/);
 assert.throws(()=>assertExpertDuplicateSchedule({...d,records:[{...primary,status:"scheduled"}]}),/verified actual/);
 assert.throws(()=>assertExpertDuplicateSchedule({...d,videoSha256:"b".repeat(64)}),/identical media/);
 assert.throws(()=>assertExpertDuplicateSchedule({...d,language:"tg"}),/format-4/);
 assert.throws(()=>assertExpertDuplicateSchedule({...d,mode:"now"}),/format-4/);
 for(const status of ["scheduled","processing","published","pending","failed"])assert.throws(()=>assertExpertDuplicateSchedule({...d,records:[primary,{...primary,accountId:d.accountId,status}]}),/already has/);
});

test("secondary Expert approval filename binds version and target without overwriting original approval",async()=>{
 const {expertDuplicateApprovalFilename}=await import("./expert-publication.mjs");
 assert.equal(expertDuplicateApprovalFilename(version,"instagram","6b145c28edc5856a8dab2afe"),version+"-instagram-6b145c28edc5856a8dab2afe.json");
 assert.throws(()=>expertDuplicateApprovalFilename(version,"instagram","6a411e989d9472faae10a430"));
});

test("live primary readback rejects stale, mismatched and unpublished sources",async()=>{
 const {assertExpertPrimaryReadback,expertDuplicatePostKey}=await import("./expert-publication.mjs");
 const evidence={primaryAccountId:"6a411e989d9472faae10a430",primaryPostId:"1".repeat(24),primaryNativePostId:"123456789",primaryPublishedAt:"2026-12-05T00:00:00Z"};
 const entry={platform:"instagram",accountId:{_id:evidence.primaryAccountId},platformPostId:evidence.primaryNativePostId,status:"published",publishedAt:evidence.primaryPublishedAt};
 const post={_id:evidence.primaryPostId,status:"published",platforms:[entry]};
 assert.equal(assertExpertPrimaryReadback(evidence,"instagram",{post}),true);
 for(const patch of [{status:"scheduled"},{_id:"2".repeat(24)},{platforms:[entry,entry]}])assert.throws(()=>assertExpertPrimaryReadback(evidence,"instagram",{...post,...patch}),/Live primary/);
 for(const patch of [{accountId:"2".repeat(24)},{platformPostId:"other123"},{publishedAt:"2026-12-05T01:00:00Z"},{status:"failed"},{platform:"tiktok"}])assert.throws(()=>assertExpertPrimaryReadback(evidence,"instagram",{...post,platforms:[{...entry,...patch}]}),/Live primary/);
 const key={episodeId:id,language:"ru",platform:"instagram",accountId:"6b145c28edc5856a8dab2afe"};
 assert.match(expertDuplicatePostKey(key),/^codex-[a-f0-9]{56}$/);
 assert.equal(expertDuplicatePostKey({...key,scheduledFor:"first"}),expertDuplicatePostKey({...key,scheduledFor:"second"}));
 assert.notEqual(expertDuplicatePostKey(key),expertDuplicatePostKey({...key,episodeId:"expert-other"}));
 assert.throws(()=>expertDuplicatePostKey({...key,episodeId:"lesson-fixture"}));
});
