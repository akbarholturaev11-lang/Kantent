import { editorialKeywordRule, ctaEndingByKind, seriesPartWithoutCta, unifiedCommentCtaRule } from "./cta-endings.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { validatePlatformCtaConfig, instagramDmOffer, INSTAGRAM_DM_FORMAT } from "./platform-cta.mjs";
import { languageSettings, activeLanguage, ctaSourceHash } from "./language-context.mjs";

export const CTA_LAB_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../content/cta-lab.json",
);
export const CTA_PRIMARY_METRIC = "profile-link-clickers-per-1000-views";
const LEGACY_CTA_PRIMARY_METRIC = "hsk-commenters-per-1000-views";

const clone = (value) => JSON.parse(JSON.stringify(value));
const stable = (value) =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );
const digest = (value) =>
  createHash("sha256").update(stable(value)).digest("hex");
const clean = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .trim();
const required = (value, field) => {
  if (!clean(value)) throw new Error(`${field} is required.`);
  return clean(value);
};
const identifier = (value, field) => {
  required(value, field);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value))
    throw new Error(
      `${field} must use lowercase letters, numbers, and hyphens.`,
    );
  return value;
};
const timestamp = (value, field) => {
  required(value, field);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/u.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    throw new Error(`${field} must be an ISO date-time with timezone.`);
  if (!/(Z|[+-]\d{2}:\d{2})$/u.test(value))
    throw new Error(`${field} needs a timezone.`);
  return new Date(value).toISOString();
};
const count = (value, name, { optional = false } = {}) => {
  if (value === undefined || value === null) {
    if (optional) return null;
    throw new Error(`${name} is required; missing is not zero.`);
  }
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error(`${name} must be a nonnegative integer.`);
  return value;
};
const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};
const rounded = (value) =>
  value === null ? null : Math.round(value * 1000) / 1000;
const nextId = (prefix, records) =>
  `${prefix}-${String(records.length + 1).padStart(4, "0")}`;
const assertUnique = (records, name) => {
  if (
    !Array.isArray(records) ||
    records.some((item) => !item.id) ||
    new Set(records.map((item) => item.id)).size !== records.length
  )
    throw new Error(`${name} must be an array with unique immutable IDs.`);
};

export function currentCtaRuleVersion(lab) {
  return `cta-policy-v${lab.corrections.length}`;
}

export function getActiveCtaCorrections(lab, { episodeId, formatId } = {}) {
  const superseded = new Set(
    lab.corrections.flatMap((item) => item.supersedes ?? []),
  );
  return lab.corrections
    .filter(
      (item) =>
        !superseded.has(item.id) &&
        (item.scope.type === "series" ||
          (item.scope.type === "episode" &&
            item.scope.episodeId === episodeId) ||
          (item.scope.type === "format" && item.scope.formatId === formatId)),
    )
    .map((item) => ({ ...clone(item), status: "active" }));
}

function validateLab(lab) {
  const platformErrors = validatePlatformCtaConfig(lab);
  if (platformErrors.length) throw new Error("Invalid platform CTA configuration: " + platformErrors.join("; "));
  if (
    lab.version !== 1 ||
    !Number.isSafeInteger(lab.revision) ||
    lab.revision < 0
  )
    throw new Error("Unsupported CTA lab version/revision.");
  for (const field of ["corrections", "experiments", "readbacks", "promotions"])
    assertUnique(lab[field], field);
  const seen = new Map();
  for (const correction of lab.corrections) {
    if (correction.ruleVersion !== `cta-policy-v${seen.size + 1}`)
      throw new Error("CTA correction versions must be sequential.");
    for (const id of correction.supersedes ?? []) {
      if (!seen.has(id))
        throw new Error(
          `Correction ${id} cannot supersede a missing or future record.`,
        );
      if (stable(seen.get(id).scope) !== stable(correction.scope))
        throw new Error("A replacement correction must have the same scope.");
    }
    seen.set(correction.id, correction);
  }
  for (const experiment of lab.experiments) {
    if (digest(experiment.copySnapshot) !== experiment.copyHash)
      throw new Error(`CTA copy snapshot changed: ${experiment.id}.`);
  }
  for (const readback of lab.readbacks) {
    const experiment = lab.experiments.find(
      (item) => item.id === readback.experimentId,
    );
    if (
      !experiment ||
      readback.copyHash !== experiment.copyHash ||
      stable(readback.experimentSnapshot) !== stable(experiment)
    )
      throw new Error(
        `Readback ${readback.id} is not bound to its registered CTA snapshot.`,
      );
  }
}

export async function readCtaLab(filePath = languageSettings().ctaLabPath) {
  const lab = JSON.parse(await fs.readFile(filePath, "utf8"));
  validateLab(lab);
  if (activeLanguage() !== "ru" && filePath === languageSettings().ctaLabPath) {
    if (lab.languageCode !== languageSettings().languageCode) throw new Error("CTA Lab language mismatch.");
    const shared = JSON.parse(await fs.readFile(CTA_LAB_PATH, "utf8"));
    if (lab.localization?.sourceHash !== ctaSourceHash(shared))
      throw new Error("LOCALIZATION_REQUIRED: central CTA direction/rules changed. Review the translated CTA and cue words before production.");
  }
  return lab;
}

// Append-only ledger plus revision check prevents two MCP clients losing corrections.
export async function writeCtaLab(lab, filePath = languageSettings().ctaLabPath) {
  validateLab(lab);
  const lockPath = `${filePath}.lock`;
  let lock;
  try {
    lock = await fs.open(lockPath, "wx");
  } catch (error) {
    if (error.code === "EEXIST")
      throw new Error(
        "CTA lab is being updated. Read the latest lab and retry; do not remove its lock during a write.",
      );
    throw error;
  }
  const temporary = `${filePath}.${randomUUID()}.tmp`;
  try {
    const previous = await readCtaLab(filePath);
    if (previous.revision !== lab.revision)
      throw new Error(
        "CTA lab revision changed. Read the latest lab and retry.",
      );
    for (const field of [
      "corrections",
      "experiments",
      "readbacks",
      "promotions",
    ]) {
      if (
        lab[field].length < previous[field].length ||
        previous[field].some(
          (entry, index) => stable(entry) !== stable(lab[field][index]),
        )
      )
        throw new Error(
          `CTA ${field} history is immutable. Append a new version or replacement snapshot.`,
        );
    }
    const saved = { ...lab, revision: lab.revision + 1 };
    await fs.writeFile(
      temporary,
      `${JSON.stringify(saved, null, 2)}\n`,
      "utf8",
    );
    await fs.rename(temporary, filePath);
    return saved;
  } finally {
    await fs.rm(temporary, { force: true });
    await lock.close();
    await fs.rm(lockPath, { force: true });
  }
}

export function createCtaCorrection({
  lab,
  ownerWording,
  rule,
  scope = { type: "series" },
  supersedes = [],
  createdAt = new Date().toISOString(),
  source = "owner-correction",
}) {
  required(ownerWording, "ownerWording");
  required(rule, "rule");
  if (!["series", "episode", "format"].includes(scope.type))
    throw new Error("Correction scope must be series, episode, or format.");
  if (scope.type === "episode") required(scope.episodeId, "scope.episodeId");
  if (scope.type === "format") required(scope.formatId, "scope.formatId");
  const active = getActiveCtaCorrections(lab, scope);
  for (const id of supersedes) {
    const prior = active.find((item) => item.id === id);
    if (!prior || stable(prior.scope) !== stable(scope))
      throw new Error(
        `Cannot replace ${id}: it must be active and have the same scope.`,
      );
  }
  return {
    id: nextId("cta-correction", lab.corrections),
    ruleVersion: `cta-policy-v${lab.corrections.length + 1}`,
    createdAt: timestamp(createdAt, "createdAt"),
    source,
    ownerWording, // Preserve the owner's exact words, including spelling.
    rule: clean(rule),
    scope: clone(scope),
    supersedes: [...supersedes],
    effect: "mandatory-owner-policy",
    performanceEvidence: "not-a-performance-result",
  };
}

export function ctaCopySnapshot(episode) {
  return {
    cta: clean(episode.cta),
    scenes: (episode.scenes ?? [])
      .filter((scene) => scene.kind === "cta")
      .map((scene) => ({
        id: scene.id,
        narration: clean(scene.narration),
        headline: clean(scene.headline),
        screenCaption: clean(scene.screenCaption),
        captionStyleId: scene.captionStyleId ?? null,
        visualBeats: clone(scene.visualBeats ?? []),
        editPlan: clean(scene.editPlan),
      })),
    placement: ctaPlacementSnapshot(episode),
  };
}

export function ctaPlacementSnapshot(episode) {
  const scenes = episode.scenes ?? [];
  return scenes.flatMap((scene, sceneIndex) => {
    if (scene.kind !== "cta") return [];
    const before = scenes.slice(0, sceneIndex);
    return [{
      sceneId: scene.id,
      sceneIndex,
      precedingSceneIds: before.map((item) => item.id),
      durationSec: scene.durationSec ?? null,
      plannedStartSec: before.every((item) => Number.isFinite(item.durationSec))
        ? before.reduce((total, item) => total + item.durationSec, 0)
        : null,
    }];
  });
}

export function ctaContextSnapshot(episode) {
  // Use authored content, not imported timing fields, to bind the hypothesis.
  // A different hook, lesson, voice, or topic needs a fresh registration.
  const nonCtaContent = (episode.scenes ?? []).filter((scene) => scene.kind !== "cta").map((scene) => ({
    id: scene.id,
    kind: scene.kind,
    narration: clean(scene.narration),
    headline: clean(scene.headline),
    screenCaption: clean(scene.screenCaption),
    captionStyleId: scene.captionStyleId ?? null,
    visualBeats: clone(scene.visualBeats ?? []),
    cards: clone(scene.cards ?? []),
    editPlan: clean(scene.editPlan),
    ...(scene.promoVisual ? {promoVisual:clone(scene.promoVisual)} : {}),
    ...(scene.motionBeats?.length ? {motionBeats:clone(scene.motionBeats)} : {}),
  }));
  return {
    level: episode.level ?? null,
    topic: episode.topic ?? null,
    hookFormatId: episode.hookExperiment?.formatId ?? null,
    voiceProfileId: episode.voiceProfileId ?? null,
    voiceProvider: episode.voiceProvider ?? null,
    nonCtaContentHash: digest(nonCtaContent),
    ...(episode.editorial ? {editorialScriptHash:episode.editorial.scriptHash,
      platform:episode.editorial.platform,accountId:episode.editorial.accountId} : {}),
    ...(episode.scenes?.some(scene=>scene.motionBeats?.length)
      ? {motionDesign:episode.motionDesign === true,motionDesignStyle:episode.motionDesignStyle ?? null} : {}),
  };
}

const normalizeVoiceProvider = (provider) =>
  provider === "text-to-speech.online" ? "text-to-speech-online" : provider;

const CTA_LOCALE_RULES = {
  "ru-RU": {
    tiktokAi: /(?:^|[^\p{L}])ИИ(?:$|[^\p{L}])/u,
    invite: /попроб/iu,
    pointerPhrase: /(?:^|[^\p{L}])сюда(?=$|[^\p{L}])/giu,
    pointerCue: "сюда",
    profile: /профил/iu,
    link: /ссылк/iu,
    download: /скача/iu,
    competing: /(сохран[иите]|подпиш|постав[ььте].*лайк|напиши(?:те)?\s+ответ|ответь)/iu,
    unverifiedClaims: /(автоматич|мгновенн|гарантир|за\s+\d+\s+(?:дн|недел|час)|бесплатн)/iu,
    commentDm: /(коммент|директ|личн.*сообщ|пришл.*ссылк|отправл.*ссылк)/iu,
    threadsAllowed: true,
  },
  "tg-TJ": {
    tiktokAi: /зеҳни сунъ/iu,
    invite: /санҷ|озмо/iu,
    pointerPhrase: /(?:^|[^\p{L}])ин\s+ҷо(?=$|[^\p{L}])/giu,
    pointerCue: "ҷо",
    profile: /профил|саҳифа/iu,
    link: /пайванд/iu,
    download: /боргир|зеркаш/iu,
    competing: /захира\s+кун|обуна\s+шав|лайк\s+мон|ҷавоб\s+навис/iu,
    unverifiedClaims: /худкор|фавр[иӣ]|кафолат|ройгон|дар\s+\d+\s+(?:рӯз|ҳафта|соат)/iu,
    commentDm: /шарҳ\s+навис|директ|паём[иӣ]?\s+шахс|пайванд.*мефирист/iu,
    threadsAllowed: false,
  },
  "uz-UZ": {
    tiktokAi: /(?:(?:^|[^\p{L}])AI(?:$|[^\p{L}])|sun['‘’ʻʼ]?iy\s+intellekt)/iu,
    invite: /sina|sinab/iu,
    pointerPhrase: /(?:^|[^\p{L}])bu\s+yerga(?=$|[^\p{L}])/giu,
    pointerCue: "yerga",
    profile: /profil|sahifa/iu,
    link: /havola|ss[iy]lka/iu,
    download: /yuklab\s+ol/iu,
    competing: /saqla(?:b\s+qol|ng)?|obuna\s+bo['‘’ʻʼ]?l|layk\s+bos|javob\s+yoz/iu,
    unverifiedClaims: /avtomatik|darhol|zudlik|kafolat|bepul|\d+\s+(?:kun|hafta|soat)\s+ichida/iu,
    commentDm: /izoh\s+yoz|kament|direkt|shaxsiy\s+xabar|havola.*yubor/iu,
    threadsAllowed: false,
  },
};

function ctaRuleForLocale(localeOrTajik) {
  if (typeof localeOrTajik === "boolean") return CTA_LOCALE_RULES[localeOrTajik ? "tg-TJ" : "ru-RU"];
  return CTA_LOCALE_RULES[localeOrTajik ?? "ru-RU"] ?? CTA_LOCALE_RULES["ru-RU"];
}

/** Owner rule 2026-12-07: «сюда, сюда и сюда» / «ин ҷо, ин ҷо ва ин ҷо» / «bu yerga, bu yerga va bu yerga» — three spoken pointers. */
export function pointerRoute(text, localeOrTajik) {
  const hits = String(text ?? "").match(ctaRuleForLocale(localeOrTajik).pointerPhrase) ?? [];
  return hits.length >= 3;
}

export function validateCtaEpisode(
  episode,
  lab,
  { requireRegistration = true } = {},
) {
  if (episode.endingPolicy === "no-cta") {
    // Owner rule 2026-12-07: a dated serial part may end without a CTA.
    // Owner rule 2026-12-13: Threads also ends without a video CTA under unifiedCommentCta.
    const errors = [];
    const contentType = episode.contentIdentity?.type ?? (episode.kind === "advertisement" ? "advertisement" : "lesson");
    const threadsNoCta = episode.threadsNoVideoCta === true && episode.ctaPlatform === "threads" &&
      Boolean(unifiedCommentCtaRule(lab, { contentType, date: episode.date }));
    if (!threadsNoCta && !seriesPartWithoutCta(lab, { contentType: episode.contentIdentity?.type, date: episode.date }))
      errors.push("Only a serial part dated from contentTypeEndings.seriesPart.effectiveFromDate may end without a CTA.");
    if (episode.scenes?.some((scene) => scene.kind === "cta") || episode.cta !== undefined ||
        episode.ctaExperiment !== undefined || episode.ctaEnding !== undefined ||
        (!threadsNoCta && episode.ctaPlatform !== undefined))
      errors.push("A CTA-free serial part must not carry a CTA scene, text, ending, platform or registration.");
    if (lab.languageCode && episode.languageCode !== lab.languageCode)
      errors.push("CTA lab language must match the episode language.");
    return { valid: errors.length === 0, errors, warnings: [], ruleVersion: currentCtaRuleVersion(lab), activeCorrectionIds: [], endingPolicy: "no-cta" };
  }
  const errors = [];
  const warnings = [];
  const experiment = episode.ctaExperiment;
  const active = getActiveCtaCorrections(lab, {
    episodeId: episode.id,
    formatId: experiment?.formatId,
  });
  const ruleVersion = currentCtaRuleVersion(lab);
  const snapshot = ctaCopySnapshot(episode);
  if (snapshot.scenes.length !== 1)
    errors.push("Exactly one CTA scene is required.");
  const spoken = snapshot.scenes.map((scene) => scene.narration).join(" ");
  const rule = ctaRuleForLocale(episode.languageCode);
  if (lab.languageCode && episode.languageCode !== lab.languageCode)
    errors.push("CTA lab language must match the episode language.");
  const ending = episode.ctaEnding === undefined ? null : ctaEndingByKind(lab, episode.ctaEnding);
  const contentType = episode.contentIdentity?.type ?? (episode.kind === "advertisement" ? "advertisement" : "lesson");
  const configuredUnified = episode.ctaMode === "unified-comment-hsk"
    ? unifiedCommentCtaRule(lab, { contentType, date: episode.date })
    : null;
  const unified = configuredUnified && episode.editorial?.ctaRoute==="comment-keyword"
    ? editorialKeywordRule(configuredUnified) : configuredUnified;
  if (episode.ctaMode === "unified-comment-hsk" && !unified)
    errors.push("Unified comment CTA requires an approved contentTypeEndings.unifiedCommentCta rule matching the episode type and date.");
  const dm=instagramDmOffer(lab,episode);
  if((episode.ctaReviewOnly===true||episode.ctaSharedPrivateMessage===true)&&!dm)
    errors.push("Shared private-message CTA requires its verified locale-specific creative and rollout mode.");
  if (episode.ctaEnding !== undefined) {
    // Owner rule 2026-11-09: advertisement / serial-part endings are checked
    // against their approved copy and cue visuals, not the download CTA.
    if (!ending) errors.push(`Unknown CTA ending "${episode.ctaEnding}"; use cta-lab.json#contentTypeEndings.`);
    else {
      if (snapshot.cta !== clean(ending.copy) || clean(spoken) !== clean(ending.copy))
        errors.push(`${ending.kind} CTA must be exactly the approved ending copy.`);
      if (stable(snapshot.scenes[0]?.visualBeats ?? []) !== stable(ending.sceneTemplate.visualBeats))
        errors.push(`${ending.kind} CTA visuals must match the approved ending template.`);
      if (experiment && experiment.formatId !== ending.formatId)
        errors.push(`${ending.kind} CTA must be registered with formatId ${ending.formatId}.`);
    }
  }
  if (!ending && unified) {
    if (!unified.commentPlatforms?.includes(episode.ctaPlatform))
      errors.push(`Unified comment CTA does not apply to platform "${episode.ctaPlatform}".`);
    if (snapshot.cta !== clean(unified.copy) || clean(spoken) !== clean(unified.copy))
      errors.push("Unified CTA must use the exact approved comment-HSK copy.");
    if (stable(snapshot.scenes[0]?.visualBeats ?? []) !== stable(unified.sceneTemplate.visualBeats))
      errors.push("Unified CTA visuals must match the approved cue-linked template.");
    if (experiment && (experiment.formatId !== unified.formatId || experiment.keyword !== unified.keyword))
      errors.push(`Unified CTA must register with formatId ${unified.formatId} and keyword ${unified.keyword}.`);
  } else if (!ending && episode.ctaPlatform === "tiktok") {
    const variant = lab.platformVariants?.tiktok;
    if (variant?.deliveryMode !== "ai-install-guide" ||
        snapshot.cta !== clean(variant?.canonicalRussian) ||
        clean(spoken) !== clean(variant?.canonicalRussian))
      errors.push("TikTok CTA must use the selected language's approved AI-install-help wording.");
    if (stable(snapshot.scenes[0]?.visualBeats ?? []) !== stable(variant?.sceneTemplate?.visualBeats ?? []))
      errors.push("TikTok CTA visuals must use the approved cue-linked template.");
    if (experiment && experiment.formatId !== "tiktok-ai-install")
      errors.push("New TikTok CTA must register as tiktok-ai-install.");
    if (!/hskai\.app/iu.test(spoken) || !/HSK\s+AI/u.test(spoken) ||
        !rule.tiktokAi.test(spoken))
      errors.push("TikTok CTA must name the site, app and viewer's AI assistant.");
  } else if (!ending && episode.ctaPlatform === "threads") {
    const variant=lab.platformVariants?.threads;
    if (!rule.threadsAllowed || variant?.status!=="approved" || variant.deliveryMode!=="post-text-link" ||
        snapshot.cta!==clean(variant.canonicalRussian) || clean(spoken)!==clean(variant.canonicalRussian))
      errors.push("Threads lesson CTA must use the exact owner-approved RU post-text-link wording.");
    if (stable(snapshot.scenes[0]?.visualBeats ?? [])!==stable(variant?.sceneTemplate?.visualBeats ?? []))
      errors.push("Threads CTA must use the approved cue-linked visual template.");
    if (experiment && experiment.formatId!=="threads-post-text-link")
      errors.push("Threads lesson CTA must register as threads-post-text-link.");
  } else if (dm) {
    if(snapshot.cta!==clean(dm.canonicalRussian)||clean(spoken)!==clean(dm.canonicalRussian))
      errors.push("Instagram HSK CTA requires exact verified locale wording.");
    const beats=snapshot.scenes[0]?.visualBeats??[];
    if((episode.ctaReviewOnly===true||episode.ctaSharedPrivateMessage===true)&&
       stable(beats)!==stable(dm.sceneTemplate?.visualBeats??[]))
      errors.push("Shared private-message visuals must match the one canonical cue template.");
    const comment=beats.findIndex(b=>b.actionIcon==="comment"&&/\bHSK\b/u.test(b.hero??""));
    const direct=beats.findIndex(b=>b.actionIcon==="direct-message");
    const cueAt=b=>clean(spoken).toLocaleLowerCase("und").indexOf(clean(b?.syncCueText).toLocaleLowerCase("und"));
    if(comment<0||direct<=comment||!clean(beats[comment]?.syncCueText)||!clean(beats[direct]?.syncCueText)||
       cueAt(beats[comment])<0||cueAt(beats[direct])<=cueAt(beats[comment])||
       beats.some(b=>b.screenImage))
      errors.push("Instagram HSK CTA requires ordered keyword-comment and Direct cues; no reused or simulated UI screenshot.");
    if(experiment&&(experiment.formatId!==INSTAGRAM_DM_FORMAT||experiment.offerId!==dm.offerId||experiment.keyword!=="HSK"))
      errors.push("Instagram HSK CTA requires its own immutable offer, keyword and format.");
  } else if (!ending) for (const [field, text] of [
    ["cta", snapshot.cta],
    ["CTA narration", spoken],
  ]) {
    if (!rule.invite.test(text)) errors.push(`${field}: invite viewers to try HSK AI.`);
    if (!/HSK\s+AI/u.test(text)) errors.push(`${field}: name HSK AI exactly.`);
    // Owner rule 2026-12-07 (YouTube): three spoken "here" words replace the
    // profile/link/download directions; the frames show each place.
    if (!pointerRoute(text, episode.languageCode)) {
      if (!rule.profile.test(text)) errors.push(`${field}: direct viewers to the profile.`);
      if (!rule.link.test(text)) errors.push(`${field}: ask viewers to open the profile link.`);
      if (!rule.download.test(text))
        errors.push(`${field}: direct viewers to download HSK AI.`);
    }
    if (rule.competing.test(text))
      errors.push(
        `${field}: remove competing save/follow/quiz actions from the main CTA.`,
      );
    if (rule.unverifiedClaims.test(text))
      errors.push(
        `${field}: remove unverified automation, speed, guarantee, or free-offer claims.`,
      );
  }
  if (!dm && !unified && rule.commentDm.test(spoken))
    errors.push("CTA narration: remove the superseded comment/DM route.");
  if (!ending && !dm && !unified && active.some((item) => item.id === "cta-correction-0008")) {
    const screenshots = snapshot.scenes[0]?.visualBeats
      .filter((beat) => beat.screenImage)
      .map((beat) => ({ image: beat.screenImage, cue: beat.syncCueText }));
    const pointer = pointerRoute(spoken, episode.languageCode), here = rule.pointerCue;
    const expected = pointer
      ? (episode.ctaPlatform === "youtube"
        ? [{ image: "cta/youtube-telegram-profile.jpg", cue: here }, { image: "cta/youtube-open-link-browser.jpg", cue: here }]
        : episode.ctaPlatform === "facebook" ? []
          : [{ image: "cta/instagram-profile.png", cue: here }, { image: "cta/instagram-links.png", cue: here }])
      : episode.ctaPlatform === "youtube"
      ? [
          { image: "cta/youtube-telegram-profile.jpg", cue: "Зайди" },
          { image: "cta/youtube-open-link-browser.jpg", cue: "Открой" },
          { image: "cta/website-download.png", cue: "скачай" },
        ]
      : [
          { image: "cta/instagram-profile.png", cue: "Зайди" },
          { image: "cta/instagram-links.png", cue: "Открой" },
          { image: "cta/website-download.png", cue: "скачай" },
        ];
    if (JSON.stringify(screenshots) !== JSON.stringify(expected))
      errors.push(pointer
        ? "CTA visuals must point, on the second and third spoken «here», at the owner-supplied profile and link screenshots."
        : "CTA visuals must show profile, profile links, then website download on their matching word cues.");
    if (snapshot.scenes[0]?.visualBeats.some((beat) => beat.actionIcon === "comment" || beat.actionIcon === "direct-message"))
      errors.push("CTA visuals: remove the superseded comment/DM actions.");
  }
  if (requireRegistration) {
    if (!experiment)
      errors.push("Register this CTA before voice preparation/rendering.");
    else {
      if (experiment.ruleVersion !== ruleVersion)
        errors.push(
          `CTA must acknowledge current mandatory rule version ${ruleVersion}.`,
        );
      const registered = lab.experiments.find(
        (item) => item.id === experiment.id,
      );
      if (!registered)
        errors.push(
          "CTA experiment ID is not present in the immutable registration ledger.",
        );
      else {
        if (registered.episodeId !== episode.id)
          errors.push("CTA registration belongs to a different episode.");
        if (registered.copyHash !== digest(snapshot))
          errors.push(
            "CTA changed after registration. Register a new version; preserve old attribution.",
          );
        const registeredContext = {
          ...registered.contextSnapshot,
          voiceProvider: normalizeVoiceProvider(
            registered.contextSnapshot.voiceProvider,
          ),
        };
        const currentContext = {
          ...ctaContextSnapshot(episode),
          voiceProvider: normalizeVoiceProvider(episode.voiceProvider),
        };
        if (stable(registeredContext) !== stable(currentContext))
          errors.push("Episode context changed after CTA registration. Register a new version for the current level, topic, hook, lesson, and voice.");
        if (stable(experiment) !== stable(ctaExperimentMetadata(registered)))
          errors.push("CTA metadata differs from its immutable registration.");
        const missing = active.filter(
          (item) => !registered.acknowledgedCorrectionIds.includes(item.id),
        );
        if (missing.length)
          errors.push(
            `Acknowledge owner corrections: ${missing.map((item) => item.id).join(", ")}.`,
          );
      }
    }
  }
  warnings.push(
    "Text checks do not prove visual/audio sync. Review each active owner correction against the actual narration and rendered frames.",
  );
  warnings.push(episode.ctaPlatform === "tiktok"
    ? "TikTok asks viewers to ask their AI how to install HSK AI from hskai.app; no successful AI answer or installation is guaranteed. Exact-preview approval and language-matched account verification remain required."
    : dm ? "Instagram uses the verified HSK keyword rule; delivery counters are not evidence of this video's downloads. Inspect exact cue visuals and approve the preview."
    : episode.ctaPlatform==="threads" && !ending
      ? "Threads requires its download link in the actual post text; CTA script validation does not establish native delivery or downloads."
      : "The CTA directs viewers to the profile link and website; text checks do not verify current site availability or actual downloads.");
  return {
    valid: errors.length === 0,
    errors,
    warnings,
    ruleVersion,
    activeCorrectionIds: active.map((item) => item.id),
  };
}

export function ctaExperimentMetadata(experiment) {
  return Object.fromEntries(
    [
      "id",
      "formatId",
      "ruleVersion",
      "offerId",
      "keyword",
      "hypothesis",
      "changedVariable",
      "comparisonGroupId",
      "registeredAt",
      "copyHash",
      "acknowledgedCorrectionIds",
    ].map((key) => [key, clone(experiment[key])]),
  );
}

export function createCtaExperiment({
  lab,
  episode,
  id,
  formatId = "benefit-profile-link-download",
  hypothesis,
  changedVariable = "baseline",
  comparisonGroupId = "hsk-profile-link-download-v1",
  keyword = lab.offer.keyword,
  registeredAt = new Date().toISOString(),
  acknowledgedCorrectionIds,
  supersedes = null,
}) {
  identifier(id, "id");
  if (lab.experiments.some((item) => item.id === id))
    throw new Error("CTA experiment ID already exists; use a new version ID.");
  identifier(formatId, "formatId");
  required(hypothesis, "hypothesis");
  identifier(comparisonGroupId, "comparisonGroupId");
  if (!["baseline", "wording", "visual", "placement"].includes(changedVariable))
    throw new Error(
      "Test only one CTA change: wording, visual, or placement; otherwise use baseline.",
    );
  const validation = validateCtaEpisode(episode, lab, {
    requireRegistration: false,
  });
  if (!validation.valid) throw new Error(validation.errors.join("\n"));
  const active = getActiveCtaCorrections(lab, {
    episodeId: episode.id,
    formatId,
  });
  if (
    !Array.isArray(acknowledgedCorrectionIds) ||
    active.some((rule) => !acknowledgedCorrectionIds.includes(rule.id))
  )
    throw new Error(
      "Read and explicitly acknowledge every active correction ID before registering the CTA.",
    );
  if (
    acknowledgedCorrectionIds.some(
      (id) => !active.some((rule) => rule.id === id),
    )
  )
    throw new Error(
      "Acknowledgement contains an inactive or out-of-scope correction.",
    );
  const prior = lab.experiments.find((item) => item.id === supersedes);
  if (supersedes && (!prior || prior.episodeId !== episode.id))
    throw new Error(
      "A revised CTA must supersede an existing registration for the same episode.",
    );
  const dm=instagramDmOffer(lab,episode);
  const contentType = episode.contentIdentity?.type ?? (episode.kind === "advertisement" ? "advertisement" : "lesson");
  const unified = episode.ctaMode === "unified-comment-hsk"
    ? unifiedCommentCtaRule(lab, { contentType, date: episode.date })
    : null;
  const resolvedKeyword = keyword === undefined || (unified && keyword === lab.offer.keyword && unified.keyword)
    ? (unified ? unified.keyword : keyword)
    : keyword;
  if(unified && (formatId!==unified.formatId||resolvedKeyword!==unified.keyword))
    throw Error(`Register unified comment CTA using formatId ${unified.formatId} and keyword ${unified.keyword}.`);
  if(dm && (formatId!==INSTAGRAM_DM_FORMAT||resolvedKeyword!==dm.keyword))
    throw Error("Register Instagram HSK CTA using its exact distinct format and keyword.");
  if(!dm && formatId===INSTAGRAM_DM_FORMAT)
    throw Error("Instagram HSK CTA registration requires verified matching platform/locale/lesson.");
  const copySnapshot = ctaCopySnapshot(episode);
  return {
    id,
    episodeId: required(episode.id, "episode.id"),
    date: episode.date,
    formatId,
    ruleVersion: currentCtaRuleVersion(lab),
    offerId: unified?.offerId??dm?.offerId??lab.offer.id,
    keyword: resolvedKeyword,
    hypothesis: clean(hypothesis),
    changedVariable,
    comparisonGroupId,
    registeredAt: timestamp(registeredAt, "registeredAt"),
    acknowledgedCorrectionIds: [...acknowledgedCorrectionIds],
    supersedes,
    copyHash: digest(copySnapshot),
    copySnapshot,
    placementHash: digest(copySnapshot.placement),
    contextSnapshot: ctaContextSnapshot(episode),
    primaryMetric: unified||dm?LEGACY_CTA_PRIMARY_METRIC:CTA_PRIMARY_METRIC,
    evidenceStatus: "unmeasured",
  };
}

export function createCtaReadback({
  lab,
  experimentId,
  platform,
  window,
  publishedAt,
  capturedAt,
  views,
  hskCommenters,
  profileLinkClickers,
  videoDurationSeconds,
  metricDefinition,
  postReference,
  deliveredDms,
  linkClicks,
  downloads,
  supersedes = null,
  notes = "",
}) {
  const experiment = lab.experiments.find((item) => item.id === experimentId);
  if (!experiment)
    throw new Error(
      "Unknown CTA experiment. Attribute metrics to the exact version that was published.",
    );
  if (!lab.policy.readbackWindows.includes(window))
    throw new Error("Readback window must be 24h or 7d.");
  platform = required(platform, "platform").toLowerCase();
  postReference = required(postReference, "postReference");
  metricDefinition = required(metricDefinition, "metricDefinition");
  publishedAt = timestamp(publishedAt, "publishedAt");
  capturedAt = timestamp(capturedAt, "capturedAt");
  if (Date.parse(experiment.registeredAt) > Date.parse(publishedAt))
    throw new Error(
      "CTA registration happened after publication; it is not a preregistered experiment.",
    );
  if (Date.parse(capturedAt) < Date.parse(publishedAt))
    throw new Error("Analytics cannot be captured before publication.");
  views = count(views, "views");
  hskCommenters = count(hskCommenters, "hskCommenters", { optional: true });
  profileLinkClickers = count(profileLinkClickers, "profileLinkClickers", { optional: true });
  if (hskCommenters !== null && hskCommenters > views)
    throw new Error(
      "HSK commenters exceed views; check the metric definition/window.",
    );
  if (profileLinkClickers !== null && profileLinkClickers > views)
    throw new Error("Profile link clickers exceed views; check the metric definition/window.");
  if (!Number.isFinite(videoDurationSeconds) || videoDurationSeconds <= 0)
    throw new Error("Supply the actual positive published video duration.");
  const downstream = Object.fromEntries(
    Object.entries({ deliveredDms, linkClicks, downloads }).map(
      ([name, value]) => [name, count(value, name, { optional: true })],
    ),
  );
  // The immutable registration defines the metric, not a Russian-only
  // offer ID or today's lab settings. Keep older known offer IDs readable.
  const legacyMetric = ({
    "hsk-ai-download-link-v1": LEGACY_CTA_PRIMARY_METRIC,
    "hsk-ai-profile-link-download-v1": CTA_PRIMARY_METRIC,
    "hsk-ai-tg-profile-link-download-v1": CTA_PRIMARY_METRIC,
    "hsk-ai-ru-instagram-hsk-dm-v1": LEGACY_CTA_PRIMARY_METRIC,
    "hsk-ai-tg-instagram-hsk-dm-v1": LEGACY_CTA_PRIMARY_METRIC,
    "hsk-ai-ru-shared-private-message-v1": LEGACY_CTA_PRIMARY_METRIC,
    "hsk-ai-tg-shared-private-message-v1": LEGACY_CTA_PRIMARY_METRIC,
  })[experiment.offerId];
  if([ "hsk-ai-ru-instagram-hsk-dm-v1","hsk-ai-tg-instagram-hsk-dm-v1" ].includes(experiment.offerId)&&platform!=="instagram")
    throw Error("Instagram HSK offer readback cannot be attributed to another platform.");
  if(["hsk-ai-ru-shared-private-message-v1","hsk-ai-tg-shared-private-message-v1"].includes(experiment.offerId)&&!["instagram","facebook"].includes(platform))
    throw Error("Shared private-message offer readback requires Instagram or Facebook.");
  const primaryMetric = experiment.primaryMetric ?? legacyMetric;
  if (![CTA_PRIMARY_METRIC, LEGACY_CTA_PRIMARY_METRIC].includes(primaryMetric))
    throw new Error("CTA registration has no supported primary metric; reconcile the exact version.");
  if (legacyMetric && primaryMetric !== legacyMetric)
    throw new Error("CTA registration metric conflicts with its known historical offer.");
  const primaryCount = primaryMetric === CTA_PRIMARY_METRIC
    ? profileLinkClickers
    : hskCommenters;
  const prior = lab.readbacks.find((item) => item.id === supersedes);
  const samePostWindow = (entry) =>
    entry.platform === platform &&
    entry.postReference === postReference &&
    entry.window === window;
  const activeReadbacks = latestCtaReadbacks(lab);
  if (
    supersedes &&
    (!prior ||
      !samePostWindow(prior) ||
      prior.experimentId !== experimentId ||
      !activeReadbacks.some((item) => item.id === prior.id))
  )
    throw new Error(
      "Replacement readback must reference the active snapshot for the same post, window, and CTA version.",
    );
  if (activeReadbacks.some(samePostWindow) && !supersedes)
    throw new Error(
      "A snapshot for this post/window exists. Append a correction with supersedes; do not overwrite history.",
    );
  if (
    lab.readbacks.some(
      (entry) =>
        entry.platform === platform &&
        entry.postReference === postReference &&
        entry.experimentId !== experimentId,
    )
  )
    throw new Error(
      "This published post is already attributed to a different CTA version.",
    );
  return {
    id: nextId("cta-readback", lab.readbacks),
    experimentId,
    copyHash: experiment.copyHash,
    experimentSnapshot: clone(experiment),
    platform,
    window,
    postReference,
    publishedAt,
    capturedAt,
    metricDefinition,
    videoDurationSeconds,
    durationBand:
      videoDurationSeconds < 25
        ? "under-25s"
        : videoDurationSeconds < 30
          ? "25-29s"
          : videoDurationSeconds <= 35
            ? "30-35s"
            : "over-35s",
    views,
    hskCommenters,
    profileLinkClickers,
    primaryMetric,
    primaryMetricValue:
      views > 0 && primaryCount !== null
        ? rounded((primaryCount / views) * 1000)
        : null,
    ...downstream,
    downstreamPer1000Views: Object.fromEntries(
      Object.entries(downstream).map(([key, value]) => [
        key,
        views > 0 && value !== null ? rounded((value / views) * 1000) : null,
      ]),
    ),
    supersedes,
    notes: clean(notes),
    source: "owner-entered-platform-analytics",
  };
}

export function latestCtaReadbacks(lab) {
  const replaced = new Set(
    lab.readbacks.map((item) => item.supersedes).filter(Boolean),
  );
  return lab.readbacks.filter((item) => !replaced.has(item.id));
}

export function summarizeCtaLab(lab) {
  const readbacks = latestCtaReadbacks(lab);
  const cohorts = new Map();
  for (const record of readbacks) {
    const experiment = record.experimentSnapshot;
    // Explicit metric definitions and control settings are part of attribution.
    const key = stable({
      platform: record.platform,
      window: record.window,
      metricDefinition: record.metricDefinition,
      offerId: experiment.offerId,
      keyword: experiment.keyword,
      level: experiment.contextSnapshot.level,
      topic: experiment.contextSnapshot.topic,
      durationBand: record.durationBand,
      comparisonGroupId: experiment.comparisonGroupId,
      hookFormatId: experiment.contextSnapshot.hookFormatId,
      voiceProfileId: experiment.contextSnapshot.voiceProfileId,
      voiceProvider: experiment.contextSnapshot.voiceProvider,
    });
    if (!cohorts.has(key)) cohorts.set(key, []);
    cohorts.get(key).push(record);
  }
  const comparisons = [];
  for (const [cohort, records] of cohorts) {
    const eligible = records.filter(
      (item) =>
        item.views >= lab.policy.minimumViewsPerPost &&
        item.primaryMetricValue !== null,
    );
    const baseline = eligible.filter(
      (item) =>
        item.experimentSnapshot.changedVariable === "baseline" &&
        item.experimentSnapshot.formatId === lab.baselineFormatId,
    );
    const candidates = new Set(
      records
        .filter(
          (item) => item.experimentSnapshot.changedVariable !== "baseline",
        )
        .map(
          (item) =>
            `${item.experimentSnapshot.formatId}|${item.experimentSnapshot.changedVariable}`,
        ),
    );
    for (const candidateKey of candidates) {
      const [formatId, changedVariable] = candidateKey.split("|");
      const candidate = eligible.filter(
        (item) =>
          item.experimentSnapshot.formatId === formatId &&
          item.experimentSnapshot.changedVariable === changedVariable,
      );
      const baselineMedian = median(
        baseline.map((item) => item.primaryMetricValue),
      );
      const candidateMedian = median(
        candidate.map((item) => item.primaryMetricValue),
      );
      const relativeLiftPercent =
        baselineMedian > 0 && candidateMedian !== null
          ? rounded(((candidateMedian - baselineMedian) / baselineMedian) * 100)
          : null;
      const sufficient =
        baseline.length >= lab.policy.minimumPostsPerVariant &&
        candidate.length >= lab.policy.minimumPostsPerVariant;
      const baselineCopies = new Set(baseline.map((item) => item.copyHash));
      const unchangedTreatment =
        candidate.length > 0 &&
        candidate.every((item) => baselineCopies.has(item.copyHash));
      const downstream = Object.fromEntries(
        lab.policy.optionalDownstreamCounts.map((field) => {
          const complete =
            baseline.length > 0 &&
            candidate.length > 0 &&
            [...baseline, ...candidate].every(
              (entry) => entry.downstreamPer1000Views[field] !== null,
            );
          const base = complete
            ? median(
                baseline.map((entry) => entry.downstreamPer1000Views[field]),
              )
            : null;
          const test = complete
            ? median(
                candidate.map((entry) => entry.downstreamPer1000Views[field]),
              )
            : null;
          return [
            field,
            {
              status: complete ? "supplied" : "unknown",
              baselineMedian: base,
              candidateMedian: test,
              relativeLiftPercent:
                base > 0 ? rounded(((test - base) / base) * 100) : null,
            },
          ];
        }),
      );
      const downstreamDecline = Object.values(downstream).some(
        (metric) =>
          metric.relativeLiftPercent !== null &&
          metric.relativeLiftPercent <
            -lab.policy.maximumSuppliedDownstreamDropPercent,
      );
      const candidateReady =
        sufficient &&
        !unchangedTreatment &&
        relativeLiftPercent !== null &&
        relativeLiftPercent >= lab.policy.minimumRelativeLiftPercent &&
        !downstreamDecline;
      comparisons.push({
        cohort: JSON.parse(cohort),
        candidateFormatId: formatId,
        changedVariable,
        baselinePosts: baseline.length,
        candidatePosts: candidate.length,
        baselineMedian,
        candidateMedian,
        relativeLiftPercent,
        downstream,
        decision: candidateReady ? "eligible-for-owner-review" : "keep-testing",
        reason: !sufficient
          ? "Not enough comparable posts/views."
          : unchangedTreatment
            ? "Candidate and baseline contain the same CTA copies; a different label is not a tested change."
            : relativeLiftPercent === null
              ? "Missing primary counts or zero baseline; relative lift is undefined."
              : downstreamDecline
                ? "Supplied downstream counts fell beyond the operating guardrail."
                : candidateReady
                  ? "Initial operating thresholds met; attribution and owner review are still required."
                  : "Initial lift threshold not met.",
        evidenceReadbackIds: [...baseline, ...candidate].map((item) => item.id),
        caveat:
          "Topics and audiences may differ. Declared one-variable changes are not proof of causality; supplied downstream counts remain separate and missing is not zero.",
      });
    }
  }
  return {
    status: readbacks.some((item) => item.primaryMetricValue !== null)
      ? "measured"
      : "unmeasured",
    mandatoryRuleVersion: currentCtaRuleVersion(lab),
    activeCorrections: getActiveCtaCorrections(lab),
    scopedCorrections: lab.corrections
      .filter(
        (item) =>
          item.scope.type !== "series" &&
          !lab.corrections.some((newer) => newer.supersedes.includes(item.id)),
      )
      .map((item) => ({ ...clone(item), status: "active" })),
    canonicalCta: lab.offer.canonicalRussian,
    registeredExperiments: lab.experiments.length,
    recordedSnapshots: lab.readbacks.length,
    activeSnapshots: readbacks.length,
    policy: clone(lab.policy),
    comparisons,
    promotions: clone(lab.promotions),
    recentReadbacks: readbacks.slice(-12),
    platformAnalyticsConnected: false,
    automaticDmsConfigured: false,
    nextAction: readbacks.length
      ? "Gather comparable owner-entered counts, inspect downstream evidence, and keep unproven variants as experiments."
      : "After publication, record exact-version 24h/7d views, unique profile-link clickers, and downloads when available.",
  };
}

export function createCtaPromotion({
  lab,
  candidateFormatId,
  changedVariable,
  evidenceReadbackIds,
  ownerWording,
  approvedAt = new Date().toISOString(),
  ownerConfirmed = false,
}) {
  if (ownerConfirmed !== true)
    throw new Error("Promotion requires the owner's explicit decision.");
  required(ownerWording, "ownerWording");
  const comparison = summarizeCtaLab(lab).comparisons.find(
    (item) =>
      item.candidateFormatId === candidateFormatId &&
      item.changedVariable === changedVariable &&
      item.decision === "eligible-for-owner-review" &&
      stable([...item.evidenceReadbackIds].sort()) ===
        stable([...(evidenceReadbackIds ?? [])].sort()),
  );
  if (!comparison)
    throw new Error(
      "No comparable evidence currently supports this promotion. Keep testing; owner policy corrections can still apply immediately.",
    );
  approvedAt = timestamp(approvedAt, "approvedAt");
  if (
    lab.readbacks.some(
      (item) =>
        evidenceReadbackIds.includes(item.id) &&
        Date.parse(item.capturedAt) > Date.parse(approvedAt),
    )
  )
    throw new Error("Owner promotion cannot predate its evidence.");
  return {
    id: nextId("cta-promotion", lab.promotions),
    approvedAt,
    approvedBy: "owner",
    ownerWording,
    candidateFormatId,
    changedVariable,
    evidenceReadbackIds: [...evidenceReadbackIds],
    comparisonSnapshot: clone(comparison),
    meaning:
      "Owner-selected playbook candidate; not statistical or causal proof.",
  };
}
