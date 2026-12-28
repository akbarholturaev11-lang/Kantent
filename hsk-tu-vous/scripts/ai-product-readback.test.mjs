import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";import path from "node:path";import os from "node:os";
import {saveProductReadback,publicationCoverage} from "./ai-product-readback.mjs";
const base={version:1,product:"shop",revision:2,from:"2026-12-20T00:00:00.000Z",until:"2026-12-27T00:00:00.000Z",asOf:"2026-12-27T01:00:00.000Z",campaign:"recall-a",source:null,level:"campaign",complete:true,counts:{requests:1,convertedRequests:null,sales:1,refunds:1,revenueMinor:4000,returnedMinor:500,costMinor:4000}};
test("product imports preserve verified results across duplicates, old versions and ambiguous posts",async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"product-proof-"));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const now=new Date("2026-12-27T10:00:00Z"),options={authenticated:true,now};
 await assert.rejects(saveProductReadback(root,"shop",base,{now}),/Authenticated/);
 assert.equal((await saveProductReadback(root,"shop",base,options)).result.outcome.marginMinor,-500);
 assert.equal((await saveProductReadback(root,"shop",base,options)).status,"unchanged");
 for(const patch of [{asOf:"2026-12-26T20:00:00.000Z"},{counts:{...base.counts,sales:2}},{level:"post",source:"lesson-a",asOf:"2026-12-27T01:01:00.000Z"}]){
  await assert.rejects(saveProductReadback(root,"shop",{...base,...patch},options));
 }
 const next={...base,asOf:"2026-12-27T02:00:00.000Z",revision:3};
 await saveProductReadback(root,"shop",next,options);
 await assert.rejects(saveProductReadback(root,"shop",{...next,revision:2,asOf:"2026-12-27T03:00:00.000Z"},options),/revision/);
 assert.equal(JSON.parse(fs.readFileSync(path.join(root,"review/.ai-control/outcomes/shop.json"))).revision,3);
 const historic={status:"published",publishedAt:"2026-12-01T00:00:00Z"};
 const current={...historic,publishedAt:base.from};
 const report=publicationCoverage([historic,current],{from:base.from,until:base.until});
 assert.equal(report.published,1);assert.equal(report.unknown,1);
 assert.deepEqual(historic,{status:"published",publishedAt:"2026-12-01T00:00:00Z"});
});
