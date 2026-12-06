import test from "node:test";
import assert from "node:assert/strict";
import {saveSoundKitPeakReport,muxSoundKitAudio,videoStreamFingerprint} from "./codex-soundkit-render-test.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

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
