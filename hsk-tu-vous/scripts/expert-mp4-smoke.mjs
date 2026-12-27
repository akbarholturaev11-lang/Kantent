/** Real renderer smoke. Synthetic tone + colored JPEG fixtures only.
 * No TTS, STT, real source/profile changes, or publication. */
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {PROJECT_ROOT,narrationHash} from "./lib.mjs";
import {compileCueTimeline} from "./compile-cue-timeline.mjs";
import {lessonTextHash,liveEventTrackPath,assertLiveEventTrackReady,liveEventRenderProps} from "./live-event-render.mjs";
import {prepareExportEpisodes} from "./platform-exports.mjs";
import {reviewVideoPlatforms} from "./video-credentials.mjs";
import {languageFromCode} from "./language-context.mjs";
import {retainDraft,discardDraft} from "./ai-render-cache.mjs";
import {renderSharedPlatformVideos,verifyPlatformVideo} from "./render-platform-videos.mjs";
const output=process.argv[2];
if(!output||!path.isAbsolute(output))throw Error("Usage: expert-mp4-smoke.mjs /absolute/output");
const id="expert-ci-smoke-"+process.pid,publicRoot=path.join(PROJECT_ROOT,"public");
const art=path.join(publicRoot,"lesson-art",id),toneRel="generated/"+id+".wav",tone=path.join(publicRoot,toneRel);
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
function ff(args){const p=spawnSync("ffmpeg",["-nostdin","-hide_banner","-loglevel","error","-y",...args],{encoding:"utf8"});if(p.error||p.status!==0)throw Error(p.stderr||String(p.error));}
const tracks=[];
await fs.mkdir(art,{recursive:true});await fs.mkdir(path.dirname(tone),{recursive:true});
try{
 for(const [n,color] of ["0x214B59","0xA36B42","0x314C38","0x674D71"].entries())ff(["-f","lavfi","-i","color=c="+color+":s=360x640","-frames:v","1","-threads","1",path.join(art,"shot-"+(n+1)+".jpg")]);
 ff(["-f","lavfi","-i","sine=frequency=440:duration=4","-ar","24000","-ac","1",tone]);
 const audioSha256=hash(await fs.readFile(tone));
 for(const [locale,phrases] of [["ru-RU",["Слушай","Повтори слово","Проверь"]],["tg-TJ",["Гӯш кун","Калимаро такрор кун","Бисанҷ"]],["uz-UZ",["Tingla","So‘zni takrorla","Tekshir"]]]){
  const captions=[],scenes=[];
  const durations=[30,60,30],kinds=["hook","solution","takeaway"];let startMs=0,shotNumber=1;
  for(let i=0;i<3;i++){
   const words=phrases[i].split(" "),durationFrames=durations[i],span=durationFrames*1000/30;
   const step=(span-100)/words.length;
   words.forEach((text,k)=>captions.push({text,startMs:startMs+50+Math.round(k*step),endMs:startMs+50+Math.round((k+0.8)*step)}));
   const cueWords=i===1?[words[0],words.at(-1)]:[words[0]];
   const expertShots=cueWords.map((cueText,k)=>({id:"shot-"+shotNumber,cueText,...(i===1&&words[0]===words.at(-1)?{cueOccurrence:k?words.length:1}:{}),assetPath:"lesson-art/"+id+"/shot-"+shotNumber++ +".jpg",action:"synthetic visual cue",focalSubject:"test color",...(i===0?{headline:phrases[0]}:{})}));
   scenes.push({id:kinds[i],kind:kinds[i],headline:phrases[i],narration:phrases[i],captionStyleId:"pill",startMs,endMs:startMs+span,durationFrames,expertShots});startMs+=span;
  }
  const episode={id,kind:"expert",date:null,title:"Expert CI only",languageCode:locale,motionDesignStyle:"expert-editorial-v1",captionSource:"gemini-word-timestamps",audioSrc:toneRel,audioDurationMs:4000,audioSha256,captions,scenes};
  episode.voiceTextHash=narrationHash(episode);
  // Undated Expert episodes now use live-event motion. Exercise its actual
  // required source track, not a backdated legacy render or a bypass.
  const trackPath=liveEventTrackPath(episode);
  // Drawable kinds only: the video's object stage cannot draw the cover-only `open-book`.
  const stageKinds=["cup","book","bag","phone"];
  const plan={schemaVersion:1,episodeId:id,language:locale,lessonTextHash:lessonTextHash(episode),
   cover:{title:phrases[0],mood:"dark",cast:{id:"panda",mood:"talk"},stage:{type:"object",kind:"open-book"}},cta:[],
   scenes:Object.fromEntries(scenes.map((scene,i)=>{const words=scene.narration.split(" ");const cues=i===1?[words[0],words.at(-1)]:[words[0]];return [scene.id,cues.map((cue,k)=>({cue,mood:"dark",headline:cue,stage:{type:"object",kind:stageKinds[i===2?3:i+k]},caption:false}))];}))};
  // Four different drawn objects and no text cards, so the computed scene gate
  // (owner rule 2026-12-08, scripts/live-event-scenes.mjs) passes on its merits.
  await fs.mkdir(path.dirname(trackPath),{recursive:true});
  await fs.writeFile(trackPath,JSON.stringify(plan),{flag:"wx"});tracks.push(trackPath);
  await assertLiveEventTrackReady(episode);
  const cueTimeline=compileCueTimeline(episode);
  const {liveEvents}=await liveEventRenderProps({episode,cueTimeline,frames:120});
  const events=liveEvents.scenes[1].events;
  if(events.length!==2||events[1].from<=events[0].from)throw Error("Missing speech-bound live-event change");
  const {episodes,registrations}=prepareExportEpisodes(episode,null);
  if(registrations.length||JSON.stringify(Object.keys(episodes))!==JSON.stringify(reviewVideoPlatforms(languageFromCode(locale))))throw Error("Unexpected CTA or export count");
  const folder=path.join(output,locale),outputs=Object.fromEntries(Object.keys(episodes).map(p=>[p,path.join(folder,p+".mp4")]));
  const draft={},job={episodes,outputs,workDir:path.join(folder,"work"),cueTimeline,renderOptions:["--concurrency","1"]};
  const result=await renderSharedPlatformVideos({...job,draft});
  if(result.totalFrames!==120)throw Error("Unexpected Expert frame count");
  const hashes=[];
  for(const file of Object.values(outputs)){await verifyPlatformVideo(file,120);const bytes=await fs.readFile(file);if(bytes.length<8000)throw Error("Missing real MP4");hashes.push(hash(bytes));}
  if(new Set(hashes).size!==1)throw Error("Expert platform video bytes differ");
  if(!draft.key)throw Error("Missing live-event render fingerprint");
  const platformPackages=Object.fromEntries(Object.entries(outputs).map(([p,video])=>[p,{video,videoSha256:hashes[0]}]));
  const statusFile=path.join(folder,"status.json");
  await fs.writeFile(statusFile,JSON.stringify({stage:"rendered-pending-owner-approval",renderInputSha256:draft.key,platformPackages}),{flag:"wx"});
  for(const title of [plan.cover.title,phrases[2]]){
    const saved=await retainDraft(folder,outputs);
    try{
      await fs.writeFile(trackPath,JSON.stringify({...plan,cover:{...plan.cover,title}}));
      await renderSharedPlatformVideos({...job,draft:saved,execute:async args=>{
        if(args[0]!=="ffprobe")throw Error("Repeated browser render on matching video");
        return spawnSync("ffprobe",args.slice(1),{encoding:"utf8"}).stdout;
      }});
      if(!saved.reused||saved.key!==draft.key)throw Error("No cache hit on identical or cover-only change");
    }finally{await discardDraft(saved);}
  }
  await fs.rm(statusFile);
  console.log(locale+": real synthetic Expert MP4, 120 frames, "+Object.keys(episodes).length+" byte-identical platform exports; no API or publication.");
 }
}finally{for(const track of tracks)await fs.rm(track,{force:true});await fs.rm(art,{recursive:true,force:true});await fs.rm(tone,{force:true});}
