import {createHash} from "node:crypto";
import {EXPERT_FREE_TTS_MODELS, openRouterModel} from "./openrouter-voice.mjs";
import {readLanguages} from "./language-context.mjs";
const nonempty=x=>typeof x==="string"&&x.trim().length>0;
const SHA=/^[a-f0-9]{64}$/;
export const EXPERT_FISH_AUDIO_PROVIDER="openrouter-fish-audio";
export const expertVoiceProfilePath=settings=>settings.voiceProfilePath.replace(/voice-profile\.json$/,"expert-voice-profile.json");
export function expertVoiceConfigHash(profile) {
  const {locale,provider,ttsModel,transcriptionModel,voiceName,spokenStyle,outputFormat,mp3BitrateKbps,sampleRateHz,channels,transport,backupTransport}=profile;
  return createHash("sha256").update(JSON.stringify({locale,provider,ttsModel,transcriptionModel,voiceName,spokenStyle,outputFormat,mp3BitrateKbps,sampleRateHz,channels,transport,...(backupTransport?{backupTransport}:{})})).digest("hex");
}
/** Use the existing locale's proven audio/STT contract, or the verified
 * OpenRouter Free Fish Audio adapter for Russian Expert. */
export function resolveExpertCandidate(choice, primary, language) {
  const locale=readLanguages().languages[language]?.languageCode;
  if(!locale||choice?.scope!=="expert"||choice.locale!==locale||primary?.locale!==locale||!["selected-unverified","pending-owner-approval","approved"].includes(choice.status)||![choice.voiceName,choice.ownerDecision].every(nonempty)) throw Error("Expert voice choice is missing or belongs to another locale");
  const isFish=choice.provider===EXPERT_FISH_AUDIO_PROVIDER;
  if(isFish){
    if(!["ru","uz"].includes(language)||!EXPERT_FREE_TTS_MODELS.has(choice.ttsModel))throw Error("OpenRouter Free Fish Audio TTS is verified only for Russian and Uzbek Expert");
  } else if(choice.provider!==primary.provider||choice.ttsModel!==primary.ttsModel) {
    throw Error("Expert provider/model not supported by existing locale transport; verify and extend the adapter before any request");
  }
  const voicePattern=isFish?/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/:/^[A-Za-z][A-Za-z0-9_-]{0,79}$/;
  const allowSharedFish=isFish&&["ru","uz"].includes(language)&&primary.provider===EXPERT_FISH_AUDIO_PROVIDER;
  if(!voicePattern.test(choice.voiceName)||(!allowSharedFish&&choice.voiceName.toLowerCase()===primary.voiceName.toLowerCase())) throw Error("Expert requires a distinct, explicitly selected AI voice");
  const transport=choice.transport??"openrouter";
  if(isFish&&transport!=="openrouter")throw Error("Fish Audio Expert requires openrouter transport");
  if(!["openrouter","gemini-direct"].includes(transport))throw Error("Unsupported Expert transport");
  const backupTransport=choice.backupTransport;
  if(backupTransport!==undefined){
    if(isFish||transport!=="gemini-direct"||backupTransport!=="openrouter")throw Error("Expert backupTransport is supported only as gemini-direct -> openrouter on Gemini API");
    openRouterModel(choice.ttsModel);
  }
  const spokenStyle=choice.spokenStyle??"";
  if(typeof spokenStyle!=="string"||spokenStyle.trim())throw Error("Expert spoken style is not verified for this adapter; choose the voice without unsupported instructions");
  const usesLocalWhisper=language==="uz"&&primary.transcriptionModel==="whisper-large-v3-turbo";
  if(transport==="openrouter"){openRouterModel(choice.ttsModel);if(!usesLocalWhisper)openRouterModel(primary.transcriptionModel);}
  const runtime={schemaVersion:1,scope:"expert",locale,status:choice.status,provider:isFish?EXPERT_FISH_AUDIO_PROVIDER:primary.provider,serviceName:isFish?"OpenRouter Free (Fish Audio)":primary.serviceName,ttsModel:choice.ttsModel,transcriptionModel:primary.transcriptionModel,voiceName:choice.voiceName,spokenStyle,outputFormat:primary.outputFormat,mp3BitrateKbps:primary.mp3BitrateKbps,sampleRateHz:primary.sampleRateHz,channels:primary.channels,transport,...(backupTransport?{backupTransport}:{}),ownerDecision:choice.ownerDecision};
  const configHash=expertVoiceConfigHash(runtime);
  return {...runtime,configHash,profileId:language+"-expert-"+configHash.slice(0,24)};
}
export function requireExpertVoiceReview(choice,primary,language,episodeId,policy,{allowPendingSample=true}={}) {
  if(policy?.voiceReviewEnabled!==true)throw Error("Expert voice review is disabled until the integration is validated");
  const runtime=resolveExpertCandidate(choice,primary,language);
  if(choice.configHash!==runtime.configHash||choice.profileId!==runtime.profileId||choice.capabilityEvidence?.configHash!==runtime.configHash||!nonempty(choice.capabilityEvidence?.source)||!nonempty(choice.capabilityEvidence?.finding)||!Number.isFinite(Date.parse(choice.capabilityEvidence?.checkedAt)))throw Error("Exact Expert voice capability verification is required");
  if(choice.status==="pending-owner-approval"&&allowPendingSample&&choice.sampleEpisodeId===episodeId&&choice.sampleAuthorization?.approvedBy==="owner"&&choice.sampleAuthorization.configHash===runtime.configHash&&choice.sampleAuthorization.episodeId===episodeId&&nonempty(choice.sampleAuthorization.ownerWording)&&Number.isFinite(Date.parse(choice.sampleAuthorization.approvedAt))){
    return {...choice,...runtime};
  }
  if(choice.status==="approved"&&(policy.productionEnabled===true||choice.sampleEpisodeId===episodeId)&&choice.approval?.approvedBy==="owner"&&choice.approval.configHash===runtime.configHash&&SHA.test(choice.approval.audioSha256??"")&&SHA.test(choice.approval.captionsSha256??"")&&nonempty(choice.approval.ownerWording)&&Number.isFinite(Date.parse(choice.approval.approvedAt)))return {...choice,...runtime};
  throw Error("Expert voice is not approved; only an explicitly authorized designated audition is allowed");
}
export function assertExpertTransport(profile,actual) {
  if(profile?.scope==="expert"&&actual!==profile.transport)throw Error("Expert transport differs from the verified voice choice");
}

/** An accepted/imported audition must never be silently purchased again. */
export function assertNoExpertSampleRepurchase(profile,episodeId) {
  if(profile.scope==="expert"&&profile.sampleEpisodeId===episodeId&&(profile.sampleAudio||profile.sampleCaptions||profile.approval))
    throw Error("Expert audition already exists. Restore the exact kept audio/captions and import; never regenerate automatically.");
}
