import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import {resolveExpertCandidate,requireExpertVoiceReview,assertExpertTransport,expertVoiceProfilePath,assertNoExpertSampleRepurchase} from "./expert-voice.mjs";
import {assertExpertSource,expertSourceIdentity} from "./expert-source.mjs";
import {sourceHash} from "./content-attribution.mjs";
import {assertReusableVoiceMetadata} from "./voice-language.mjs";
const read=f=>JSON.parse(readFileSync(new URL("../content/"+f,import.meta.url),"utf8"));
const primary=read("voice-profile.json"),tj=read("locales/tg/voice-profile.json"),policy=read("creative-formats.json").expertPolicy;
const choice={scope:"expert",locale:"ru-RU",status:"selected-unverified",voiceName:"OtherVoice",provider:primary.provider,ttsModel:primary.ttsModel,ownerDecision:"synthetic fixture only"};
const geminiPrimary={locale:"ru-RU",provider:"gemini-api",ttsModel:"gemini-3.8-flash-lite-tts",transcriptionModel:"gemini-3.5-transcribe",voiceName:"Kore",outputFormat:"MP3",mp3BitrateKbps:128,sampleRateHz:24000,channels:1};
test("candidate inherits existing proven locale contract but has distinct fingerprint",()=>{
 const p=resolveExpertCandidate(choice,primary,"ru");assert.equal(p.transcriptionModel,primary.transcriptionModel);assert.notEqual(p.profileId,primary.profileId);
 assert.notEqual(resolveExpertCandidate({...choice,voiceName:"AnotherVoice"},primary,"ru").profileId,p.profileId);
 assert.throws(()=>resolveExpertCandidate(choice,tj,"tg"));assert.throws(()=>resolveExpertCandidate({...choice,provider:"unknown"},primary,"ru"));
 assert.throws(()=>resolveExpertCandidate({scope:"expert",locale:"ru-RU",status:"selected-unverified",voiceName:geminiPrimary.voiceName,provider:geminiPrimary.provider,ttsModel:geminiPrimary.ttsModel,ownerDecision:"synthetic fixture only"},geminiPrimary,"ru"));assert.throws(()=>requireExpertVoiceReview(choice,primary,"ru","expert-x",policy));
 assert.throws(()=>assertExpertTransport(p,"gemini-direct"));assert.equal(expertVoiceProfilePath({voiceProfilePath:"/x/voice-profile.json"}),"/x/expert-voice-profile.json");
 assert.throws(()=>assertReusableVoiceMetadata({provider:p.provider,ttsModel:p.ttsModel,voice:p.voiceName,transcriptionModel:p.transcriptionModel},p));
});
test("only exact authorized audition may use shared generator; production stays gated",()=>{
 const p=resolveExpertCandidate(choice,primary,"ru"),id="expert-x";
 const pending={...p,status:"pending-owner-approval",sampleEpisodeId:id,capabilityEvidence:{configHash:p.configHash,source:"test fixture",finding:"test fixture",checkedAt:"2026-12-02T00:00:00Z"},sampleAuthorization:{approvedBy:"owner",approvedAt:"2026-12-02T00:00:00Z",ownerWording:"test fixture",configHash:p.configHash,episodeId:id}};
 const enabled={...policy,voiceReviewEnabled:true};assert.equal(requireExpertVoiceReview(pending,primary,"ru",id,enabled).profileId,p.profileId);
 assert.throws(()=>requireExpertVoiceReview(pending,primary,"ru","expert-other",enabled));assert.throws(()=>requireExpertVoiceReview(pending,primary,"ru",id,enabled,{allowPendingSample:false}));
 assert.throws(()=>requireExpertVoiceReview({...pending,voiceName:"Changed"},primary,"ru",id,enabled));
});
const brief={id:"expert-x",order:1},row={id:brief.id,date:null};
const ru={id:row.id,date:null,kind:"expert",title:"test",languageCode:"ru-RU",briefHash:sourceHash(brief),motionDesignStyle:"expert-editorial-v1",scenes:["hook","body","end"].map((kind,i)=>({id:kind,kind,headline:"test",narration:"слово",expertShots:[{id:"shot-"+i,cueText:"слово",assetPath:"lesson-art/expert-x/shot-"+i+".jpg",focalSubject:"book",action:"open"}]}))};
test("canonical and localized sources bind brief and exact ID; no CTA or stale translation",()=>{
 assert.equal(assertExpertSource(ru,row,brief,"ru"),ru);assert.equal(expertSourceIdentity(ru,"ru").type,"expert");
 const tg={...structuredClone(ru),languageCode:"tg-TJ",localization:{sourceHash:sourceHash(ru),sourceEpisodeId:ru.id,language:"tg"}};
 assert.equal(assertExpertSource(tg,row,brief,"tg",ru),tg);assert.throws(()=>assertExpertSource({...tg,localization:{}},row,brief,"tg",ru));
 assert.throws(()=>assertExpertSource({...ru,cta:"test"},row,brief,"ru"));assert.throws(()=>assertExpertSource({...ru,id:"expert-other"},row,brief,"ru"));
});

test("saved Expert audition cannot be purchased again; approved profile works when production is enabled",()=>{
 const p=resolveExpertCandidate(choice,primary,"ru"),id="expert-x";
 const profile={...p,status:"approved",sampleEpisodeId:id,capabilityEvidence:{configHash:p.configHash,source:"test",finding:"test",checkedAt:"2026-12-02T00:00:00Z"},approval:{approvedBy:"owner",configHash:p.configHash,audioSha256:"a".repeat(64),captionsSha256:"b".repeat(64),ownerWording:"test fixture",approvedAt:"2026-12-02T00:00:00Z"}};
 const enabled={...policy,voiceReviewEnabled:true};
 assert.equal(requireExpertVoiceReview(profile,primary,"ru",id,enabled).profileId,p.profileId);
 assert.equal(requireExpertVoiceReview(profile,primary,"ru","expert-other",enabled).profileId,p.profileId);
 assert.throws(()=>requireExpertVoiceReview(profile,primary,"ru","expert-other",{...enabled,productionEnabled:false}));
 assert.throws(()=>assertNoExpertSampleRepurchase(profile,id));
 assert.doesNotThrow(()=>assertNoExpertSampleRepurchase(p,id));
});

test("Russian Expert accepts OpenRouter Free Fish Audio adapter and Tajik rejects it",()=>{
 const fish={scope:"expert",locale:"ru-RU",status:"selected-unverified",voiceName:"48ec28a45588422b977a86460c11977f",provider:"openrouter-fish-audio",ttsModel:"fish-audio/s3-pro:free",transport:"openrouter",ownerDecision:"3 ni tanladim"};
 const resolved=resolveExpertCandidate(fish,primary,"ru");
 assert.equal(resolved.provider,"openrouter-fish-audio");
 assert.equal(resolved.ttsModel,"fish-audio/s3-pro:free");
 assert.equal(resolved.transport,"openrouter");
 assert.throws(()=>resolveExpertCandidate({...fish,locale:"tg-TJ"},tj,"tg"));
 assert.throws(()=>resolveExpertCandidate({...fish,ttsModel:"fish-audio/unknown:free"},primary,"ru"));
});
