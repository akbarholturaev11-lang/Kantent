/** Local unapproved side-by-side proof. Only the two changed events and their exits are rendered. */
import path from "node:path";
import fs from "node:fs";
import {fileURLToPath,pathToFileURL} from "node:url";
import {execFileSync} from "node:child_process";
import {assertUnpostedComparison} from "./publication-ledger.mjs";
import {loadValidCodexSoundKitDecision} from "./codex-soundkit-test.mjs";
import {verifyPlatformVideo} from "./render-platform-videos.mjs";
import {inspectPackage,fingerprint} from "./ai-media-audit.mjs";
import {locate,reviewFrames} from "./ai-scene.mjs";
import {extractCueFrameBatch} from "./cue-frame-batch.mjs";
import {assertActive,digest} from "./ai-operations.mjs";
import {atomicJson,readJson,withPublicationLock} from "./publication-control.mjs";
import {measured} from "./ai-usage.mjs";
import {LIVE_POLICY} from "./live-event-render.mjs";
import {checkMix} from "./mix-check.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
const id="expert-spaced-review",language="uz";
const ff=args=>execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-nostdin","-n",...args],{encoding:"utf8",timeout:300000});
const audioHash=file=>ff(["-i",file,"-map","0:a:0","-c","copy","-f","hash","-"]).trim();

export function recallPlan(media){
  if(media.summary.stale.length||media.summary.id!==id||media.summary.language!==language||media.saved.fps!==30)
    throw Error("Expected a current UZ review and imported timestamps");
  const hits=["boshqa","bugun","ertaga","uch","yetti","tarjimaga","o‘zing"].map(w=>locate(media,w,"takeaway"));
  if(hits.some((h,i)=>h.reason||!Number.isInteger(h.frame)||i>0&&h.frame<=hits[i-1].frame))
    throw Error("Missing, repeated or out-of-order recall cue");
  const ids=[...new Set(hits.map(h=>h.event))];
  const [a,b]=ids.map(k=>media.events.find(e=>e.id===k));
  if(ids.length!==2||a.to!==b.from||hits.slice(0,5).some(h=>h.event!==a.id))
    throw Error("Review intervals and recall must be two adjacent events");
  const total=media.events.at(-1).to;
  const from=a.from,to=Math.min(total,b.to+LIVE_POLICY.exitFrames);
  const frames=[...new Set(hits.flatMap(h=>reviewFrames(h,total).map(r=>r.frame))
    .concat([from-1,from,from+1,b.from-1,b.from,b.from+1,to-1,to,to+1]))].filter(n=>n>=0&&n<total).sort((x,y)=>x-y);
  return {input:{plan:media.live,cues:hits.map(h=>h.frame),ids,total},from,to,frames};
}

async function source(){
  assertActive(root,language);
  const reviewRoot=path.join(root,"review",id,language);
  assertUnpostedComparison({root,reviewRoot,id,language});
  const status=readJson(path.join(reviewRoot,"status.json"));
  const media=await inspectPackage(root,id,language);
  if(status.stage!=="rendered-pending-owner-approval"||status.platformPackages?.instagram?.videoSha256!==media.identity.videoSha256)
    throw Error("Only a hash-matched unapproved review is eligible");
  const {decision}=await loadValidCodexSoundKitDecision(id,{language});
  if(decision.scenes.some(s=>s.soundId!=="SILENCE"))throw Error("Review requires unchanged audio");
  const plan=recallPlan(media);
  const files=["package-lock.json","content/visual-system.json","scripts/ai-recall.mjs","scripts/live-event-plan.mjs",
    ...fs.readdirSync(path.join(root,"src"),{recursive:true}).filter(f=>/\.(?:tsx?|css|svg|woff2?)$/.test(f)).sort().map(f=>"src/"+f)];
  const hashes=await Promise.all(files.map(f=>fingerprint(path.join(root,f))));
  const key=digest([plan,media.identity,files,hashes,process.platform]);
  return {media,plan,key};
}
export async function renderRecall(){
  const {media,plan,key}=await source();
  const base=path.join(root,"review",".ai-control","recall",key);
  fs.mkdirSync(base,{recursive:true});
  if(fs.realpathSync(base)!==base)throw Error("Review directory must be isolated");
  return withPublicationLock(base,async()=>{
    const {from,to,input,frames}=plan;
    const requests=frames.map(frame=>({frame,stem:"f-"+frame}));
    const ceiling=readJson(path.join(root,"content/visual-system.json")).proMotion.sound.maxTruePeakDbtp;
    const output=path.join(base,"result.json");
    const verify=async file=>{
      await verifyPlatformVideo(file,input.total);
      if(audioHash(file)!==audioHash(media.video))throw Error("Audio packets changed");
      if(!checkMix(file,ceiling).ok)throw Error("Mix exceeds ceiling");
      if((await source()).key!==key)throw Error("Source changed during review");
    };
    if(fs.existsSync(output)){
      const previous=readJson(output);
      if(!/^trial-[A-Za-z0-9]+$/.test(previous.trial))throw Error("Invalid trial path");
      const file=path.join(base,previous.trial,"variant.mp4");
      if(fs.existsSync(file)&&await fingerprint(file)===previous.hash){
        await verify(file);
        return {file,reuse:true,publicationAuthorized:false};
      }
    }
    const dir=fs.mkdtempSync(path.join(base,"trial-"));
    const props=path.join(dir,"preview.json"),clip=path.join(dir,"changed.mp4"),file=path.join(dir,"variant.mp4");
    atomicJson(props,input);
    const began=performance.now();
    execFileSync(path.join(root,"node_modules/.bin/remotion"),[
      "render","src/live-event/RecallReview.tsx","RecallReview",clip,"--props="+props,
      "--frames="+from+"-"+(to-1),"--concurrency=2","--codec=h264","--color-space=bt709","--muted","--log=error"
    ],{cwd:root,timeout:600000,stdio:"inherit"});
    assertActive(root,language);
    // Full timeline assembled once, with the original compressed audio stream.
    ff(["-i",media.video,"-i",clip,"-filter_complex",
      "[0:v]split=2[x][y];[x]trim=end_frame="+from+",setpts=PTS-STARTPTS[a];[y]trim=start_frame="+to+",setpts=PTS-STARTPTS[c];[a][1:v][c]concat=n=3:v=1:a=0[v]",
      "-map","[v]","-map","0:a:0","-c:v","libx264","-threads","3","-preset","veryfast","-crf","15","-colorspace","bt709",
      "-color_primaries","bt709","-color_trc","bt709","-pix_fmt","yuv420p","-r","30","-c:a","copy","-movflags","+faststart",file]);
    await verify(file);
    for(const [name,video] of [["before",media.video],["after",file]]){
      const out=path.join(dir,name);fs.mkdirSync(out);
      await extractCueFrameBatch(video,out,requests);
    }
    if((await source()).key!==key)throw Error("Review superseded");
    const result={trial:path.basename(dir),from,to,frames,cues:input.cues,total:input.total,hash:await fingerprint(file),
      original:media.identity.videoSha256,publicationAuthorized:false,audioPacketsEqual:true,elapsedMs:Math.round(performance.now()-began)};
    atomicJson(output,result);
    return {file,...result,reuse:false};
  },{recover:true});
}
if(import.meta.url===pathToFileURL(process.argv[1]??"").href)
  console.log(JSON.stringify(await measured(root,{operation:"render-recall",id,language},renderRecall)));
