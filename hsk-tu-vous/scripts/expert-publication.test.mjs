import test from "node:test";import assert from "node:assert/strict";
import {requireExpertPublicationGate,assertExpertApprovedPackage,assertExpertPublicationIntent,publicationVersionFields,assertSamePublicationVersion,assertExpertDispatchApproval} from "./expert-publication.mjs";
const hash="a".repeat(64),id="expert-fixture",version=id+"-"+hash.slice(0,24),p={contentVersionId:version,endingPolicy:"no-cta",contentHash:hash,baseContentHash:hash,videoSha256:hash,postSha256:hash,captionsSha256:hash,coverSha256:hash};
const episode={id,kind:"expert",date:"2099-01-01",contentIdentity:{id,type:"expert",language:"ru",sourceHash:hash}};
const time="2099-01-01T16:00:00+08:00",target={platform:"instagram",accountId:"123",accountName:"@fixture",caption:"Example",scheduledFor:time,instagramSettings:{shareToFeed:true,isAiGenerated:true}},intent={mode:"scheduled",timezone:"Asia/Shanghai",platforms:[target]},destinations={ru:{platforms:{instagram:{account:"@fixture",verifiedAccountId:"123",ownerAuthorized:true,zernioPublishingAuthorized:true}}}};
const args={episode,intent,packages:{instagram:p},destinations,preview:{instagram:{...p,caption:target.caption,accountId:target.accountId,scheduledFor:time}},now:0};
test("Expert publication gate requires all independent gates",()=>{assert.throws(()=>requireExpertPublicationGate({publicationEnabled:true}),/disabled/);assert.doesNotThrow(()=>requireExpertPublicationGate({productionEnabled:true,publicationEnabled:true,renderReviewEnabled:true,voiceReviewEnabled:true}));});
test("exact preview binds all hashes, account, time and CTA-free version",()=>{
 assert.equal(assertExpertPublicationIntent(args),true);
 for(const k of ["contentHash","baseContentHash","videoSha256","postSha256","captionsSha256","coverSha256","contentVersionId"]){assert.throws(()=>assertExpertApprovedPackage({...p,[k]:"b".repeat(64)},p));}
 assert.throws(()=>assertExpertApprovedPackage({...p,ctaExperimentId:"fake"},p));
 for(const key of ["caption","accountId","scheduledFor"]){assert.throws(()=>assertExpertPublicationIntent({...args,preview:{instagram:{...args.preview.instagram,[key]:"wrong"}}}));}
 assert.throws(()=>assertExpertPublicationIntent({...args,episode:{...episode,date:null}}));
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
