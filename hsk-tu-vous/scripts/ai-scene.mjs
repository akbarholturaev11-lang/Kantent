/** Spoken-word navigation for the existing agent. Never writes into a source package. */
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {findCue} from "./live-event-plan.mjs";
import {verifyPlatformVideo} from "./render-platform-videos.mjs";
import {checkMix} from "./mix-check.mjs";
import {extractCueFrameBatch} from "./cue-frame-batch.mjs";
import {inspectPackage,fingerprint} from "./ai-media-audit.mjs";
import {readJson,atomicJson,withPublicationLock} from "./publication-control.mjs";
import {digest,assertActive} from "./ai-operations.mjs";

const ceiling=readJson(new URL("../content/visual-system.json",import.meta.url)).proMotion.sound.maxTruePeakDbtp;
export function locate({saved,events},query,scene){
  const cue=query.trim().replace(/\s+(?:degan joy(?:i)?ni|deganda)\s+.*$/iu,"").replace(/^[“"«]|[”"»]$/gu,"");
  if(!cue||cue.length>100)throw Error("Expected spoken phrase");
  const hits=[];
  const {wordCues:words,fps}=saved;
  for(let i=0;i<words.length;i++){
    const hit=findCue(words,cue,i);
    if(!hit)break;
    i=hit.start;
    const startMs=words[i].startMs,endMs=words[hit.end].endMs;
    if(!Number.isFinite(startMs)||!Number.isFinite(endMs)||startMs<0||endMs<=startMs)throw Error("Invalid word timing");
    const frame=Math.round(startMs*fps/1000);
    const event=events.find(e=>frame>=e.from&&frame<e.to);
    if(scene&&scene!==event?.sceneId)continue;
    hits.push({startMs,endMs,frame,scene:event?.sceneId??null,event:event?.id??null,
      cueFrame:event?.cueFrame??null,object:event?.stage.type??null,
      phrase:words.slice(Math.max(0,i-2),hit.end+3).map(w=>w.text).join(" ")});
  }
  if(hits.length!==1)return {reason:hits.length?"ambiguous":"not-found",matches:hits.length,choices:hits.slice(0,3)};
  return hits[0].event?hits[0]:{...hits[0],reason:"no-bound-event"};
}

export function reviewFrames(hit,total){
  const frames=new Set([hit.cueFrame,hit.frame].flatMap(n=>[n-1,n,n+1]));
  if(!Number.isInteger(total)||total<1||![hit.cueFrame,hit.frame].every(n=>Number.isInteger(n)&&n>=0&&n<total))
    throw Error("Invalid frame range");
  return [...frames].filter(n=>n>=0&&n<total).sort((a,b)=>a-b).map(frame=>({frame,stem:"f-"+frame}));
}

export function dependencies({voice,profile,language,words,renderer,fonts,assets,scenes,cta,cover}){
  const sound=digest([voice,profile,language]);
  const pictures=scenes.map((s,i)=>digest([sound,words[i],s,renderer,fonts,assets[i]]));
  const movie=digest([sound,pictures,cta]);
  return {sound,pictures,movie,package:digest([movie,cover])};
}
export function affected(prev,next){
  const changed=new Set();
  for(let i=0;i<Math.max(prev.pictures.length,next.pictures.length);i++){
    if(prev.pictures[i]!==next.pictures[i])for(const j of [i-1,i,i+1])if(j>=0&&j<next.pictures.length)changed.add(j);
  }
  return {voice:prev.sound!==next.sound,review:[...changed],video:prev.movie!==next.movie,
    approval:prev.package!==next.package};
}

export async function intact(dir,requests){
  try{
    const files=requests.flatMap(({stem})=>["full","phone"].map(label=>stem+"-"+label+".png"));
    const manifest=readJson(path.join(dir,"proof.json"));
    if(!manifest.metrics?.voice||!manifest.metrics?.master)return false;
    for(const f of files){
      const file=path.join(dir,f);
      if(!fs.lstatSync(file).isFile()||await fingerprint(file)!==manifest.files[f])return false;
    }
    return files.length>0;
  }catch{return false;}
}
const mix=file=>{const {integratedLufs,truePeakDbtp,ok}=checkMix(file,ceiling);return {integratedLufs,truePeakDbtp,ok};};

export async function inspectScene(root,{id,language,query,scene,platform="instagram",revision,seenEvidence},{outRoot=root}={}){
  const media=await inspectPackage(root,id,language,platform);
  const {episode,events,video,audio,identity,summary}=media;
  const version=digest([identity,events,media.saved]);
  const base={id,language,version,publicationAuthorized:false};
  if(revision&&revision!==version)return {...base,reason:"version-changed"};
  if(summary.stale.length)return {...base,reason:"stale",fields:summary.stale};
  const hit=locate(media,query,scene);
  if(hit.reason)return {...base,...hit};
  const total=episode.scenes.reduce((n,s)=>n+s.durationFrames,0);
  const requests=reviewFrames(hit,total);
  const key=digest([identity.videoSha256,episode.audioSha256,ceiling,requests,total]);
  const folder=path.join(outRoot,"review",".ai-control","frames",key);
  fs.mkdirSync(folder,{recursive:true});
  return withPublicationLock(folder,async()=>{
    assertActive(outRoot,language);
    const start=performance.now();
    let reuse=false,dir;
    for(const name of fs.readdirSync(folder).filter(n=>/^take-[a-z0-9]+$/i.test(n))){
      const candidate=path.join(folder,name);
      if(fs.lstatSync(candidate).isDirectory()&&await intact(candidate,requests)){dir=candidate;reuse=true;break;}
    }
    let metrics;
    if(!reuse){
      await verifyPlatformVideo(video,total);
      metrics={voice:mix(audio),master:mix(video)};
      dir=fs.mkdtempSync(path.join(folder,"take-"));
      await extractCueFrameBatch(video,dir,requests);
    }else metrics=readJson(path.join(dir,"proof.json")).metrics;
    assertActive(outRoot,language);
    const fresh=await inspectPackage(root,id,language,platform);
    if(fresh.summary.stale.length||digest([fresh.identity,fresh.events,fresh.saved])!==version)throw Error("Stale review");
    if(!reuse){
      const files={};
      for(const name of fs.readdirSync(dir))files[name]=await fingerprint(path.join(dir,name));
      atomicJson(path.join(dir,"proof.json"),{files,metrics});
    }
    const proof=readJson(path.join(dir,"proof.json"));
    const evidence=digest([version,requests,proof]);
    if(seenEvidence===evidence)return {...base,event:hit.event,evidence,unchanged:true,requiresModelReview:false};
    const issues=[...(!metrics.master.ok?["final-mix-peak"]:[]),...(!metrics.voice.ok?["source-voice-peak"]:[])];
    return {...base,...hit,evidence,requiresModelReview:true,issues,metrics,frames:requests.map(r=>r.frame),folder:dir,reuse,
      humanReview:["meaning","legibility","naturalness"],elapsedMs:Math.round(performance.now()-start)};
  },{recover:true});
}
if(import.meta.url===pathToFileURL(process.argv[1]??"").href){
  const [root,id,language,query,scene]=process.argv.slice(2);
  console.log(JSON.stringify(await inspectScene(root,{id,language,query,scene},{outRoot:process.cwd()})));
}
