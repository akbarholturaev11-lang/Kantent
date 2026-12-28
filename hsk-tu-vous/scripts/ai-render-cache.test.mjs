import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import os from "node:os";
import path from "node:path";
import {retainDraft,discardDraft,reuseDraft,renderInputHash} from "./ai-render-cache.mjs";

function fixture(t){
  const root=mkdtempSync(path.join(os.tmpdir(),"render-proof-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const write=(file,bytes)=>{
    const name=path.join(root,file);
    mkdirSync(path.dirname(name),{recursive:true});
    writeFileSync(name,bytes);
    return name;
  };
  return {root,write};
}

test("replay checks hashes before copying, discards corrupt output and holds approved media",async t=>{
  const {root,write}=fixture(t);
  const video=write("video.mp4","test-media"),outputs={instagram:video};
  const videoSha256=createHash("sha256").update("test-media").digest("hex");
  const status={stage:"rendered-pending-owner-approval",renderInputSha256:"key",platformPackages:{instagram:{video,videoSha256}}};
  write("status.json",JSON.stringify(status));
  const memo=await retainDraft(root,outputs);
  rmSync(video);
  let checks=0;
  const verify=async()=>{checks++;};
  assert.equal(await reuseDraft(memo,"other",outputs,verify),false);
  assert.equal(await reuseDraft(memo,"key",outputs,()=>{throw Error("bad codec");}),false);
  assert.equal(await reuseDraft(memo,"key",outputs,verify),true);
  assert.equal(readFileSync(video,"utf8"),"test-media");
  writeFileSync(memo.previous.files.instagram.file,"damaged");
  assert.equal(await reuseDraft(memo,"key",outputs,verify),false);
  assert.equal(checks,1);
  await discardDraft(memo);
  write("status.json",JSON.stringify({...status,stage:"owner-approved-for-zernio-publishing"}));
  assert.deepEqual(await retainDraft(root,outputs),{});
  write("status.json",JSON.stringify(status));write("video.mp4","broken");
  assert.deepEqual(await retainDraft(root,outputs),{});
});

test("compiled timeline, host fonts, pictures, renderer and audio invalidate the render independently",async t=>{
  const {root,write}=fixture(t);
  for(const name of ["package-lock.json","remotion.config.ts","content/visual-system.json","content/meaning-visuals.json",
    "content/semantic-visual-system.json","content/characters/hsk-ai-characters.json","src/font.woff2","scripts/renderer.mjs",
    "public/branding/logo.png","public/sfx/tap.wav","public/photo.jpg","public/generated/voice.mp3"])write(name,"original");
  const props={motionVersion:3,liveEvents:{frame:5,image:"photo.jpg"},episode:{audioSrc:"generated/voice.mp3"}};
  const key=(p=props,fonts="first")=>renderInputHash(root,[p],[],()=>fonts);
  const initial=await key();
  assert.ok(initial);assert.equal(await key({}),null);
  write("content/live-events/cover.json","new title");
  assert.equal(await key(),initial);
  assert.notEqual(await key(props,"new font"),initial);
  assert.notEqual(await key({...props,liveEvents:{...props.liveEvents,frame:6}}),initial);
  for(const name of ["src/font.woff2","scripts/renderer.mjs","public/photo.jpg","public/generated/voice.mp3"]){
    write(name,"changed");assert.notEqual(await key(),initial);write(name,"original");
  }
  assert.equal(await key(),initial);
});
