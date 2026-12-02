import test from "node:test";import assert from "node:assert/strict";
import {prepareExpertLanguage} from "./expert-prepare.mjs";
const id="expert-fixture";
const fixture=({status="draft",voice="pending-owner-approval",imported=false,art=true,policy={},episodeFields={},sampleFields={}}={})=>{
 let e={id,kind:"expert",languageCode:"ru-RU",...episodeFields},has=imported,current=status;const calls=[];
 const p={scope:"expert",locale:"ru-RU",status:voice,sampleEpisodeId:id,...sampleFields};
 const args={id,language:"ru",policy:{voiceReviewEnabled:true,renderReviewEnabled:true,productionEnabled:false,...policy},loadEpisode:async()=>({episode:e}),loadProfile:async()=>p,loadStatus:async()=>({stage:current}),checkArt:async()=>({ready:art,nextAgentAction:"review art"}),hasVoice:async()=>has,inspectAudition:async()=>({audioSha256:"a".repeat(64)}),checkPackage:async(_e,_s,platform)=>({platform}),runStage:async(script)=>{calls.push(script);if(script==="generate-voice-gemini.mjs")has=true;else current="rendered-pending-owner-approval";}};
 return {args,calls};
};
test("disabled, protected and art-blocked Expert never call media stages",async()=>{
 for(const [opts,stage] of [[{policy:{voiceReviewEnabled:false}},"expert-voice-review-disabled"],[{status:"zernio-scheduled"},"expert-protected-review"],[{art:false},"lesson-art-required"]]){
  const f=fixture(opts);assert.equal((await prepareExpertLanguage(f.args)).stage,stage);assert.deepEqual(f.calls,[]);
 }
});
test("authorized sample generates once, waits for listening approval, never renders",async()=>{
 const f=fixture();assert.equal((await prepareExpertLanguage(f.args)).stage,"expert-audition-ready");assert.deepEqual(f.calls,["generate-voice-gemini.mjs"]);
 const saved=fixture({imported:true});assert.equal((await prepareExpertLanguage(saved.args)).stage,"expert-audition-ready");assert.deepEqual(saved.calls,[]);
 const missing=fixture({sampleFields:{sampleAudio:"kept"}});assert.equal((await prepareExpertLanguage(missing.args)).stage,"expert-recovery-required");assert.deepEqual(missing.calls,[]);
});
test("approved imported sample renders once and checks every platform; kept previews are not rerendered",async()=>{
 const f=fixture({voice:"approved",imported:true});const result=await prepareExpertLanguage(f.args);assert.equal(result.stage,"ready-for-review");assert.equal(Object.keys(result.platformPackages).length,4);assert.deepEqual(f.calls,["render-episode.mjs"]);
 const again=fixture({voice:"approved",imported:true,status:"rendered-pending-owner-approval"});assert.equal((await prepareExpertLanguage(again.args)).stage,"ready-for-review");assert.deepEqual(again.calls,[]);
});
