import assert from "node:assert/strict";
import {test} from "node:test";
import {weeklyEvidence,coverage} from "./ai-weekly.mjs";
import {readJson} from "./publication-control.mjs";

const policy=readJson(new URL("../content/hook-lab.json",import.meta.url)).policy;
const expert={goalPrimaryMetric:"views",language:"uz",views:777,window:"lifetime",contentId:"expert-01",
  platform:"instagram",accountUsername:"test",contentType:"expert",sourceHash:"v",durationBand:"30-35s",publishedAt:"2026-12-01T00:00:00Z"};
test("a missing metric stays missing, zero stays zero and the report keeps windows separate",()=>{
 const series={...expert,contentType:"series-part",goalPrimaryMetric:"followsPer1000Views"};
 const c=coverage([expert,series,{...series,followsPer1000Views:0},{...series,window:"24h"},{...series,platform:"youtube",window:"7d"}]);
 assert.deepEqual(c.windows,{lifetime:3,"24h":1,"7d":1});
 const s=c.byRoute.find(r=>r.format==="series-part"&&r.window==="lifetime");
 assert.equal(s.total,2);assert.equal(s.known,1);assert.equal(s.missing,1);
});
test("an Expert proposal stays in one account and no support topic is invented",()=>{
 const data={posts:[expert,{...expert,language:"ru",accountUsername:"other"}]};
 const report=weeklyEvidence("/no-export",data,policy,new Date(),"uz");
 assert.equal(report.idea,null);assert.equal(report.candidate.account,"test");assert.equal(report.candidate.language,"uz");
 assert.equal(report.candidate.stage,"proposal-only");assert.equal(report.decision,"no-automatic-winner");
 assert.equal(report.calendarChanged,false);assert.equal(report.discovery.countsAsFixedWindow,false);
 assert.equal(report.lines.length,3);assert.ok(report.products.every(x=>x.outcome===null));
 assert.throws(()=>weeklyEvidence("/no-export",data,policy,new Date(),"uz",{report:{},validation:{}}));
});
