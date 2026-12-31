import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {resolveExpertCandidate,requireExpertVoiceReview} from "./expert-voice.mjs";
import {assertReusableVoiceMetadata} from "./voice-language.mjs";
import {parseWordCaptions} from "./word-caption-parser.mjs";
import {readLanguages} from "./language-context.mjs";
const ID=/^expert-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TAKE=/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;
const hash=b=>createHash("sha256").update(b).digest("hex");
const nonempty=x=>typeof x==="string"&&x.trim().length>0;
export function recordExpertVoiceChoice(current,language,input) {
  const locale=readLanguages().languages[language]?.languageCode;
  if(!locale||current?.scope!=="expert"||current.locale!==locale||!["unselected","reference-received","selected-unverified"].includes(current.status)||!nonempty(input.ownerWording))throw Error("Expert voice choice requires an explicit owner decision; an authorized or approved take cannot be replaced here");
  const next={schemaVersion:1,scope:"expert",locale,ownerDecision:input.ownerWording};
  if(input.reference&&!input.voiceName&&!input.provider&&!input.ttsModel)return {...next,status:"reference-received",reference:input.reference};
  if(![input.voiceName,input.provider,input.ttsModel].every(nonempty))throw Error("Select exact AI voice, provider and model, or store only a reference");
  return {...next,status:"selected-unverified",voiceName:input.voiceName,provider:input.provider,ttsModel:input.ttsModel,...(input.transport?{transport:input.transport}:{}),...(input.backupTransport?{backupTransport:input.backupTransport}:{}),...(input.reference?{reference:input.reference}:{})};
}
export function authorizeExpertAudition(choice,primary,language,episodeId,policy,evidence,ownerWording,now=new Date().toISOString()){
  if(policy?.voiceReviewEnabled!==true||choice.status!=="selected-unverified"||!ID.test(episodeId)||!nonempty(ownerWording)||!nonempty(evidence?.source)||!nonempty(evidence?.finding)||!Number.isFinite(Date.parse(evidence.checkedAt)))throw Error("Enable reviewed Expert voice gate and record exact capability evidence and owner authorization first");
  const p=resolveExpertCandidate(choice,primary,language);
  if(evidence.configHash!==p.configHash)throw Error("Capability evidence must bind the selected voice configuration");
  return {...choice,...p,status:"pending-owner-approval",sampleEpisodeId:episodeId,capabilityEvidence:evidence,sampleAuthorization:{approvedBy:"owner",approvedAt:now,ownerWording,configHash:p.configHash,episodeId}};
}
export async function verifyExpertAudition({projectRoot,profile,episode,language}){
  const id=profile.sampleEpisodeId,root=path.resolve(projectRoot);
  if(readLanguages().languages[language]?.languageCode!==profile.locale||!ID.test(id)||episode?.id!==id||episode.kind!=="expert"||episode.voiceProfileId!==profile.profileId||episode.languageCode!==profile.locale||episode.voiceLocale!==profile.locale||episode.voiceProvider!==profile.provider||episode.captionSource!=="gemini-word-timestamps"||!episode.captions?.length)throw Error("Exact imported Expert audition is required");
  const narrationHash=hash(episode.scenes.map(s=>s.narration.trim()).join("\n\n")+"\n");
  if(episode.voiceTextHash!==narrationHash)throw Error("Expert audition source changed");
  const review=path.join(root,"review",id,...(language==="ru"?[]:[language])),production=path.join(review,"gemini-production");
  const takes=(await fs.readdir(production,{withFileTypes:true})).filter(x=>x.isDirectory()&&TAKE.test(x.name)).map(x=>x.name);
  const candidates=[];
  for(const take of takes){
    const folder=path.join(production,take);
    const audio=path.join(folder,"voice.mp3"),captions=path.join(folder,"captions.vtt"),metadataPath=path.join(folder,"metadata.json");
    const relativeAudio=path.relative(root,audio),relativeCaptions=path.relative(root,captions);
    if((profile.sampleAudio&&profile.sampleAudio!==relativeAudio)||(profile.sampleCaptions&&profile.sampleCaptions!==relativeCaptions))continue;
    try{
      const metadata=JSON.parse(await fs.readFile(metadataPath,"utf8"));
      assertReusableVoiceMetadata(metadata,profile);
      const allowedTtsTransport=(metadata,profile)=>metadata.ttsTransport===profile.transport||(profile.backupTransport==="openrouter"&&metadata.ttsTransport==="openrouter"&&Array.isArray(metadata.fallbackEvents)&&metadata.fallbackEvents.length>0);
      const allowedSttTransport=(metadata,profile,language)=>metadata.transcriptionTransport===profile.transport||(["ru","tg","uz"].includes(language)&&metadata.transcriptionTransport==="whisper")||(profile.backupTransport==="openrouter"&&metadata.transcriptionTransport==="openrouter"&&Array.isArray(metadata.fallbackEvents)&&metadata.fallbackEvents.length>0);
if(metadata.production!==true||metadata.episodeId!==id||metadata.platform||metadata.episodeNarrationHash!==narrationHash||metadata.apiTransport!==profile.transport||!allowedTtsTransport(metadata,profile)||!allowedSttTransport(metadata,profile,language)||!["ready-for-owner-audition","imported","ready-for-import"].includes(metadata.status)||metadata.transcriptMismatchCount||metadata.transcriptionUploadDeleted===false||metadata.captionWordCount!==episode.captions.length)continue;
      const [bytes,vtt,importedVtt]=await Promise.all([fs.readFile(audio),fs.readFile(captions),fs.readFile(path.join(review,"gemini-word-timestamps.vtt"))]);
      const audioSha256=hash(bytes),captionsSha256=hash(vtt);
      if(!bytes.length||!vtt.length||metadata.mp3Sha256!==audioSha256||episode.audioSha256!==audioSha256||hash(importedVtt)!==captionsSha256||(metadata.captionsSha256&&metadata.captionsSha256!==captionsSha256))continue;
      const comparable=cues=>cues.map(({text,startMs,endMs})=>({text,startMs,endMs}));
      if(JSON.stringify(comparable(parseWordCaptions(vtt.toString("utf8"))))!==JSON.stringify(comparable(episode.captions)))continue;
      const expectedAudio=language==="ru"?"generated/"+id+"/voice.mp3":"generated/"+language+"/"+id+"/voice.mp3";
      if(episode.audioSrc!==expectedAudio||hash(await fs.readFile(path.join(root,"public",expectedAudio)))!==audioSha256)continue;
      if(profile.status==="approved"&&(profile.approval?.audioSha256!==audioSha256||profile.approval?.captionsSha256!==captionsSha256))continue;
      candidates.push({sampleAudio:relativeAudio,sampleCaptions:relativeCaptions,metadataPath:path.relative(root,metadataPath),audioSha256,captionsSha256});
    }catch(error){if(error.code!=="ENOENT"&&!(error instanceof SyntaxError)&&!/Saved Gemini audio/.test(error.message))throw error;}
  }
  if(candidates.length!==1)throw Error("Expected exactly one hash-verified Expert audition; restore the kept take or resolve ambiguity without new TTS");
  return candidates[0];
}
export async function approveExpertAudition({projectRoot,profile,primary,episode,language,policy,expectedAudioSha256,expectedCaptionsSha256,ownerWording,now=new Date().toISOString()}){
  requireExpertVoiceReview(profile,primary,language,episode.id,policy);
  if(profile.status!=="pending-owner-approval"||!nonempty(ownerWording))throw Error("Explicit owner listening approval is required for the pending sample");
  const sample=await verifyExpertAudition({projectRoot,profile,episode,language});
  if(sample.audioSha256!==expectedAudioSha256||sample.captionsSha256!==expectedCaptionsSha256)throw Error("The audition differs from the exact sample presented to the owner");
  return {...profile,status:"approved",sampleAudio:sample.sampleAudio,sampleCaptions:sample.sampleCaptions,approval:{approvedBy:"owner",approvedAt:now,ownerWording,configHash:profile.configHash,audioSha256:sample.audioSha256,captionsSha256:sample.captionsSha256}};
}
