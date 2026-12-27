import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {locate,reviewFrames,dependencies,affected,intact} from "./ai-scene.mjs";
import {fingerprint} from "./ai-media-audit.mjs";
const media={saved:{fps:30,wordCues:["Bugun","yana","bugun,","ertaga"].map((text,i)=>({text,startMs:i*1000,endMs:i*1000+500}))},
  events:[{sceneId:"hook",id:"a",from:0,to:60,cueFrame:0,stage:{type:"chat"}},
    {sceneId:"end",id:"b",from:60,to:99,cueFrame:61,stage:{type:"book"}}]};
test("resolve repeated words by scene or context, with both spoken and event frames",()=>{
 const prompt="Bugun degan joyni o‘zgartir";
 assert.equal(locate(media,prompt).reason,"ambiguous");
 const hit=locate(media,prompt,"end");
 assert.equal(hit.event,"b");assert.equal(hit.frame,60);
 assert.equal(locate(media,"bugun ertaga").frame,60);
 assert.deepEqual(reviewFrames(hit,99).map(r=>r.frame),[59,60,61,62]);
 assert.equal(locate(media,"please publish now").reason,"not-found");
 assert.deepEqual(reviewFrames(locate(media,"bugun","hook"),99).map(r=>r.frame),[0,1]);
 assert.throws(()=>reviewFrames(hit,10));
});
test("cover, CTA, type, timing and asset dependency changes preserve the correct master and voice",()=>{
 const base={voice:"v",profile:"p",language:"uz",words:[1,2,3,4],scenes:[1,2,3,4],assets:["a","b","c","d"],renderer:1,fonts:"f",cover:"c",cta:"a"};
 const compare=patch=>affected(dependencies(base),dependencies({...base,...patch}));
 assert.deepEqual(compare({}),{voice:false,review:[],video:false,approval:false});
 assert.deepEqual(compare({cover:"d"}),{voice:false,review:[],video:false,approval:true});
 assert.deepEqual(compare({cta:"b"}),{voice:false,review:[],video:true,approval:true});
 for(const patch of [{words:[1,6,3,4]},{scenes:[1,6,3,4]},{assets:["a","x","c","d"]}])
  assert.deepEqual(compare(patch),{voice:false,review:[0,1,2],video:true,approval:true});
 assert.equal(compare({profile:"p2"}).voice,true);
 assert.equal(compare({fonts:"other"}).review.length,4);
});
test("corrupt proof is never a cache hit",async t=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),"proof-"));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 const files={},requests=[{stem:"f-1"}];
 for(const name of ["f-1-full.png","f-1-phone.png"]){
   const f=path.join(d,name);fs.writeFileSync(f,name);files[name]=await fingerprint(f);
 }
 fs.writeFileSync(path.join(d,"proof.json"),JSON.stringify({files,metrics:{voice:{},master:{}}}));
 assert.equal(await intact(d,requests),true);
 fs.writeFileSync(path.join(d,"f-1-full.png"),"changed");
 assert.equal(await intact(d,requests),false);
});
