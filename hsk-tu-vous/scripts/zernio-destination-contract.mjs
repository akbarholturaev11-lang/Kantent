// Shared pure original destination/credential resolver. Worker receives the pinned owner map, never raw caller map or provider URL.
export const ZERNIO_SECRET_NAMES = Object.freeze({
  "ru-primary": ["ZERNIO_RU_API_KEY", "ZERNIO_API_KEY"],
  "tg-primary": ["ZERNIO_TG_API_KEY"],
  "tiktok-telegram": ["ZERNIO_TIKTOK_TELEGRAM_API_KEY"],
  "tiktok-facebook": ["ZERNIO_TIKTOK_FACEBOOK_API_KEY"],
  "ru-facebook-threads": ["ZERNIO_RU_FACEBOOK_THREADS_API_KEY"],
  "ru-expert": ["ZERNIO_EXPERT_API_KEY"],
  "uz-instagram-tiktok": ["ZERNIO_UZ_INSTAGRAM_TIKTOK_API_KEY"],
});
export function expertDuplicateDestinationFromMap(destinations,language,platform,accountId) {
  const config=destinations.expertDuplicateDestinations;
  const destination=config?.language===language?config.platforms?.[platform]:null;
  return destination?.verifiedAccountId===accountId?destination:null;
}

export function zernioTargetAccountFromMap(destinations,language,platform,env,accountId) {
  const duplicate=expertDuplicateDestinationFromMap(destinations,language,platform,accountId);
  const destination = duplicate ?? destinations.videoDestinations?.[language]?.platforms?.[platform];
  if (!destination || destination.ownerAuthorized !== true || typeof destination.account !== "string")
    throw Error("Zernio " + language + "/" + platform + " is not an owner-authorized video destination.");
  const verified = destination.verifiedAccountId;
  const credentialGroup = destination.credentialGroup;
  if (!/^[a-f0-9]{24}$/.test(verified ?? "") || !ZERNIO_SECRET_NAMES[credentialGroup])
    throw Error("No verified Zernio account ID/credential group for " + language + "/" + platform);
  if(accountId && accountId!==verified)throw Error("Requested account differs from verified owner account map; must exactly match");
  const variable = "ZERNIO_" + language.toUpperCase() + (duplicate?"_EXPERT_":"_") + platform.toUpperCase() + "_ACCOUNT_ID";
  const configured = typeof env[variable] === "string" ? env[variable].trim() : "";
  // Public account IDs (not API secrets) are bound to the owner's canonical map.
  // An Actions Variable may override only if it exactly matches the verified ID.
  if (configured && configured !== verified)
    throw Error(variable + " conflicts with the verified owner account map; refuse cross-language posting.");
  return { language, platform, accountId: verified, variable, expectedUsername: destination.account,
    credentialGroup, ...(duplicate?{expertDuplicate:true}:{}) };
}

export function zernioRouteFromMap(destinations,language,env,platform="instagram",accountId) {
  const destination = zernioTargetAccountFromMap(destinations,language,platform,env,accountId);
  const group = destination.credentialGroup;
  const names = ZERNIO_SECRET_NAMES[group];
  const matching = names.filter((name) => typeof env[name] === "string" && env[name].trim());
  if (matching.length > 1 && env[matching[0]].trim() !== env[matching[1]].trim()) {
    throw Error("Zernio " + group + ": conflicting legacy and named credentials; fix mapping before posting.");
  }
  const keyName = matching[0];
  if (!keyName) throw Error("No Zernio API key for " + group + "; never use another Zernio connection.");
  return { language, platform, group, secretName: keyName, secret: env[keyName].trim() };
}

