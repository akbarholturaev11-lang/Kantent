import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {professionalCoverage} from "./professional-coverage.mjs";
const route=JSON.parse(fs.readFileSync(new URL("../content/publication-destinations.json",import.meta.url))).expertDuplicateDestinations;
const start="2099-12-28",now=Date.parse("2099-12-27T04:00:00+08:00");
// Synthetic deterministic receipts: actual bookings can legitimately be
// reconciled, failed or extended; regressions must not lock live ledger history.
const config={...structuredClone(route),dailyProgram:undefined,reservations:[]},records=[];
for(let i=0;i<7;i++)for(const [platform,accountId] of Object.entries({instagram:"6b145c28edc5856a8dab2afe",tiktok:"6b145e03f40382cce6b48cc2"})){
 const date=new Date(Date.parse(start+"T00:00:00Z")+i*86400000).toISOString().slice(0,10);
 const scheduledFor=date+"T18:00:00+08:00",episodeId="expert-coverage-fixture-"+i,contentHash="a".repeat(64),contentVersionId=episodeId+"-"+contentHash.slice(0,24),videoSha256="b".repeat(64);
 config.reservations.push({episodeId,platform,accountId,scheduledFor,contentHash,contentVersionId,videoSha256});
 records.push({content:{id:episodeId,type:"expert",language:"ru"},platform,accountId,scheduledFor,contentHash,contentVersionId,videoSha256,approvedVideoSha256:videoSha256,endingPolicy:"no-cta",zernioPostId:"fixture-"+platform+"-"+i,status:"scheduled",approvedAt:"2099-12-26T00:00:00Z",verifiedAt:"2099-12-26T01:00:00Z",source:{provider:"Zernio"}});
}
const check=(c=config,r=records,s=start,n=now)=>professionalCoverage({config:c,records:r,start:s,now:n});
const first=r=>r.platform==="instagram"&&r.accountId==="6b145c28edc5856a8dab2afe"&&Date.parse(r.scheduledFor)===Date.parse(start+"T18:00:00+08:00");
test("primary-only restored workspace reports an unconfigured Professional route without inventing slots",()=>{
 const r=professionalCoverage({start,records:[],now});
 assert.equal(r.status,"not-configured");assert.equal(r.reason,"canonical-route-required");
 assert.equal(r.publicationAuthorized,false);assert.deepEqual(r.rows,[]);
});
test("exact route and synthetic seven-day week cover both accounts and catch the next week",()=>{
 assert.equal(config.preferredShanghaiTime,"18:00");
 const covered=check();assert.equal(covered.covered,14);assert.equal(covered.publicationAuthorized,false);
 const uncovered=check({...config,reservations:[]},[],"2100-01-04");assert.equal(uncovered.gaps.length,14);
 assert.ok(uncovered.gaps.every(x=>x.reason==="missing-reservation"));
});
test("reservations alone, wrong time, wrong lane and duplicate receipts do not count",()=>{
 const c=structuredClone(config),r=structuredClone(records),receipt=r.find(first);
 assert.equal(check(c,r.filter(x=>!first(x))).gaps[0].reason,"missing-provider-receipt");
 receipt.scheduledFor=start+"T16:00:00+08:00";
 assert.equal(check(c,r).gaps[0].reason,"receipt-not-18-shanghai");
 receipt.scheduledFor=start+"T18:00:00+08:00";
 receipt.content.type="lesson";
 assert.equal(check(c,r).gaps[0].reason,"unverified-or-mismatched-receipt");
 receipt.content.type="expert";r.push({...receipt});
 assert.equal(check(c,r).gaps[0].reason,"duplicate-receipts");
});
test("both exact targets are mandatory and missing or malformed bookings fail closed",()=>{
 const c=structuredClone(config),r=structuredClone(records);
 const firstTikTok=r.find(x=>x.platform==="tiktok"&&x.scheduledFor===start+"T18:00:00+08:00");
 let gap=check(c,r.filter(x=>x.zernioPostId!==firstTikTok.zernioPostId)).gaps[0];
 assert.equal(gap.platform,"tiktok");assert.equal(gap.reason,"missing-provider-receipt");
 const res=c.reservations.find(first),receipt=r.find(first);
 res.scheduledFor=start+"T16:00:00+08:00";
 assert.equal(check(c,r).gaps[0].reason,"reservation-not-18-shanghai");
 res.scheduledFor=start+"T18:00:00+08:00";c.reservations.push({...res});
 assert.equal(check(c,r).gaps[0].reason,"duplicate-reservations");
 c.reservations.pop();receipt.approvedVideoSha256="c".repeat(64);
 assert.equal(check(c,r).gaps[0].reason,"unverified-or-mismatched-receipt");
});
test("failed, unauthorized and elapsed bookings are explicitly gaps",()=>{
 const c=structuredClone(config),r=structuredClone(records),receipt=r.find(first);
 for(const status of ["failed","processing","needs_reconnection","unknown"]){receipt.status=status;assert.equal(check(c,r).gaps[0].reason,"provider-status-"+status);}
 receipt.status="scheduled";
 assert.equal(check(c,r,start,Date.parse(start+"T18:30:00+08:00")).gaps[0].reason,"elapsed-slot-needs-live-reconciliation");
 c.platforms.instagram.ownerAuthorized=false;
 assert.equal(check(c,r).gaps[0].reason,"canonical-route-blocked");
});
