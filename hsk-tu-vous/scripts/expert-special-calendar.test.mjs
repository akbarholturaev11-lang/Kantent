import test from "node:test";
import assert from "node:assert/strict";
import {expertSpecialScheduleConfig} from "./video-credentials.mjs";
import {assertIndependentExpertSchedule} from "./expert-publication.mjs";
import {specialExpertCalendar} from "./expert-special-calendar.mjs";

const cfg={...expertSpecialScheduleConfig(),preferredShanghaiTime:"16:00",reservations:[]},episodeId="expert-special-fixture",date="2099-12-10",now=Date.parse("2099-12-09T14:00:00+08:00");
const platform="instagram",accountId=cfg.platforms[platform].verifiedAccountId;
const contentHash="a".repeat(64),videoSha256="b".repeat(64),contentVersionId=episodeId+"-"+contentHash.slice(0,24),caption="Пример";
const input={cfg,episodeId,date,now,platforms:[platform],packages:{[platform]:{contentVersionId,contentHash,videoSha256,caption,endingPolicy:"no-cta"}},evidence:{complete:true,checkedAt:new Date(now).toISOString(),source:"synthetic",accountKeys:[platform+"/"+accountId],records:[]}};
test("special Expert reservation needs no main post, only the matching separate approved preview",()=>{
 const initial=specialExpertCalendar(input);
 assert.equal(initial.publicationAuthorized,false);
 assert.equal(initial.proposals[0].scheduledFor,date+"T16:00:00+08:00");
 assert.equal(initial.config,undefined);
 assert.throws(()=>specialExpertCalendar({...input,ownerDecision:{wording:"approved",approved:[{...initial.proposals[0],caption:"other"}]}}),/approved preview/);
 const confirmed=specialExpertCalendar({...input,ownerDecision:{wording:"approved",approved:initial.proposals}});
 assert.equal(cfg.reservations.length,0);
 const request={...initial.proposals[0],language:"ru",mode:"scheduled",records:[],now};
 assert.equal(assertIndependentExpertSchedule(request,confirmed.config).independent,true);
 for(const bad of [{caption:"other"},{videoSha256:"c".repeat(64)},{mode:"now"},{accountId:"a".repeat(24)},{language:"tg"}])assert.throws(()=>assertIndependentExpertSchedule({...request,...bad},confirmed.config));
 assert.throws(()=>assertIndependentExpertSchedule({...request,records:[{status:"scheduled",platform,accountId,content:{id:episodeId}}]},confirmed.config),/already has receipt/);
});
test("special calendar protects an earlier booking and rejects stale evidence and normal formats",()=>{
 const occupied={platform,accountId,status:"scheduled",scheduledFor:date+"T16:00:00+08:00",content:{id:"expert-other"}};
 const proposal=specialExpertCalendar({...input,evidence:{...input.evidence,records:[occupied]}}).proposals[0];
 assert.equal(proposal.scheduledFor,date+"T16:30:00+08:00");
 assert.throws(()=>specialExpertCalendar({...input,evidence:{...input.evidence,checkedAt:new Date(now-31*60000).toISOString()}}),/fresh/);
 assert.throws(()=>specialExpertCalendar({...input,episodeId:"lesson-demo"}),/fresh/);
 assert.throws(()=>specialExpertCalendar({...input,platforms:["facebook"]}));
 assert.throws(()=>specialExpertCalendar({...input,evidence:{...input.evidence,accountKeys:[]}}),/canonical account/);
});
