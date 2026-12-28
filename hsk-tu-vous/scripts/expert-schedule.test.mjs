import test from "node:test";import assert from "node:assert/strict";
import {readFileSync} from "node:fs";import {planExpertSlots,reserveExpertSlot,assertExpertReservedTarget,firstBookedTime} from "./expert-schedule.mjs";import {scheduledFor} from "./weekly-autopilot.mjs";
import {validateContentIdentity} from "./content-attribution.mjs";
import {validateObservation,analyzeObservations} from "./feedback-analyzer.mjs";
const read=f=>JSON.parse(readFileSync(new URL("../content/"+f,import.meta.url),"utf8"));
const liveCalendar=read("calendar.json"),calendar=structuredClone(liveCalendar),policy=read("creative-formats.json").expertPolicy,autopilot=read("weekly-autopilot.json"),destinations=read("publication-destinations.json").videoDestinations;
for(const row of calendar.expertQueue.items){
 row.date=null;row.status="queued";delete row.reservation;
}
const dates=calendar.items.slice(-3).map(x=>x.date),args={calendar,policy,autopilot,destinations,languages:["ru","tg"],dates,now:0,schedule:scheduledFor};
test("proposal retains main calendar, separates accounts and includes enabled RU Facebook and Threads",()=>{
 const before=JSON.stringify(calendar),result=planExpertSlots(args);assert.equal(JSON.stringify(calendar),before);
 assert.equal(result.stage,"enabled-proposal-only");assert.equal(result.publicationAuthorized,false);assert.equal(result.proposals.length,3);
 for(const p of result.proposals){assert.equal(p.stage,"proposal-only");assert.equal(p.targets.length,9);assert.equal(p.targets.find(t=>t.platform==="threads").auto,true);
  for(const t of p.targets){assert.equal(t.gapHours,undefined);assert.equal(t.scheduledFor.slice(0,10),p.date);assert.equal(t.scheduledFor.slice(11,16),"16:00");}
  const shared=p.targets.filter(t=>t.platform==="facebook");assert.equal(shared.length,2);assert.notEqual(shared[0].accountKey,shared[1].accountKey);assert.equal(shared.find(t=>t.language==="ru").auto,true);
 }
});
test("standalone future slot, past day, and already attributed Expert are handled without mutation",()=>{
 assert.equal(planExpertSlots({...args,dates:["2099-01-01"]}).proposals[0].stage,"proposal-only");
 assert.equal(planExpertSlots({...args,now:Date.parse("2099-01-01")}).proposals[0].stage,"schedule-conflict");
 const first=calendar.expertQueue.items[0].id;
 assert.notEqual(planExpertSlots({...args,ledger:[{status:"scheduled",content:{type:"expert",id:first}}]}).proposals[0].contentId,first);
});
test("Expert verified metrics are descriptive only without fake HSK or experiments",()=>{
 const content={type:"expert",id:"expert-fixture",language:"ru",sourceHash:"a".repeat(64)};
 assert.deepEqual(validateContentIdentity(content),[]);assert.ok(validateContentIdentity({...content,id:"lesson-fixture"}).length);
 const o={content,platform:"instagram",accountUsername:"fixture",platformPostId:"fixture123",publishedAt:"2026-12-01T00:00:00Z",observedAt:"2026-12-02T00:00:00Z",window:"lifetime",creativeFormatId:"expert-editorial-v1",source:{provider:"Zernio",endpoint:"posts_list",syncedAt:"2026-12-02T00:00:00Z"},metrics:{views:100,reach:100,likes:5,comments:1,saves:1,shares:2,avgWatchMs:10000,skipRatePercent:null,durationSeconds:30}};
 assert.deepEqual(validateObservation(o),[]);const result=analyzeObservations([o],{}, {asOf:new Date("2026-12-02T01:00:00Z")});assert.equal(result.comparableGroups.length,0);assert.equal(result.posts[0].goalPrimaryMetric,"views");
});

test("explicit reservation is separate from immutable source and rejects stale/missing account evidence",()=>{
 const now=Date.parse("2020-01-01T00:00:00Z"),proposed=planExpertSlots({...args,now}).proposals[0];
 const evidence={checkedAt:new Date(now).toISOString(),source:"synthetic complete readback",complete:true,records:[],accountKeys:proposed.targets.filter(t=>t.auto).map(t=>t.accountKey)};
 const request={id:proposed.contentId,date:proposed.date,ownerWording:"fixture",evidence};
 const next=reserveExpertSlot({...args,now},request),row=next.expertQueue.items[0];
 assert.equal(row.status,"reserved");assert.deepEqual(next.items,calendar.items);assert.equal(calendar.expertQueue.items[0].date,null);
 const t=row.reservation.targets.find(t=>t.auto);
 assert.equal(assertExpertReservedTarget(next,row.id,t.language,t.platform,t.accountKey.split("/")[1],t.scheduledFor),t);
 assert.throws(()=>assertExpertReservedTarget(next,row.id,t.language,t.platform,t.accountKey.split("/")[1],"2099-01-01T00:00:00+08:00"));
 assert.throws(()=>reserveExpertSlot({...args,now},{...request,evidence:{...evidence,accountKeys:[]}}));
 assert.throws(()=>reserveExpertSlot({...args,now},{...request,evidence:{...evidence,checkedAt:"2019-01-01T00:00:00Z"}}));
 assert.throws(()=>reserveExpertSlot({...args,calendar:next,now},request));
});

test("the first confirmed slot wins on the same account regardless of format",()=>{
 const date="2099-01-01",platform="instagram",preferred=date+"T16:00:00+08:00";
 const spec=destinations.ru.platforms[platform],accountId=spec.verifiedAccountId;
 const id=calendar.expertQueue.items[6].id;
 const now=Date.parse("2098-12-31T12:00:00+08:00");
 const accountKeys=[platform+"/"+accountId],evidence={checkedAt:new Date(now).toISOString(),source:"synthetic live calendar",complete:true,records:[],accountKeys};
 const request={id,date,evidence,ownerWording:"fixture"};
 const single={...args,languages:["ru"],dates:[date],destinations:{ru:{platforms:{[platform]:spec}}},now};
 const standalone=reserveExpertSlot(single,request),r=standalone.expertQueue.items.find(x=>x.id===id);
 assert.equal(standalone.items.some(x=>x.date===date),false);
 assert.equal(r.reservation.schemaVersion,2);
 assert.equal(assertExpertReservedTarget(standalone,id,"ru",platform,accountId,preferred).scheduledFor,preferred);
 const primary={status:"scheduled",content:{id:"regular-video"},platform,accountId,scheduledFor:preferred};
 assert.equal(firstBookedTime({calendar:standalone,records:[],platform,accountId,contentId:"regular-video",preferred,now}),date+"T16:30:00+08:00");
 const expertSecond=reserveExpertSlot(single,{...request,evidence:{...evidence,records:[primary]}});
 assert.equal(expertSecond.expertQueue.items.find(x=>x.id===id).reservation.targets[0].scheduledFor,date+"T16:30:00+08:00");
 assert.equal(firstBookedTime({calendar:standalone,records:[primary],platform,accountId,contentId:"regular-video",preferred,now}),preferred);
 assert.equal(firstBookedTime({calendar:standalone,records:[],platform,accountId:"another-verified-account",contentId:"another",preferred,now}),preferred);
 assert.throws(()=>reserveExpertSlot(single,{...request,evidence:{...evidence,accountKeys:[]}}));
 assert.throws(()=>assertExpertReservedTarget(standalone,id,"ru",platform,accountId,date+"T16:30:00+08:00"));
 assert.equal(calendar.expertQueue.items.find(x=>x.id===id).status,"queued");
});

import {reserveAdditionalLanguage,languageGaps,validateLanguageReservations,checkReservationUpdate} from "./expert-schedule.mjs";
test("additional UZ slot keeps historical RU date and account-bound approvals",async()=>{
 const now=Date.parse("2026-12-27T04:00Z"),id="expert-spaced-review",date="2099-01-02";
 const args={calendar:liveCalendar,policy,autopilot,destinations,languages:["uz"],dates:[date],now,ledger:[]};
 const accountKeys=Object.entries(destinations.uz.platforms).filter(([,s])=>s.ownerAuthorized).map(([p,s])=>p+"/"+s.verifiedAccountId);
 const evidence={checkedAt:new Date(now).toISOString(),complete:true,source:"synthetic",records:[],accountKeys};
 const input={id,date,language:"uz",ownerWording:"test only",evidence};
 const attempt=spec=>Promise.resolve().then(()=>reserveAdditionalLanguage(args,spec));
 const [copy,replayCopy,second]=await Promise.all([attempt(input),attempt(input),attempt({...input,id:"expert-tone-confidence"})]);
 assert.deepEqual(copy,replayCopy);
 assert.deepEqual(copy.expertQueue.items,liveCalendar.expertQueue.items);
 assert.equal(checkReservationUpdate(liveCalendar,copy),"changed");
 assert.equal(checkReservationUpdate(copy,structuredClone(copy)),"unchanged");
 assert.throws(()=>checkReservationUpdate(copy,second),/lost/);
 assert.throws(()=>checkReservationUpdate(copy,liveCalendar),/lost/);
 assert.throws(()=>reserveAdditionalLanguage({...args,ledger:[{content:{id:"other",type:"expert",language:"uz"},scheduledFor:"2099-01-01T16:00:00Z"}]},input),/occupied/);
 const old=copy.expertQueue.items.find(x=>x.id===id).reservation.targets[0];
 assertExpertReservedTarget(copy,id,"ru",old.platform,old.accountKey.split("/")[1],old.scheduledFor);
 const extra=copy.expertQueue.languageReservations[0],t=extra.reservation.targets[0];
 assertExpertReservedTarget(copy,id,"uz",t.platform,t.accountKey.split("/")[1],t.scheduledFor);
 assert.throws(()=>assertExpertReservedTarget(copy,id,"uz",t.platform,t.accountKey.split("/")[1],old.scheduledFor));
 assert.deepEqual(reserveAdditionalLanguage({...args,calendar:copy},input),copy);
 assert.throws(()=>reserveAdditionalLanguage({...args,calendar:copy},{...input,ownerWording:"another request"}),/different evidence/);
 assert.throws(()=>reserveAdditionalLanguage(args,{...input,evidence:{...evidence,records:[{content:{id:"else",type:"expert",language:"uz"},scheduledFor:"2099-01-01T16:00:00Z"}]}}),/occupied/);
 assert.throws(()=>reserveAdditionalLanguage({...args,calendar:copy},{...input,id:"expert-tone-confidence"}),/already reserved/);
 assert.throws(()=>reserveAdditionalLanguage(args,{...input,language:"tg"}),/Inactive/);
 assert.throws(()=>reserveAdditionalLanguage(args,{...input,evidence:{...evidence,accountKeys:[]}}));
 assert.throws(()=>reserveAdditionalLanguage({...args,ledger:[{content:{id,language:"uz"},status:"pending"}]},input));
 const replay=JSON.parse(JSON.stringify(copy));
 assert.equal(validateLanguageReservations(replay),true);
 replay.expertQueue.languageReservations.push(structuredClone(extra));
 assert.throws(()=>validateLanguageReservations(replay),/Duplicate/);
 assert.deepEqual(languageGaps({...args,language:"tg"}),[]);
});
