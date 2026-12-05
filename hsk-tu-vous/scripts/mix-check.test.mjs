import test from "node:test";
import assert from "node:assert/strict";
import { parseEbur128Summary, checkMix } from "./mix-check.mjs";

test("reads integrated loudness, range and true peak from the ebur128 summary", () => {
  const log = `[Parsed_ebur128_0 @ 0x1] t: 1.2 TARGET:-23 LUFS M: -20.0 S: -20.0 I: -30.0 LUFS
[Parsed_ebur128_0 @ 0x1] Summary:

  Integrated loudness:
    I:         -16.4 LUFS
    Threshold: -26.6 LUFS

  Loudness range:
    LRA:         5.1 LU

  True peak:
    Peak:       -1.7 dBFS`;
  assert.deepEqual(parseEbur128Summary(log), { integratedLufs: -16.4, loudnessRangeLu: 5.1, truePeakDbtp: -1.7 });
  assert.deepEqual(parseEbur128Summary("no summary"), { integratedLufs: null, loudnessRangeLu: null, truePeakDbtp: null });
});


test("mix QA uses configured true peak ceiling and rejects missing or nonfinite measurements",()=>{
 const meter=(peak)=>()=>({status:0,stderr:"Summary:\n I: -17 LUFS\n LRA: 4 LU\n True peak:\n Peak: "+peak+" dBFS"});
 assert.equal(checkMix("fixture.mp4",-1,meter("-1.5")).ok,true);
 assert.equal(checkMix("fixture.mp4",-1,meter("-0.3")).ok,false);
 assert.throws(()=>checkMix("fixture.mp4",-1,meter("-inf")),/no finite/);
 assert.throws(()=>checkMix("fixture.mp4",-1,()=>({status:null,error:Error("ffmpeg unavailable")})),/ffmpeg unavailable/);
 assert.throws(()=>checkMix("fixture.mp4",null,meter("-2")),/ceiling/);
});
