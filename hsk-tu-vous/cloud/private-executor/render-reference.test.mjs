import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import {execFileSync} from "node:child_process";
import crypto from "node:crypto";
import {parseApprovedManifest,parseAssetManifest,parseReleaseDescriptor,renderReference,verifyLiveSfx} from "./render-reference.mjs";
import {parseProbe,parseVisualMetrics,parseLoudness,compareDecodedAudio,technicalAssessment,inspectReference,REFERENCE_FRAMES} from "./reference-qametrics.mjs";

const source="7a594c92e4e16d5ad056b58297da35a607328e49",archive="ec6afce3cc5255449b31fd53db58bdc82e830613";
const fakeSha="a".repeat(64),id="shenme-vs-zenme-taxi-20261209",base="review/"+id+"/instagram";
const manifest=()=>{
  const mapping={"authored.json":"content/episodes/"+id+".json","production-episode.json":base+"/production-episode.json","cue-timeline.json":base+"/cue-timeline.json","captions.srt":base+"/captions.srt","voice.mp3":"public/generated/"+id+"/instagram/voice.mp3","video.mp4":base+"/video.mp4"};
  return {schemaVersion:1,state:"complete-private-reference-pack",sourceRevision:source,sourceTreeClean:false,verifiedEveryPart:true,verifiedWholeMedia:true,files:Object.entries(mapping).map(([name,relativePath])=>({name,relativePath,bytes:123,sha256:fakeSha}))};
};
const raw=x=>Buffer.from(JSON.stringify(x));
test("private manifest accepts only exact six historical paths and computed whole hash descriptors",()=>{
  const x=manifest();assert.equal(Object.keys(parseApprovedManifest(raw(x))).length,6);
  assert.equal(Object.keys(parseApprovedManifest(raw({...x,sourceTreeClean:true}))).length,6);
  for(const mutate of [
    a=>{a.sourceRevision="different";},a=>{a.state="pending";},a=>{a.sourceTreeClean="false";},a=>{a.verifiedWholeMedia=false;},a=>{a.files[0].relativePath="../../etc/passwd";},a=>{a.files[1].name=a.files[0].name;},a=>{a.files[0].sha256="bad";},a=>{a.files[5].bytes=64*1024*1024;},a=>{a.files.push(a.files[0]);}
  ]){const y=manifest();mutate(y);assert.throws(()=>parseApprovedManifest(raw(y)),/Historical reference/);}
});
const required=[
  "package.json","package-lock.json","remotion.config.ts","src/index.ts","src/EpisodeComposition.tsx","src/live-event/LiveEventTrack.tsx","src/live-event/CloudTypographyGate.tsx","src/live-event/theme.tsx","src/live-event/Stages.tsx","src/live-event/Scenes.tsx",
  "scripts/render-platform-videos.mjs","scripts/cloud-typography.mjs","scripts/cloud-typography-workspace.mjs","scripts/live-event-render.mjs","scripts/live-event-plan.mjs","scripts/cue-timeline.mjs","scripts/platform-exports.mjs",
  "content/visual-system.json","content/live-event-scenes.json","content/languages.json","content/publication-destinations.json","content/cta-lab.json","content/characters/hsk-ai-characters.json","content/live-events/"+id+".ru.json","content/episodes/"+id+".json","public/branding/hsk-ai-logo-1024.png","public/sfx/live/manifest.json","scripts/video-credentials.mjs"
];
const assets=()=>({version:1,files:required.map(path=>({path,bytes:123,sha256:fakeSha}))});
test("immutable historical asset allowlist rejects traversal, symlinky/hidden paths, generated audio and review package",()=>{
  assert.equal(parseAssetManifest(raw(assets())).length,required.length);
  for(const bad of ["../escape","/etc/passwd","public/../scripts/a.mjs","public/generated/private.mp3","review/approved.mp4","public/.env","public/secrets.json","node_modules/pkg/index.js","src\\evil","src/index.ts","content/.git/config","src"]){
    const a=assets();a.files.push({path:bad,bytes:12,sha256:fakeSha});assert.throws(()=>parseAssetManifest(raw(a)),/Historical reference/);
  }
  const a=assets();a.files.pop();a.files=a.files.filter(f=>f.path!=="src/index.ts");assert.throws(()=>parseAssetManifest(raw(a)),/required historical/);
});
test("release descriptor requires exact public historical/archive revisions, raw asset digest and executable fingerprint",()=>{
  const ar=raw(assets()),digest=crypto.createHash("sha256").update(ar).digest("hex");
  const chrome="/app/hsk-tu-vous/node_modules/.remotion/chrome-headless-shell/linux64/chrome-headless-shell-linux64/chrome-headless-shell";
  const x={version:1,sourceRevision:source,archiveRevision:archive,assetsManifestSha256:digest,runtimeFiles:[chrome,"/usr/bin/ffmpeg","/usr/bin/ffprobe",process.execPath].map(path=>({path,bytes:123,sha256:path===chrome?"47e823e3a14b431ffa8dc88f97db6a854cd92e04800c01fc765c16a18d393d72":fakeSha}))};
  assert.equal(parseReleaseDescriptor(raw(x),ar).size,4);
  for(const mutate of [a=>{a.archiveRevision="wrong";},a=>{a.assetsManifestSha256=fakeSha;},a=>{a.runtimeFiles.pop();},a=>{a.runtimeFiles[0].sha256=fakeSha;},a=>{a.runtimeFiles.push(a.runtimeFiles[0]);}]){
    const y=structuredClone(x);mutate(y);assert.throws(()=>parseReleaseDescriptor(raw(y),ar),/Historical reference/);
  }
});
test("fixed entry rejects caller-selected release path, unsupported variant, and missing supervisor signal before file access",async()=>{
  await assert.rejects(renderReference({projectRoot:"/tmp/user-checkout",variant:"historical-off",signal:new AbortController().signal}),/immutable historical release/);
  await assert.rejects(renderReference({projectRoot:"/opt/kantent/reference/hsk-tu-vous",variant:"anything",signal:new AbortController().signal}),/unsupported historical variant/);
  await assert.rejects(renderReference({projectRoot:"/opt/kantent/reference/hsk-tu-vous",variant:"historical-on"}),/AbortSignal/);
  const controller=new AbortController();controller.abort();await assert.rejects(renderReference({projectRoot:"/opt/kantent/reference/hsk-tu-vous",variant:"historical-off",signal:controller.signal}),/aborted/);
});
const goodProbe=()=>({streams:[{codec_type:"video",codec_name:"h264",width:1080,height:1920,pix_fmt:"yuv420p",color_space:"bt709",r_frame_rate:"30/1",duration:"29.266667"},{codec_type:"audio",codec_name:"aac",sample_rate:"48000",channels:2,duration:"29.269333"}]});
const goodFrames=()=>({frames:Array.from({length:REFERENCE_FRAMES},(_,i)=>({best_effort_timestamp_time:(i/30).toFixed(6)}))});
test("decoded video validation checks actual frames, PTS, dimensions, CFR, codecs and duration",()=>{
  const r=parseProbe(goodProbe(),goodFrames());assert.equal(r.summary.decodedFrames,878);assert.equal(r.summary.lastPts,29.233333);
  for(const mutate of [a=>{a.streams[0].width=720;},a=>{a.streams[0].r_frame_rate="24/1";},a=>{a.streams[1].duration="28";},a=>{a.streams[0].color_space="unknown";}]){
    const y=goodProbe();mutate(y);assert.throws(()=>parseProbe(y,goodFrames()),/Reference QA/);
  }
  for(const change of [a=>a.frames.pop(),a=>{a.frames[20].best_effort_timestamp_time="2.5";}]){
    const x=goodFrames();change(x);assert.throws(()=>parseProbe(goodProbe(),x),/Reference QA/);
  }
});
const ssimRows=Array.from({length:REFERENCE_FRAMES},(_,i)=>"n:"+(i+1)+" Y:1 U:1 V:1 All:1.000000 (inf)").join("\n");
const psnrRows=Array.from({length:REFERENCE_FRAMES},(_,i)=>"n:"+(i+1)+" mse_avg:0.00 psnr_avg:inf psnr_y:inf").join("\n");
test("per-frame SSIM/PSNR and bounded selected frame metrics require every decoded frame and aggregate logs",()=>{
  const r=parseVisualMetrics(ssimRows,psnrRows,"SSIM Y:1 U:1 V:1 All:1.000000 (inf)","PSNR y:inf average:inf min:inf max:inf");
  assert.equal(r.averageSSIM,1);assert.equal(r.averagePSNR,"inf");assert.equal(r.selectedFrames.length,15);assert.equal(r.bodySSIM,1);
  assert.throws(()=>parseVisualMetrics(ssimRows.split("\n").slice(1).join("\n"),psnrRows,"All:1.000000 (inf)","average:inf"),/incomplete/);
  assert.throws(()=>parseVisualMetrics(ssimRows,psnrRows,"All:0.8 (12)","average:inf"),/inconsistent/);
});
const pcm=(phase=0)=>{const b=Buffer.alloc(878*8000/30*2|0);const even=b.length%2?b.subarray(0,b.length-1):b;for(let i=0;i<even.length/2;i++)even.writeInt16LE(Math.round(4000*Math.sin(.037*i+phase)+1500*Math.sin(.071*i)),i*2);return even;};
test("actual PCM correlation and CTA join; technical PASS never claims visual approval",()=>{
  const waveform=compareDecodedAudio(pcm(),pcm());assert.equal(waveform.zeroLagPearson,1);assert.equal(waveform.ctaJoinWindowCorrelationMin,1);assert.equal(waveform.bestLagMs,0);
  const loudness=parseLoudness("summary\nSummary:\n I: -17.0 LUFS\n LRA: 5.9 LU\n Peak: -4.5 dBFS");
  const shape={audioDuration:29.27},metrics={reference:shape,preview:shape,visual:{averageSSIM:.96,minSSIM:.92},audio:{waveform,reference:loudness,preview:loudness}};
  assert.equal(technicalAssessment(metrics).technicalVerdict,"PASS");assert.equal(technicalAssessment(metrics).visualVerdict,"HOLD");
  const bad=structuredClone(metrics);bad.audio.waveform.zeroLagPearson=.8;assert.equal(technicalAssessment(bad).technicalVerdict,"HOLD");
  bad.audio.waveform=waveform;bad.visual.minSSIM=.7;assert.equal(technicalAssessment(bad).technicalVerdict,"HOLD");
  assert.throws(()=>compareDecodedAudio(Buffer.alloc(480000),Buffer.alloc(480000)),/silent/);
});

// The private Linux image still verifies its pinned executables. On macOS use
// the same tools installed locally for the opt-in synthetic fixtures only.
const fixtureTool=binary=>process.platform==="darwin"?path.basename(binary):binary;
test("real FFmpeg small synthetic engineering signal yields complete comparison logs (no provider or protected media)",{skip:process.env.KANTENT_REFERENCE_FFMPEG_SMOKE!=="1"},async()=>{
  const dir=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),"kantent-qa-synthetic-"));
  const run=args=>execFileSync(fixtureTool("/usr/bin/ffmpeg"),args,{cwd:dir,encoding:"utf8",maxBuffer:2*1024*1024});
  try{
    // Low-resolution 878-frame synthetic test pattern + isolated pure test tone.
    run(["-nostdin","-v","error","-f","lavfi","-i","testsrc2=size=32x32:rate=30","-f","lavfi","-i","sine=frequency=397:sample_rate=48000","-frames:v","878","-t","29.2666667","-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac","-ac","2","test.mp4"]);
    // spawnSync returns stderr, where comparison summary is reported.
    const {spawnSync}=await import("node:child_process");
    const filter=name=>{
      const r=spawnSync(fixtureTool("/usr/bin/ffmpeg"),["-nostdin","-hide_banner","-v","info","-i","test.mp4","-i","test.mp4","-lavfi",name+"=stats_file="+name+".txt","-an","-f","null","-"],{cwd:dir,encoding:"utf8",maxBuffer:2*1024*1024});
      assert.equal(r.status,0);return r.stderr;
    };
    const ss=filter("ssim"),ps=filter("psnr");
    const visual=parseVisualMetrics(await fs.readFile(path.join(dir,"ssim.txt"),"utf8"),await fs.readFile(path.join(dir,"psnr.txt"),"utf8"),ss,ps);
    assert.equal(visual.averageSSIM,1);assert.equal(visual.averagePSNR,"inf");
  }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test("full technical QA real 878-frame 1080x1920 synthetic clip, exact audio and PTS, visual remains HOLD",{skip:process.env.KANTENT_REFERENCE_FFMPEG_FULL_SMOKE!=="1"},async()=>{
  const dir=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),"kantent-qa-full-synthetic-"));
  const {spawnSync}=await import("node:child_process");
  const run=async(binary,args,{cwd,maxBytes})=>{
    const r=spawnSync(fixtureTool(binary),args,{cwd,maxBuffer:maxBytes,stdio:["ignore","pipe","pipe"]});
    assert.equal(r.status,0,"synthetic technical subprocess failed");
    return {stdout:r.stdout,stderr:r.stderr.toString("utf8")};
  };
  try{
    const original=path.join(dir,"original.mp4"),preview=path.join(dir,"preview.mp4");
    await run("/usr/bin/ffmpeg",["-nostdin","-hide_banner","-v","error","-f","lavfi","-i","color=c=gray:size=1080x1920:rate=30","-f","lavfi","-i","sine=frequency=397:sample_rate=48000","-frames:v","878","-t","29.2666667","-threads","2","-c:v","libx264","-preset","ultrafast","-pix_fmt","yuv420p","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-c:a","aac","-ac","2",original],{cwd:dir,maxBytes:1024*1024});
    await fs.copyFile(original,preview);
    const q=await inspectReference({original,preview,workDir:dir,run});
    assert.equal(q.technicalVerdict,"PASS");assert.equal(q.visualVerdict,"HOLD");assert.equal(q.preview.decodedFrames,878);assert.equal(q.maxPairPtsDelta,0);
    assert.equal(q.audio.waveform.zeroLagPearson,1);assert.equal(q.audio.waveform.ctaJoinWindowCorrelationMin,1);
    assert.equal(q.visual.averageSSIM,1);assert.equal(q.visual.averagePSNR,"inf");
  }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test("historical sound manifest matches every approved live effect and its actual bytes",async t=>{
  const root=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),"reference-effects-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const dir=path.join(root,"public/sfx/live");
  await fs.mkdir(dir,{recursive:true});
  const files={},assets=[];
  for(const name of ["ring.wav","click.wav"]){
    await fs.writeFile(path.join(dir,name),name);
    files[name]=crypto.createHash("sha256").update(name).digest("hex");
    assets.push({path:"public/sfx/live/"+name,bytes:name.length,sha256:files[name]});
  }
  const save=entries=>fs.writeFile(path.join(dir,"manifest.json"),JSON.stringify({files:entries}));
  await save(files);
  const signal=new AbortController().signal;
  await verifyLiveSfx(root,assets,signal);
  await assert.rejects(verifyLiveSfx(root,assets.slice(1),signal),/unexpected original/);
  await save({...files,"ring.wav":fakeSha});
  await assert.rejects(verifyLiveSfx(root,assets,signal),/hash manifest mismatch/);
  await save(files);
  await fs.writeFile(path.join(dir,"ring.wav"),"tampered");
  await assert.rejects(verifyLiveSfx(root,assets,signal),/verified file mismatch/);
});
