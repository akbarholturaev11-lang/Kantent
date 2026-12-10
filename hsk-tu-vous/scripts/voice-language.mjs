const UZBEK_APOSTROPHE = /['‘’ʻʼʹ`]/gu;

/** Keep the exact-word gate language aware without transliterating Tajik letters. */
export function normalizeVoiceToken(value, locale) {
  const normalized = String(value).toLocaleLowerCase("und");
  if (locale === "ru-RU") return normalized.replace(/[\u0300\u0301]/gu, "").replaceAll("ё", "е");
  if (locale === "uz-UZ") return normalized.replace(/[\u0300\u0301]/gu, "").replace(UZBEK_APOSTROPHE, "'");
  return normalized;
}

export function voiceTranscriptionLanguages(profile) {
  if (profile?.locale === "ru-RU") return ["ru-RU", "zh-CN"];
  if (profile?.locale === "tg-TJ") return ["tg-TJ", "cmn-Hans-CN"];
  if (profile?.locale === "uz-UZ") return ["uz-UZ", "zh-CN"];
  throw new Error("Voice transcription requires a configured Russian, Tajik, or Uzbek profile.");
}

export function assertVoiceEpisodeLanguage(episode, profile) {
  if (episode?.languageCode !== profile?.locale) {
    throw new Error(
      `Episode language ${episode?.languageCode ?? "missing"} does not match voice locale ${profile?.locale ?? "missing"}. Refused to mix language audio and captions.`,
    );
  }
}

/** Resume and fallback must never reuse audio produced with another language/profile. */
export function assertReusableVoiceMetadata(metadata, profile) {
  const legacyRussian = profile.locale === "ru-RU" && profile.scope !== "expert";
  if (
    metadata?.provider !== profile.provider ||
    metadata.ttsModel !== profile.ttsModel ||
    metadata.voice !== profile.voiceName ||
    metadata.transcriptionModel !== profile.transcriptionModel ||
    (metadata.voiceProfileId !== undefined && metadata.voiceProfileId !== profile.profileId) ||
    (metadata.languageCode !== undefined && metadata.languageCode !== profile.locale) ||
    (!legacyRussian &&
      (metadata.voiceProfileId !== profile.profileId || metadata.languageCode !== profile.locale))
  ) {
    throw new Error("Saved audio language, model or voice profile does not match the active approved profile.");
  }
}

/** Authorize one existing Uzbek lesson audition; never approve a voice or publish. */
export function authorizeUzbekPrimarySample(profile, episode, {ttsModel,ownerWording,now=new Date().toISOString()}={}) {
  const evidence=profile?.capabilityEvidence, choice=profile?.auditionSelection;
  if(profile?.locale!=="uz-UZ"||profile.status!=="selected-unverified"||profile.provider!=="openrouter-fish-audio"||profile.transport!=="openrouter"||profile.transcriptionModel!=="whisper-large-v3-turbo"||profile.ttsModel!==ttsModel||!ttsModel?.endsWith(":free")||profile.modelDecisionRequired||choice?.selectedBy!=="owner"||!choice.ownerWording?.trim()||!evidence?.source?.trim()||!evidence.finding?.trim()||!Number.isFinite(Date.parse(evidence.checkedOn))||profile.licenseEvidence?.status!=="owner-confirmed-public-openrouter-free"||!ownerWording?.trim()||!Number.isFinite(Date.parse(now)))throw Error("Exact verified Uzbek voice choice, free model and actual owner sample authorization are required");
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(episode?.id??"")||episode.languageCode!==profile.locale||episode.contentIdentity?.type!=="lesson"||episode.contentIdentity?.id!==episode.id||episode.contentIdentity?.language!=="uz")throw Error("The designated sample must be an existing localized Uzbek lesson");
  if(profile.sampleEpisodeId||profile.sampleAudio||profile.sampleCaptions||profile.approval)throw Error("A previous sample or approval exists; do not overwrite it");
  return {...profile,status:"pending-owner-approval",sampleEpisodeId:episode.id,sampleAuthorization:{approvedBy:"owner",approvedAt:now,ownerWording,episodeId:episode.id,voiceName:profile.voiceName,ttsModel:profile.ttsModel}};
}
