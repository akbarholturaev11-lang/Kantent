/** One read-only path for inspecting an exported package. No repair or approval here. */
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {isDeepStrictEqual as equal} from "node:util";
import {pathToFileURL} from "node:url";
import {assertCueTimelineMatches} from "./cue-timeline.mjs";
import {compileCueTimeline} from "./compile-cue-timeline.mjs";
import {compileLiveEvents} from "./live-event-plan.mjs";
import {assertLiveEventTrackReady,lessonTextHash,LIVE_POLICY} from "./live-event-render.mjs";
import {readJson} from "./publication-control.mjs";
import {packageDir} from "./weekly-autopilot.mjs";
import {languageFromCode} from "./language-context.mjs";

export async function fingerprint(file){
  const hash=createHash("sha256");
  for await(const chunk of fs.createReadStream(file))hash.update(chunk);
  return hash.digest("hex");
}

export function drift(episode,saved,calculated){
  if(equal(saved,calculated)){
    assertCueTimelineMatches(episode,saved);
    return [];
  }
  const a=structuredClone(saved),b=structuredClone(calculated);
  const reasons=[];
  for(const [name,keys] of [
    ["cast",["cueSource.storytelling.cast"]],
    ["audio",["audioSha256","cueSource.audioSha256"]],
    ["text",["voiceTextHash"]],
    ["timing",["wordCues","captionSections","scenes","fps"]],
  ]){
    for(const key of keys){
      const parts=key.split("."),field=parts.pop();
      const [x,y]=[a,b].map(src=>parts.reduce((v,k)=>v?.[k],src));
      if(!equal(x?.[field],y?.[field]))reasons.push(name);
      if(x)delete x[field];
      if(y)delete y[field];
    }
  }
  if(!equal(a,b)||!reasons.length)reasons.push("source");
  return [...new Set(reasons)];
}

export async function inspectPackage(root,id,language,platform="instagram"){
  if(!/^[a-z0-9][a-z0-9-]{0,119}$/.test(id)||!["ru","tg","uz"].includes(language)||
    !["instagram","facebook","youtube","tiktok","threads"].includes(platform))throw Error("Invalid package");
  const base=packageDir(root,id,language,platform);
  const local=file=>{
    const real=fs.realpathSync(file);
    if(!real.startsWith(fs.realpathSync(root)+path.sep))throw Error("Outside media root");
    return real;
  };
  const read=name=>readJson(local(path.join(base,name+".json")));
  const episode=read("episode"),saved=read("cue-timeline"),identity=read("content-identity");
  if(episode.id!==id||languageFromCode(episode.languageCode)!==language||identity.language!==language||
      identity.id!==id||identity.platform!==platform||!identity.sourceHash||
      !["id","language","type","sourceHash"].every(k=>episode.contentIdentity?.[k]===identity[k]))
    throw Error("Wrong package source");
  const video=local(path.join(base,"video.mp4"));
  const audio=local(path.join(root,"public",episode.audioSrc));
  const [voiceHash,videoHash]=await Promise.all([fingerprint(audio),fingerprint(video)]);
  if(videoHash!==identity.videoSha256||voiceHash!==episode.audioSha256)throw Error("Package bytes changed");
  const presentationPolicy=readJson(new URL("../content/visual-system.json",import.meta.url)).lessonPresentation;
  const cue=compileCueTimeline(episode,{presentationPolicy});
  assertCueTimelineMatches(episode,cue);
  const stale=drift(episode,saved,cue);
  const plan=await assertLiveEventTrackReady(episode);
  const live=plan?compileLiveEvents({episode,cueTimeline:cue,plan,fps:cue.fps,policy:LIVE_POLICY,lessonTextHash:lessonTextHash(episode)}):null;
  const events=live?.scenes.flatMap(scene=>scene.events)??[];
  return {episode,identity,saved,events,live,video,audio,summary:{id,language,platform,words:saved.wordCues.length,
    events:events.length,stale,publicationAuthorized:false}};
}

if(import.meta.url===pathToFileURL(process.argv[1]??"").href){
  const [root,id,lang,platform]=process.argv.slice(2);
  const {summary}=await inspectPackage(root,id,lang,platform);
  console.log(JSON.stringify(summary));
  if(summary.stale.length)process.exitCode=1;
}
