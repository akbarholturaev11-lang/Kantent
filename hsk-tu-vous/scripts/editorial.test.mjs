import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {PROJECT_ROOT,narrationHash,requireApprovedVoiceProfile} from "./lib.mjs";
import {compileScript,assertCurrentEditorial,editorialPreflight,composeDraft,requireReady} from "./editorial.mjs";
import {verifyReview,destination} from "./editorial-policy.mjs";
import {assertLiveEventTrackReady,liveEventRenderProps} from "./live-event-render.mjs";
import {compileCueTimeline} from "./compile-cue-timeline.mjs";
import {validateStorytellingWordTiming} from "./storytelling-timing.mjs";
import {assertCueTimelineMatches} from "./cue-timeline.mjs";
import {prepareExportEpisodes} from "./platform-exports.mjs";
import {validateCtaEpisode} from "./cta-lab.mjs";
import {hasCurrentImportedVoice} from "./voice-import-state.mjs";

const pilot="mei-vs-bu-breakfast-20261214";
const root=path.join(PROJECT_ROOT,"content");
const read=async file=>JSON.parse(await fs.readFile(path.join(root,file),"utf8"));
const readDraft=id=>read("editorial/"+id+".ru.json");
const routes=["instagram","tiktok","youtube","facebook","threads"];

// Test doubles only. Never write captions, generate audio, render to a live
// review folder or treat the timing below as evidence of actual STT quality.
function simulateWordTimings(episode) {
  let frame=0;
  episode.captions=[];
  episode.captionSource="gemini-word-timestamps"; // synthetic fixture, no provider
  episode.voiceTextHash=narrationHash(episode);
  for(const s of episode.scenes){
    const words=s.narration.trim().match(/[\p{L}\p{N}]+/gu);
    s.startMs=frame*1000/30;
    s.durationFrames=words.length*10;
    frame+=s.durationFrames;
    s.endMs=frame*1000/30;
    const step=(s.endMs-s.startMs)/words.length;
    words.forEach((text,i)=>episode.captions.push({text,startMs:s.startMs+i*step,endMs:s.startMs+(i+1)*step}));
  }
  return frame;
}

for(const platform of routes)test("real independent script → isolated cue and motion plan: "+platform,async()=>{
  const result=await compileScript(pilot,"ru",platform);
  const {episode,post,lab}=result;
  assert.deepEqual(result.blockers,[]);
  requireReady(result);
  assert.equal(episode.editorial.platform,platform);
  assert.equal(episode.editorial.accountId,destination("ru",platform));
  const voice=await requireApprovedVoiceProfile(pilot);
  assert.equal(episode.voiceProfileId,voice.profileId);
  assert.equal(episode.voiceProvider,voice.provider);
  assert.equal(validateCtaEpisode(episode,lab).valid,true);
  if(platform==="threads"){
    assert.equal(episode.cta,undefined);
    assert.match(post,/https:\/\/hskai.app\/download/);
  } else {
    assert.match(episode.cta,/HSK/);
    assert.ok(episode.scenes.at(-2).narration.endsWith(episode.editorial.bridge));
    assert.ok(post.includes(episode.cta));
  }
  await assertLiveEventTrackReady(episode);
  const frames=simulateWordTimings(episode);
  const timeline=compileCueTimeline(episode,{presentationPolicy:(await read("visual-system.json")).lessonPresentation});
  assertCueTimelineMatches(episode,timeline);
  validateStorytellingWordTiming(episode);
  const props=await liveEventRenderProps({episode,cueTimeline:timeline,frames,envelope:new Array(frames).fill(0)});
  assert.equal(props.motionVersion,3);
  assert.deepEqual(Object.keys(prepareExportEpisodes(episode,lab).episodes),[platform]);
  episode.scenes[0].narration+=" old take";
  assert.throws(()=>compileCueTimeline(episode),/narration hash/);
  assert.equal(await hasCurrentImportedVoice({...episode,audioSrc:"old.mp3"},voice,{projectRoot:PROJECT_ROOT}),false);
});

test("writer consumes each current brief; disallow mechanical copies or stale assignments",async()=>{
  const {targets}=await editorialPreflight(pilot,"ru");
  assert.deepEqual(Object.keys(targets).sort(),[...routes].sort());
  const briefHashes=Object.fromEntries(routes.map(k=>[k,targets[k].briefHash]));
  const submission={...await readDraft(pilot),briefHashes};
  const {results}=await composeDraft(pilot,"ru",submission);
  for(const field of ["hook","scriptHash","visual","retention"]){
    assert.equal(new Set(Object.values(results).map(x=>x.episode.editorial[field])).size,routes.length);
  }
  assert.equal(new Set(Object.values(results).map(x=>narrationHash(x.episode))).size,routes.length);
  assert.equal(new Set(Object.values(results).map(x=>x.post)).size,routes.length);
  submission.variants.tiktok.hook=submission.variants.instagram.hook;
  await assert.rejects(composeDraft(pilot,"ru",submission),/Mechanical cross-post/);
  submission.briefHashes.instagram="stale";
  await assert.rejects(composeDraft(pilot,"ru",submission),/stale writer brief/);
});

test("writer cannot sign, rescore, alter, misroute or replay an attestation",async()=>{
  const {episode}=await compileScript(pilot,"ru","instagram");
  const registry=await read("editorial-reviewers.json");
  const record=await read("editorial/reviews/"+pilot+".ru.instagram.json");
  assert.equal(verifyReview(episode,record,registry),true);
  assert.throws(()=>verifyReview(episode,{...record,reviewer:episode.editorial.writer},registry),/non-independent/);
  assert.throws(()=>verifyReview(episode,{...record,platform:"youtube"},registry),/stale/);
  assert.throws(()=>verifyReview(episode,{...record,checks:{score:100}},registry),/distinct concrete/);
  assert.throws(()=>verifyReview(episode,{...record,verdict:"revise"},registry),/Rejected/);
  assert.throws(()=>verifyReview(episode,{...record,signatureBase64:""},registry),/signature/);
  const tampered=await readDraft(pilot);
  tampered.variants.instagram.hook+=" Ещё вариант?";
  const result=await compileScript(pilot,"ru","instagram",tampered);
  assert.equal(result.auditVerified,false);
  assert.throws(()=>requireReady(result),/stale/);
});

test("preserve historical reads; reject mixed scopes, unauthorized platforms and unreviewed live exports",async()=>{
  const {episode}=await compileScript(pilot,"ru","instagram");
  await assert.rejects(assertCurrentEditorial(episode),/mix editorial timelines/);
  await assert.rejects(assertCurrentEditorial({date:episode.date}),/Independent platform script/);
  await assertCurrentEditorial({date:"2026-12-13"});
  assert.throws(()=>destination("uz","threads"));
  const {renderSharedPlatformVideos}=await import("./render-platform-videos.mjs");
  await assert.rejects(renderSharedPlatformVideos({episodes:{instagram:episode,youtube:episode}}),/Cannot fan out/);
  const {assertLegacyArtifact}=await import("./editorial-boundary.mjs");
  const calendar=await read("calendar.json");
  assert.throws(()=>assertLegacyArtifact(calendar,{episodeId:pilot}),/no shared dispatch/);
  assert.throws(()=>assertLegacyArtifact(calendar,{episodeId:"unknown"}),/No unique calendar/);
  assertLegacyArtifact(calendar,{episodeId:calendar.items.find(x=>x.date<"2026-12-14").id});
  const {postJson}=await import("./weekly-autopilot.mjs");
  assert.throws(()=>postJson({date:episode.date,language:"ru",platform:"instagram"}),/no shared dispatch/);
});

test("weekly draft registry respects format boundaries and holds incomplete variants",async()=>{
  const formats=new Set(),languages=new Set();
  for(const file of (await fs.readdir(path.join(root,"editorial"))).filter(f=>f.endsWith(".json"))){
    const [id,language]=file.split(".");
    const draft=await read("editorial/"+file);
    for(const platform of Object.keys(draft.variants)){
      const result=await compileScript(id,language,platform);
      const {brief,episode,blockers}=result;
      formats.add(brief.format);
      languages.add(language);
      assert.ok(brief.goal && brief.primaryMetric && brief.direction && brief.feedback.decision);
      if(["expert","series-part"].includes(brief.format)){
        assert.equal(episode.cta,undefined);
        assert.equal(brief.ctaRoute,"none");
      }
      if(!result.auditVerified){
        assert.throws(()=>requireReady(result));
        assert.ok(blockers.includes("Independent review required"),file+" "+platform+": "+blockers);
      }
    }
  }
  assert.deepEqual([...formats].sort(),["advertisement","expert","lesson","series-part"]);
  assert.ok(languages.has("ru") && languages.has("uz"));
  const tg=await editorialPreflight(pilot,"tg");
  assert.ok(Object.values(tg.targets).every(t=>t.action==="hold"));
});

test("owner media handoff rejects a changed cross-account, CTA, video, script, post or schedule",async()=>{
  const {assertNativeApproval,exactNativeTarget,mediaDigest}=await import("./editorial-media.mjs");
  const {episode,post}=await compileScript(pilot,"ru","instagram");
  const {id:ctaExperimentId,ruleVersion:ctaRuleVersion,copyHash:ctaCopyHash}=episode.ctaExperiment;
  const {platform,accountId}=episode.editorial;
  // Simulated digests for a transport-free handoff, never persisted to a review or ledger.
  const pkg={platform,editorial:episode.editorial,auditVerified:true,approvedPostText:post,
    contentHash:"f".repeat(64),videoSha256:"a".repeat(64),captionsSha256:"b".repeat(64),
    coverSha256:"c".repeat(64),postSha256:"d".repeat(64),ctaExperimentId,ctaRuleVersion,ctaCopyHash};
  const settings={shareToFeed:true,isAiGenerated:true};
  const target={platform,accountId,caption:post,instagramSettings:settings,nativeMediaSha256:mediaDigest(pkg)};
  const stored={episodeId:pilot,state:"approved-for-zernio-publishing",ctaExperimentId,contentHash:pkg.contentHash,
    publicationIntent:{mode:"now",platforms:[target]},platformPackages:{[platform]:pkg}};
  const request={target:{accountId},content:post,language:"ru",platform,settings,mode:"now",
    videoSha256:pkg.videoSha256,postSha256:pkg.postSha256,coverSha256:pkg.coverSha256,ownerExplicitlyConfirmed:true};
  assertNativeApproval(stored,pkg,request);
  assert.throws(()=>exactNativeTarget({platforms:[target,target]},pkg),/exactly/);
  for(const delta of [{target:{accountId:"different"}},{mode:"scheduled"},{settings:{}},{platform:"youtube"},
    {ownerExplicitlyConfirmed:false},{content:"other"},{language:"uz"}])
    assert.throws(()=>assertNativeApproval(stored,pkg,{...request,...delta}),/Dispatch differs/);
  for(const delta of [{ctaRuleVersion:"obsolete"},{ctaCopyHash:"9".repeat(64)},{videoSha256:"0".repeat(64)},
    {captionsSha256:"2".repeat(64)},{editorial:{...episode.editorial,scriptHash:"c".repeat(64)}}])
    assert.throws(()=>assertNativeApproval(stored,{...pkg,...delta},request),/Native preview|CTA identity/);
});

for(const [id,language] of [["taxi-destination-voice-20261215","ru"],["gei-birthday-book-20261219","ru"],["expert-real-conversation","uz"]])
  test("format rehearsal with a native track: "+id,async()=>{
    const result=await compileScript(id,language,"instagram");
    const {episode}=result;
    if(episode.kind==="expert"){
      assert.equal(result.auditVerified,false);
      assert.throws(()=>requireReady(result),/Independent review/);
    }else{
      requireReady(result);
    }
    await assertLiveEventTrackReady(episode);
    const frames=simulateWordTimings(episode);
    validateStorytellingWordTiming(episode);
    const timeline=compileCueTimeline(episode,{presentationPolicy:(await read("visual-system.json")).lessonPresentation});
    assertCueTimelineMatches(episode,timeline);
    const props=await liveEventRenderProps({episode,cueTimeline:timeline,frames,envelope:new Array(frames).fill(0)});
    assert.equal(props.motionVersion,3);
  });
