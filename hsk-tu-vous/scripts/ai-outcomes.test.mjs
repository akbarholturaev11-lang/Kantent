import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {attribution,validateAggregate,outcome,productResult} from "./ai-outcomes.mjs";
const now=new Date("2026-12-27T08:00:00.000Z");
const shop={version:1,product:"shop",revision:1,level:"campaign",campaign:"recall-01",source:null,
 from:"2026-12-20T00:00:00.000Z",until:"2026-12-27T00:00:00.000Z",asOf:"2026-12-27T01:00:00.000Z",complete:true,
 counts:{requests:3,convertedRequests:1,sales:2,refunds:1,revenueMinor:4000,returnedMinor:200,costMinor:4200}};
test("bind an authenticated post once, do not collapse accounts, profiles or conflicting links into post credit",()=>{
 const a={link:"lesson-uz-a",campaign:"recall-01",source:"uz-a",postId:"a",platform:"youtube",account:"one",revision:1,verified:true};
 const b={...a,account:"two",link:"lesson-uz-b"};
 const level=(links,rows=[a,b])=>attribution(links,rows).level;
 assert.equal(level([a.link,a.link]),"post");
 assert.equal(level([a.link,b.link]),"campaign");
 assert.equal(level([a.link],[a,{...b,link:a.link}]),"campaign");
 assert.equal(level([a.link],[{...a,profile:"uz-main"}]),"profile");
 assert.equal(level([a.link,b.link],[a,{...b,campaign:"other"}]),"unknown");
 assert.equal(level([]),"unknown");assert.equal(level(["bad"]),"unknown");
 assert.equal(level([a.link],[{...a,verified:false}]),"unknown");
});
test("refuse personal fields at every depth without copying them to errors",()=>{
 for(const a of [{...shop,email:"private"},{...shop,counts:{...shop.counts,user:"private"}},{...shop,source:"private"},
   {...shop,campaign:"tel123456789"},{...shop,from:shop.until},{...shop,revision:0},{...shop,counts:{...shop.counts,sales:-1}}])
  assert.throws(()=>validateAggregate(a,"shop"),/^Error: Rejected product aggregate$/);
});
test("local reports isolate outage, zero denominators, incomplete coverage, delay, cost and negative contribution",t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"counts-"));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,"review/.ai-control/outcomes");fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,"shop.json"),JSON.stringify(shop));
 assert.equal(productResult(root,"shop",now).outcome.marginMinor,-400);
 assert.equal(productResult(root,"hsk-ai",now).outcome,null);
 assert.equal(outcome({...shop,counts:{...shop.counts,costMinor:null}},"shop",now).outcome.marginMinor,null);
 assert.equal(outcome({...shop,complete:false},"shop",now).outcome,null);
 assert.equal(outcome(shop,"shop",new Date("2026-12-29")).outcome,null);
 const learning={...shop,product:"hsk-ai",counts:{learners:1,firstLesson:1,testCompleted:0,d7Eligible:0,d7:0,firstPro:null,renewals:0}};
 const out=outcome(learning,"hsk-ai",now).outcome;
 assert.equal(out.returnDay7.value,null);assert.equal(out.practice.value,0);assert.equal(out.pro.value,null);
 assert.throws(()=>outcome({...learning,counts:{...learning.counts,firstPro:2}},"hsk-ai",now));
});
