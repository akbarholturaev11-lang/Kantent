import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scope = new AsyncLocalStorage();
export function readLanguages(rootDir = root) {
  const config = JSON.parse(fs.readFileSync(path.join(rootDir, "content/languages.json"), "utf8"));
  if (config.schemaVersion !== 1 || !config.languages || typeof config.languages !== "object" || Array.isArray(config.languages))
    throw new Error("Invalid content/languages.json languages map.");
  const seenCodes = new Set();
  for (const [language, entry] of Object.entries(config.languages)) {
    if (!/^[a-z]{2}$/.test(language) || typeof entry?.languageCode !== "string" ||
        !/^[a-z]{2}-[A-Z]{2}$/.test(entry.languageCode) || seenCodes.has(entry.languageCode) ||
        typeof entry.contentRoot !== "string" || !/^content(?:\/locales\/[a-z]{2})?$/.test(entry.contentRoot))
      throw new Error("Invalid content/languages.json entry for " + language);
    seenCodes.add(entry.languageCode);
  }
  if (!Array.isArray(config.defaultProductionLanguages) ||
      !config.defaultProductionLanguages.length || new Set(config.defaultProductionLanguages).size !== config.defaultProductionLanguages.length)
    throw new Error("Invalid content/languages.json production languages.");
  for (const language of config.defaultProductionLanguages) {
    if (!config.languages[language]) throw new Error("Unsupported production language: " + language);
  }
  return config;
}

export function configuredLanguages(rootDir = root) {
  return Object.keys(readLanguages(rootDir).languages);
}

export function configuredLanguageCodes(rootDir = root) {
  return Object.values(readLanguages(rootDir).languages).map((entry) => entry.languageCode);
}

export function languageFromCode(languageCode, rootDir = root) {
  const entry = Object.entries(readLanguages(rootDir).languages).find(([, spec]) => spec.languageCode === languageCode);
  if (!entry) throw new Error(`Unsupported episode/locale languageCode: ${languageCode ?? "missing"}.`);
  return entry[0];
}

export function requireLanguage(language) {
  const allowed = configuredLanguages(root);
  if (!allowed.includes(language)) throw new Error(`Language must be ${allowed.join(", ")}; no language fallback is allowed.`);
  return language;
}
export function activeLanguage() {
  return requireLanguage(scope.getStore() ?? process.env.HSK_CONTENT_LANGUAGE ?? "ru");
}
export function withLanguage(language, work) {
  return scope.run(requireLanguage(language), work);
}
export function languageSettings(language = activeLanguage()) {
  const selected = readLanguages().languages[requireLanguage(language)];
  const contentRoot = path.resolve(root, selected.contentRoot);
  if (contentRoot !== path.join(root, "content") && !contentRoot.startsWith(path.join(root, "content/locales") + path.sep))
    throw new Error("Language contentRoot must stay inside content/.");
  return { ...selected, language, contentRoot,
    voiceProfilePath: path.join(contentRoot, "voice-profile.json"),
    ctaLabPath: path.join(contentRoot, "cta-lab.json"),
    hookLabPath: path.join(contentRoot, "hook-lab.json"),
  };
}
export function languageEnvironment(language = activeLanguage()) {
  return { ...process.env, HSK_CONTENT_LANGUAGE: requireLanguage(language) };
}
export function isPromoId(id) {
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id??''))throw Error('Invalid content ID');
  return fs.existsSync(path.join(root,'content/promos',id+'.json'));
}
export function editorialTarget() {
  const value = process.env.HSK_EDITORIAL_TARGET;
  if (value === undefined) return null;
  if (!/^(instagram|youtube|tiktok|threads|facebook)\.[a-f0-9]{64}$/.test(value))
    throw Error("Invalid native editorial target");
  return value;
}
export function generatedVoicePath(id, language = activeLanguage()) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id ?? "")) throw new Error("Invalid episode ID.");
  if(editorialTarget())return `generated/editorial/${requireLanguage(language)}/${id}/${editorialTarget()}`;
  if(isPromoId(id))return `generated/promos/${id}/${requireLanguage(language)}`;
  return requireLanguage(language) === "ru" ? `generated/${id}` : `generated/${language}/${id}`;
}
export function lessonSourceHash(episode) {
  return createHash("sha256").update(JSON.stringify(episode)).digest("hex");
}
export function ctaSourceHash(lab) {
  // The localization binding covers shared RU/TJ platforms only. A RU-only
  // Threads variant must not invalidate unchanged Tajik drafts or receipts.
  const {threads:ruOnlyThreads,...sharedVariants}=lab.platformVariants??{};
  // A non-production Instagram review candidate is not a change to the
  // shared localized offer or its existing production templates.
  for(const platform of ["instagram","facebook"]){
    if(sharedVariants[platform]?.reviewVariant){
      const {reviewVariant,...active}=sharedVariants[platform];
      sharedVariants[platform]=active;
    }
  }
  return lessonSourceHash({ offer: lab.offer, policy: lab.policy, platformVariants: sharedVariants,
    sourcePolicy: lab.sourcePolicy, activeRules: (lab.corrections ?? []).map(({id,rule,supersedes,scope}) => ({id,rule,supersedes,scope})) });
}
export function assertEpisodeLanguage(episode, language = activeLanguage()) {
  const wanted = languageSettings(language).languageCode;
  if ((episode.languageCode ?? "ru-RU") !== wanted) throw new Error(`Episode language ${episode.languageCode ?? "missing"} does not match ${wanted}. Refused to mix language artifacts.`);
}
export function assertLocalizedLessonSource(episode, canonical, language = activeLanguage()) {
  requireLanguage(language);
  if (language === "ru") return;
  assertEpisodeLanguage(episode, language);
  if (episode.localization?.sourceHash !== lessonSourceHash(canonical) ||
      episode.localization?.sourceEpisodeId !== canonical.id || episode.localization?.language !== language ||
      episode.id !== canonical.id || episode.date !== canonical.date)
    throw new Error("LOCALIZATION_REQUIRED: translation is not bound to the current canonical lesson. Review/retranslate before voice or rendering.");
}
