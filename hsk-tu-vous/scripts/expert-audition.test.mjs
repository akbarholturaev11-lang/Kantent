import test from "node:test";import assert from "node:assert/strict";
import fs from "node:fs/promises";import path from "node:path";import os from "node:os";import {createHash} from "node:crypto";import {readFileSync} from "node:fs";
import {recordExpertVoiceChoice,authorizeExpertAudition,verifyExpertAudition,approveExpertAudition} from "./expert-audition.mjs";
import {resolveExpertCandidate} from "./expert-voice.mjs";
import {packageVoiceRecoveryArtifacts} from "./voice-checkpoint-artifact.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex");
const primary=JSON.parse(readFileSync(new URL("../content/voice-profile.json",import.meta.url)));
const policy={voiceReviewEnabled:true,productionEnabled:false,publicationEnabled:false};
const id="expert-fixture",date="2026-12-02T00:00:00Z",unselected={scope:"expert",locale:"ru-RU",status:"unselected"};
const choice=recordExpertVoiceChoice(unselected,"ru",{ownerWording:"fixture",voiceName:"OtherVoice",provider:primary.provider,ttsModel:primary.ttsModel});
const candidate=resolveExpertCandidate(choice,primary,"ru");
const evidence={source:"fixture",finding:"fixture",checkedAt:date,configHash:candidate.configHash};
const profile=authorizeExpertAudition(choice,primary,"ru",id,policy,evidence,"fixture",date);
test("selection is explicit and never changes an authorized voice",()=>{
 assert.equal(recordExpertVoiceChoice(unselected,"ru",{reference:"example",ownerWording:"fixture"}).status,"reference-received");
 assert.throws(()=>recordExpertVoiceChoice(profile,"ru",{ownerWording:"fixture",reference:"new"}));
 assert.throws(()=>authorizeExpertAudition(choice,primary,"ru",id,policy,{...evidence,configHash:"wrong"},"fixture",date));
 assert.throws(()=>authorizeExpertAudition(choice,primary,"ru",id,{},evidence,"fixture",date));
});
test("exact audition can be recovered and approved; tampering and cross-locale reuse are rejected",async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),"expert-audition-")),out=root+"-artifact";
 const put=async(rel,data)=>{const f=path.join(root,rel);await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,typeof data==="string"?data:JSON.stringify(data));};
 const folder="review/"+id+"/gemini-production/2026-12-02T00-00-00-000Z",audio="fixture mp3",vtt="WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nслово\n",voiceTextHash=hash("слово\n");
 const episode={id,kind:"expert",languageCode:"ru-RU",voiceLocale:"ru-RU",voiceProfileId:profile.profileId,voiceProvider:profile.provider,voiceTextHash,audioSrc:"generated/"+id+"/voice.mp3",audioSha256:hash(audio),captionSource:"gemini-word-timestamps",captions:[{text:"слово",startMs:0,endMs:1000}],scenes:[{narration:"слово"}]};
 const metadata={production:true,status:"ready-for-owner-audition",sampleOnly:true,episodeId:id,episodeNarrationHash:voiceTextHash,voiceProfileId:profile.profileId,languageCode:profile.locale,provider:profile.provider,ttsModel:profile.ttsModel,transcriptionModel:profile.transcriptionModel,voice:profile.voiceName,apiTransport:profile.transport,ttsTransport:profile.transport,transcriptionTransport:profile.transport,captionWordCount:1,mp3Sha256:hash(audio),captionsSha256:hash(vtt)};
 try{
  await put(folder+"/voice.mp3",audio);await put(folder+"/captions.vtt",vtt);await put(folder+"/metadata.json",metadata);
  await put("public/"+episode.audioSrc,audio);await put("review/"+id+"/gemini-word-timestamps.vtt",vtt);await put("review/"+id+"/episode.json",episode);await put("review/"+id+"/status.json",{stage:"voice-and-captions-imported"});
  await put("content/languages.json",{schemaVersion:1,defaultProductionLanguages:["ru"],languages:{ru:{contentRoot:"content"}}});await put("content/voice-profile.json",primary);await put("content/expert-voice-profile.json",profile);await put("content/creative-formats.json",{expertPolicy:policy});
  const args={projectRoot:root,profile,episode,language:"ru"};
  const sample=await verifyExpertAudition(args);assert.equal(sample.audioSha256,hash(audio));
  const approved=await approveExpertAudition({...args,primary,policy,expectedAudioSha256:hash(audio),expectedCaptionsSha256:hash(vtt),ownerWording:"fixture",now:date});assert.equal(approved.status,"approved");
  await assert.rejects(approveExpertAudition({...args,primary,policy,expectedAudioSha256:hash("other"),expectedCaptionsSha256:hash(vtt),ownerWording:"fixture"}));
  const recovered=await packageVoiceRecoveryArtifacts({projectRoot:root,episodeId:id,outputRoot:out});assert.ok(recovered.files.includes(folder+"/voice.mp3"));assert.ok(!recovered.files.some(x=>x.endsWith("voice-profile.json")));
  await assert.rejects(verifyExpertAudition({...args,episode:{...episode,captions:[{text:"слово",startMs:100,endMs:1000}]}}));
  await put(folder+"/captions.vtt","tampered");await assert.rejects(verifyExpertAudition(args));await assert.rejects(verifyExpertAudition({...args,language:"tg"}));
 }finally{await fs.rm(root,{recursive:true,force:true});await fs.rm(out,{recursive:true,force:true});}
});
