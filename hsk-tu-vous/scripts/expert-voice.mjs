import {createHash} from "node:crypto";
import {openRouterModel} from "./openrouter-voice.mjs";
const nonempty=x=>typeof x==="string"&&x.trim().length>0;
const SHA=/^[a-f0-9]{64}$/;
export const expertVoiceProfilePath=settings=>settings.voiceProfilePath.replace(/voice-profile\.json$/,"expert-voice-profile.json");
export function expertVoiceConfigHash(profile) {
  const {locale,provider,ttsModel,transcriptionModel,voiceName,spokenStyle,outputFormat,mp3BitrateKbps,sampleRateHz,channels,transport}=profile;
  return createHash("sha256").update(JSON.stringify({locale,provider,ttsModel,transcriptionModel,voiceName,spokenStyle,outputFormat,mp3BitrateKbps,sampleRateHz,channels,transport})).digest("hex");
}
/** Use the existing locale's proven audio/STT contract, not another TTS implementation.
 * Unknown providers or models remain explicitly blocked until an adapter is reviewed. */
export function resolveExpertCandidate(choice, primary, language) {
  const locale={ru:"ru-RU",tg:"tg-TJ"}[language];
  if(!locale||choice?.scope!=="expert"||choice.locale!==locale||primary?.locale!==locale||!["selected-unverified","pending-owner-approval","approved"].includes(choice.status)||![choice.voiceName,choice.ownerDecision].every(nonempty)) throw Error("Expert voice choice is missing or belongs to another locale");
  if(choice.provider!==primary.provider||choice.ttsModel!==primary.ttsModel) throw Error("Expert provider/model not supported by existing locale transport; verify and extend the adapter before any request");
  if(!/^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(choice.voiceName)||choice.voiceName.toLowerCase()===primary.voiceName.toLowerCase()) throw Error("Expert requires a distinct, explicitly selected AI voice");
  const transport=choice.transport??"openrouter";
  if(!["openrouter","gemini-direct"].includes(transport))throw Error("Unsupported Expert transport");
  const spokenStyle=choice.spokenStyle??"";
  if(typeof spokenStyle!=="string"||spokenStyle.trim())throw Error("Expert spoken style is not verified for this adapter; choose the voice without unsupported instructions");
  if(transport==="openrouter"){openRouterModel(choice.ttsModel);openRouterModel(primary.transcriptionModel);}
  const runtime={schemaVersion:1,scope:"expert",locale,status:choice.status,provider:primary.provider,serviceName:primary.serviceName,ttsModel:choice.ttsModel,transcriptionModel:primary.transcriptionModel,voiceName:choice.voiceName,spokenStyle,outputFormat:primary.outputFormat,mp3BitrateKbps:primary.mp3BitrateKbps,sampleRateHz:primary.sampleRateHz,channels:primary.channels,transport,ownerDecision:choice.ownerDecision};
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
