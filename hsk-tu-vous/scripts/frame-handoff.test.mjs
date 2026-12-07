import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {buildHandoff,handoffRows,importOwnerFrame} from "./frame-handoff.mjs";
const assets=["accepted","missing","rejected","inspect"].map(name=>({name,prompt:"Realistic text-free background for this scene.",aspectRatio:"9:16"}));
const manifest={episodeId:"lesson-a",model:"test/model",style:"Realistic background for a professional educational lesson.",assets};
const hash="a".repeat(64);
test("batch requests only missing/rejected frames, never accepted frames",()=>{
 const review={frames:[{name:"accepted",sha256:hash,failures:[],visual:{}},{name:"missing",failures:["missing file"]},{name:"rejected",sha256:hash,failures:[]},{name:"inspect",sha256:hash,failures:[]}]};
 const rejection={episodeId:"lesson-a",name:"rejected",sha256:hash,reason:"wrong object",correctedPrompt:"Show the correct object on the left in the same room."};
 const rows=handoffRows(manifest,review,[rejection]);
 assert.deepEqual(rows.map(r=>[r.asset.name,r.state]),[["missing","missing"],["rejected","rejected"],["inspect","inspect-existing"]]);
 assert.equal(rows[1].correctedPrompt,rejection.correctedPrompt);
 assert.throws(()=>handoffRows(manifest,review,[{...rejection,sha256:"b".repeat(64)}]),/exact rejected frame hash/);
});
test("owner import preserves accepted art and approved history",async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),"owner-frames-"));
 try{
  await fs.mkdir(path.join(root,"content","lesson-art"),{recursive:true});
  await fs.writeFile(path.join(root,"content","lesson-art","lesson-a.json"),JSON.stringify(manifest));
  const source=path.join(root,"source.jpg");
  execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","testsrc2=size=1080x1920:rate=1","-frames:v","1","-threads","1",source]);
  const result=await importOwnerFrame({root,id:"lesson-a",name:"accepted",source});
  assert.equal(result.state,"visual-review-required");
  const provPath=path.join(root,"public","lesson-art","lesson-a","provenance.json");
  const prov=JSON.parse(await fs.readFile(provPath,"utf8"));
  assert.equal(prov.assets.accepted.provider,"owner-supplied");
  assert.equal(prov.assets.accepted.visual,undefined);
  prov.assets.accepted.visual={sha256:result.sha256};
  await fs.writeFile(provPath,JSON.stringify(prov));
  await assert.rejects(importOwnerFrame({root,id:"lesson-a",name:"accepted",source}),/Accepted frame/);
  await fs.mkdir(path.join(root,"content","feedback"),{recursive:true});
  await fs.writeFile(path.join(root,"content","feedback","publications.json"),JSON.stringify({records:[{content:{id:"lesson-a"}}]}));
  await assert.rejects(importOwnerFrame({root,id:"lesson-a",name:"missing",source}),/Protected approved/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test("buildHandoff skips generated lesson-art blockers for active live-event episodes",async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),"live-handoff-"));
 try{
  await fs.mkdir(path.join(root,"content"),{recursive:true});
  await fs.writeFile(path.join(root,"content","visual-system.json"),JSON.stringify({liveEventMotion:{styleId:"live-event-v1",enabled:true,effectiveFromDate:"2026-12-07"}}));
  await fs.writeFile(path.join(root,"content","calendar.json"),JSON.stringify({items:[{id:"live-lesson-20261208",date:"2026-12-08"}]}));
  const out=path.join(root,"frame-prompts.md");
  const summary=await buildHandoff({ids:["live-lesson-20261208"],out,root});
  assert.equal(summary.requested,0);
  assert.equal(summary.blockers,0);
  const text=await fs.readFile(out,"utf8");
  assert.match(text,/Live-event motion active from 2026-12-07/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
