import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {cueTimelineSource} from "./cue-timeline.mjs";
import {resolveMotionBeats} from "./motion-design-plan.mjs";
import {compileMotionKitCuePlan} from "./motion-kit-cue-plan.mjs";
import {loadReviewMotionKitPlan,saveSoundKitPeakReport,muxSoundKitAudio,videoStreamFingerprint} from "./codex-soundkit-render-test.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

function fixture() {
  const scenes=[{
    id:"hook",kind:"hook",narration:"Это пример",startMs:0,endMs:1800,
    motionBeats:[
      {id:"first",kind:"graphic",cueText:"Это",visual:{illustration:{layout:"scene",images:["verified-background"]}}},
      {id:"second",kind:"graphic",cueText:"пример",visual:{illustration:{layout:"scene",images:["verified-background-2"]}}},
    ],
  },{id:"cta",kind:"cta",narration:"Скачай HSK AI",startMs:1800,endMs:4000}];
  const captions=[
    {text:"Это",startMs:100,endMs:360},{text:"пример",startMs:500,endMs:900},
    {text:"Скачай",startMs:1920,endMs:2400},{text:"HSK",startMs:2450,endMs:2700},{text:"AI",startMs:2720,endMs:3000},
  ];
  const voiceTextHash=createHash("sha256").update(scenes.map(s=>s.narration.trim()).join("\n\n")+"\n","utf8").digest("hex");
  const episode={id:"p4-motion-kit-test",languageCode:"ru-RU",voiceTextHash,audioSha256:"a".repeat(64),
    captionSource:"gemini-word-timestamps",motionDesign:true,motionDesignStyle:"explain-actions-v1",scenes,captions};
  const timeline={schemaVersion:1,episodeId:episode.id,languageCode:episode.languageCode,fps:30,
    voiceTextHash,audioSha256:episode.audioSha256,cueSource:cueTimelineSource(episode),wordCues:structuredClone(captions),
    scenes:scenes.map(s=>({sceneId:s.id,startMs:s.startMs,endMs:s.endMs,
      motionBeats:s.motionBeats?resolveMotionBeats(s,captions,30,"ru-RU"):[],promoCue:null}))};
  return {episode,timeline};
}
const reader=(text)=>async()=>{if(text===null){const e=Error("missing");e.code="ENOENT";throw e}return text};

test("P4 adds the review MotionKit plan only under the explicit MotionKit opt-in", async()=>{
  const {episode,timeline}=fixture();
  const plan=compileMotionKitCuePlan(episode,timeline);
  const base={root:"/review",episode,timeline,readFile:reader(JSON.stringify(plan))};
  assert.equal(await loadReviewMotionKitPlan({...base,platform:"instagram",env:{}}),null);
  assert.equal(await loadReviewMotionKitPlan({...base,platform:"instagram",env:{HSK_AI_MOTION_KIT_REVIEW:"0"}}),null);
  assert.equal(await loadReviewMotionKitPlan({...base,platform:"tiktok",env:{HSK_AI_MOTION_KIT_REVIEW:"1"}}),null,
    "TikTok has its own voice and no shared review MotionKit plan");
  assert.deepEqual(await loadReviewMotionKitPlan({...base,platform:"youtube",env:{HSK_AI_MOTION_KIT_REVIEW:"1"}}),plan);
});

test("P4 MotionKit opt-in fails closed on a missing or stale review plan", async()=>{
  const {episode,timeline}=fixture();
  const env={HSK_AI_MOTION_KIT_REVIEW:"1"};
  await assert.rejects(loadReviewMotionKitPlan({root:"/review",platform:"instagram",episode,timeline,env,readFile:reader(null)}),
    /needs the review render's motion-kit-cue-plan\.json/);
  const stale=compileMotionKitCuePlan(episode,timeline);
  stale.scenes[0].beats[0].localFrame+=9;
  await assert.rejects(loadReviewMotionKitPlan({root:"/review",platform:"instagram",episode,timeline,env,
    readFile:reader(JSON.stringify(stale))}));
});

test("P4/P5 failed peak retains diagnostic evidence and fails the command, never overwrites a prior report",async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),"soundkit-peak-report-"));
 try{
  const failed={mode:"TEST_ONLY",objectiveAudioPeakPassed:false,audioMix:{preview:{truePeakDbtp:-0.5,maxTruePeakDbtp:-1,ok:false}},ownerApproved:false};
  await assert.rejects(saveSoundKitPeakReport(root,failed),/objective true-peak check failed/);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root,"p4-report.json"),"utf8")),failed);
  await assert.rejects(saveSoundKitPeakReport(root,{...failed,objectiveAudioPeakPassed:true}),{code:"EEXIST"});
  const next=await fs.mkdtemp(path.join(root,"attempt-"));
  const passed={...failed,objectiveAudioPeakPassed:true,audioMix:{preview:{truePeakDbtp:-1.2,maxTruePeakDbtp:-1,ok:true}}};
  assert.deepEqual(await saveSoundKitPeakReport(next,passed),passed);
  const unknown=await fs.mkdtemp(path.join(root,"attempt-"));
  await assert.rejects(saveSoundKitPeakReport(unknown,{...failed,objectiveAudioPeakPassed:null}),/objective true-peak check failed/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test("SoundKit audio-only mux copies registered video packets and rejects changed stream or duration",async()=>{
 const hash="a".repeat(64),calls=[];
 const meta=JSON.stringify({streams:[
  {codec_type:"video",codec_name:"h264",width:1080,height:1920,pix_fmt:"yuv420p",color_space:"bt709",r_frame_rate:"30/1",nb_frames:"30",duration:"1"},
  {codec_type:"audio",codec_name:"aac",duration:"1"}]});
 const exec=(binary,args)=>{calls.push([binary,args]);if(binary==="ffprobe")return meta;
  if(args.includes("streamhash"))return "0,v,SHA256="+hash+"\n";return "";};
 const input={baseline:"original.mp4",audio:"mix.aac",output:"review.mp4",frames:30,execute:exec};
 const proof=await muxSoundKitAudio(input);
 assert.equal(proof.encodedVideoStreamSha256,hash);assert.equal(proof.encodedVideoUnmodified,true);
 const mux=calls.find(([,args])=>args.includes("-movflags"))[1];
 assert.ok(mux.includes("copy"));assert.ok(mux.includes("-n"));assert.ok(!mux.includes("-shortest"));
 assert.ok(calls.some(([,args])=>args.includes("-xerror")));
 await assert.rejects(muxSoundKitAudio({...input,execute:(binary,args)=>args.includes("streamhash")&&args.includes("review.mp4")?"0,v,SHA256="+"b".repeat(64)+"\n":exec(binary,args)}),/changed the exact registered video stream/);
 await assert.rejects(muxSoundKitAudio({...input,frames:31}),/frame-count/);
 await assert.rejects(muxSoundKitAudio({...input,output:"original.mp4"}),/separate output/);
 assert.throws(()=>videoStreamFingerprint("x",()=>""),/stream identity/);
});
