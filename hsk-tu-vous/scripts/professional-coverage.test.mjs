import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {professionalCoverage} from "./professional-coverage.mjs";
const config=JSON.parse(fs.readFileSync(new URL("../content/publication-destinations.json",import.meta.url))).expertDuplicateDestinations;
const records=JSON.parse(fs.readFileSync(new URL("../content/feedback/publications.json",import.meta.url))).records;
const start="2026-12-28",now=Date.parse("2026-12-27T04:00:00+08:00");
const check=(c=config,r=records,s=start,n=now)=>professionalCoverage({config:c,records:r,start:s,now:n});
const first=r=>r.platform==="instagram"&&r.accountId==="6b145c28edc5856a8dab2afe"&&Date.parse(r.scheduledFor)===Date.parse(start+"T18:00:00+08:00");
test("exact canonical week covers both accounts and independently catches next week",()=>{
 assert.equal(config.preferredShanghaiTime,"18:00");
 const covered=check();assert.equal(covered.covered,14);assert.equal(covered.publicationAuthorized,false);
 const uncovered=check({...config,reservations:[]},[],"2027-01-04");assert.equal(uncovered.gaps.length,14);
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
test("failed, unauthorized and elapsed bookings are explicitly gaps",()=>{
 const c=structuredClone(config),r=structuredClone(records),receipt=r.find(first);
 receipt.status="failed";assert.equal(check(c,r).gaps[0].reason,"provider-status-failed");
 receipt.status="scheduled";
 assert.equal(check(c,r,start,Date.parse(start+"T18:30:00+08:00")).gaps[0].reason,"elapsed-slot-needs-live-reconciliation");
 c.platforms.instagram.ownerAuthorized=false;
 assert.equal(check(c,r).gaps[0].reason,"canonical-route-blocked");
});
