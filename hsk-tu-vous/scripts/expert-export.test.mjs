import test from "node:test";import assert from "node:assert/strict";
import fs from "node:fs/promises";import os from "node:os";import path from "node:path";
import {prepareExportEpisodes,expertExportIdentity,requireApprovedPlatformPackages,requirePlatformPackage,platformPackagePaths,videoHash} from "./platform-exports.mjs";
import {episodeContentHash,reviewDir,writeJson} from "./lib.mjs";
import {renderSharedPlatformVideos} from "./render-platform-videos.mjs";
import {planVideoCover} from "./video-cover.mjs";
import {cueTimelineSource} from "./cue-timeline.mjs";
const base={id:"expert-export-fixture",kind:"expert",languageCode:"ru-RU",title:"Test",motionDesignStyle:"expert-editorial-v1",voiceTextHash:"test",scenes:["hook","body","end"].map(kind=>({id:kind,kind,headline:"Test",narration:"слово",durationFrames:30,expertShots:[{id:kind,cueText:"слово",assetPath:"lesson-art/expert-export-fixture/"+kind+".jpg",focalSubject:"book",action:"open"}]}))};
test("five identical RU CTA-free packages, zero experiments, cover from real shot",async()=>{
 const {episodes,registrations}=prepareExportEpisodes(base,null);
 assert.deepEqual(Object.keys(episodes).sort(),["facebook","instagram","threads","tiktok","youtube"]);assert.deepEqual(registrations,[]);
 for(const e of Object.values(episodes))assert.deepEqual(e,base);
 const identity=expertExportIdentity(base);assert.equal(identity.endingPolicy,"no-cta");assert.equal(identity.ctaExperimentId,undefined);
 assert.notEqual(expertExportIdentity({...base,title:"changed"}).contentVersionId,identity.contentVersionId);
 assert.throws(()=>prepareExportEpisodes({...base,cta:"bad"},null));
 assert.equal(planVideoCover(base).background,base.scenes[0].expertShots[0].assetPath);
 // The owner enabled the route; an absent exact approval must still fail.
 await assert.rejects(requireApprovedPlatformPackages(base,{},{}),/Expert approval identity is stale/);
});
test("shared renderer invokes one master render and copies exact bytes to each platform",async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),"expert-export-"));
 try{
  const {episodes}=prepareExportEpisodes(base,null),outputs=Object.fromEntries(Object.keys(episodes).map(p=>[p,path.join(dir,p,"video.mp4")]));
  const timeline={schemaVersion:1,episodeId:base.id,languageCode:base.languageCode,fps:30,voiceTextHash:base.voiceTextHash,audioSha256:null,wordCues:[],cueSource:cueTimelineSource(base),scenes:base.scenes.map(s=>({sceneId:s.id}))};
  let renders=0;
  const execute=async args=>{
   if(args[0]==="render"){renders++;await fs.writeFile(args[3],"synthetic master");return "";}
   if(args[0]==="ffprobe")return JSON.stringify({streams:[{codec_type:"video",codec_name:"h264",width:1080,height:1920,pix_fmt:"yuv420p",color_space:"bt709",r_frame_rate:"30/1",nb_frames:"90",duration:"3"},{codec_type:"audio",codec_name:"aac",duration:"3"}]});
   throw Error("Unexpected command "+args[0]);
  };
  await renderSharedPlatformVideos({episodes,outputs,workDir:path.join(dir,"work"),cueTimeline:timeline,execute,log:()=>{}});
  assert.equal(renders,1);for(const file of Object.values(outputs))assert.equal(await fs.readFile(file,"utf8"),"synthetic master");
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test("Expert review package rejects changed post, captions, video, cover and stale identity",async()=>{
 const episode={...structuredClone(base),id:"expert-export-hash-"+process.pid};
 for(const s of episode.scenes)for(const shot of s.expertShots)shot.assetPath=shot.assetPath.replace(base.id,episode.id);
 const {episodes}=prepareExportEpisodes(episode,null),status={platformPackages:{}},hash=episodeContentHash(episode);
 try{
  for(const [platform,variant] of Object.entries(episodes)){
   const f=platformPackagePaths(episode.id,platform);
   await writeJson(f.episode,variant);
   for(const [name,content] of [["video","same-video"],["cover","same-cover"],["post","caption-"+platform],["captions","same-srt"]])await fs.writeFile(f[name],content);
   status.platformPackages[platform]={...f,...expertExportIdentity(variant),contentHash:hash,baseContentHash:hash,videoSha256:await videoHash(f.video),coverSha256:await videoHash(f.cover),postSha256:await videoHash(f.post),captionsSha256:await videoHash(f.captions)};
  }
  const f=await requirePlatformPackage(episode,status,"tiktok");assert.equal(f.endingPolicy,"no-cta");assert.equal(f.videoSha256,status.platformPackages.instagram.videoSha256);
  for(const field of ["post","captions","video","cover"]){
   const original=await fs.readFile(f[field]);await fs.writeFile(f[field],"tampered");
   await assert.rejects(requirePlatformPackage(episode,status,"tiktok"));
   await fs.writeFile(f[field],original);
  }
  status.platformPackages.tiktok.contentVersionId="wrong";await assert.rejects(requirePlatformPackage(episode,status,"tiktok"));
 }finally{await fs.rm(reviewDir(episode.id),{recursive:true,force:true});}
});
