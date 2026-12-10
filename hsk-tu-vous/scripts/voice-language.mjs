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
