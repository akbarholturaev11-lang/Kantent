import {applyPublicationMappings} from './content-attribution.mjs';
import {validateExpertFoundation, validateExpertVoiceChoice} from "./expert-format.mjs";
import {validateExpertPresentation} from "./expert-presentation.mjs";
import {requireExpertVoiceReview} from "./expert-voice.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validatePlatformCtaConfig } from "./platform-cta.mjs";
import { readLanguages, lessonSourceHash, ctaSourceHash } from "./language-context.mjs";
import { validateSeriesCalendar, readSerialArcErrors } from "./series-plan.mjs";
import { auditPlanningBuffer, inspectDraftReadiness, dateInTimezone } from "./self-improvement-check.mjs";
import { readScenarioPolicy, validateScenarioWeeks } from "./studio/scenario.mjs";
import { readTimelines } from "./studio/timelines.mjs";
import { readPromoRules, reviewPromoPlan, reviewPromoVariants } from "./promo-plan.mjs";
import {contentTypeOf,validateScheduledContent} from "./content-schedule.mjs";
import { EXPERIMENTS_FILE, validateExperiments } from "./experiments.mjs";
import {readDiscoveryRules,validateDiscoveryCalendar,discoveryDraftErrors} from "./viral-discovery.mjs";

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const activeDocs = [
  "../HSK_AI_Content_System.md",
  "AGENTS.md",
  "AI_RULES.md",
  "PROJECT_MEMORY.md",
  "README.md",
  "content/WORKFLOW.md",
  "content/CONTENT_PLAN.md",
  "content/SKILLS.md",
  "content/CTA_LAB.md",
  "content/HOOK_LAB.md",
  "content/EDITING_SPEC.md",
  "content/EPISODE_SCHEMA.md",
  "content/PROMO_WORKFLOW.md",
  "content/REFERENCE_AUDIT.md",
  "content/reference-sources.md",
];

function asPath(root, relativePath) {
  return path.resolve(root, relativePath);
}

function readJson(root, relativePath, errors) {
  const file = asPath(root, relativePath);
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    errors.push(`${relativePath}: cannot read/parse JSON (${e.message})`);
    return null;
  }
}

export function findDuplicatedValues(text, settings) {
  const errors = [];
  const voice = settings.voice ?? {};
  const cta = settings.cta?.offer ?? {};
  const restricted = [
    ["voice.voiceName", voice.voiceName],
    ["voice.serviceName", voice.serviceName],
    ["voice.provider", voice.provider],
    ["voice.site", voice.site],
    ["voice.locale", voice.locale],
    ["cta.offer.canonicalRussian", cta.canonicalRussian],
  ];

  for (const [label, value] of restricted) {
    if (typeof value === "string" && value.trim().length >= 3 && text.includes(value)) {
      errors.push(`copied mutable value ${label}; refer to the owning JSON instead`);
    }
  }

  // Do not let active explanations become a copied calendar.
  if (/\b\d+\s+(?:production\s+)?(?:dates|episodes|дат(?:ы)?|выпуск(?:а|ов)?|ta\s+video)\b/iu.test(text)) {
    errors.push("hard-coded episode count; read content/calendar.json instead");
  }
  return errors;
}


export function validateSkillRegistry(root = projectRoot) {
  const errors = [];
  const catalog = readJson(root, "content/skill-catalog.json", errors);
  if (!catalog?.skills || !catalog?.recipes) return [...errors, "skill-catalog.json: missing skills or recipes"];
  const directory = asPath(root, ".agents/skills");
  let installed = [];
  try {
    installed = fs.readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch (e) {
    return [...errors, "Skill directory unreadable: " + e.message];
  }
  const routes = new Set(["remotion-default", "hyperframes-only", "conditional"]);
  const branchNames = new Set(["lesson", "premium", "special"]);
  const categoryNames = new Set(["engine","layout","effects","captions","audio","brand","promo","teaching","data","editing","export","migration","social"]);
  const skills = catalog.skills;
  const entries = Object.entries(skills);
  for (const name of installed) {
    if (!skills[name]) errors.push("Unregistered installed skill: " + name);
    const filename = path.join(directory, name, "SKILL.md");
    try {
      const body = fs.readFileSync(filename, "utf8");
      const frontmatter = body.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const skillName = frontmatter?.[1].match(/^name:\s*(.+)\s*$/m)?.[1]?.trim().replace(/^["']|["']$/g, "");
      if (skillName !== name) errors.push("Skill has missing/mismatched frontmatter name: " + name);
    } catch (e) { errors.push("SKILL.md not readable for " + name + ": " + e.message); }
  }
  for (const [name, skill] of entries) {
    if (!installed.includes(name)) errors.push("Skill missing installed folder: " + name);
    if (!routes.has(skill.route)) errors.push("Unknown skill route: " + name);
    if (!categoryNames.has(skill.category)) errors.push("Unknown skill category: " + name);
    if (!branchNames.has(skill.branch)) errors.push("Unknown skill branch: " + name);
    if (typeof skill.purpose !== "string" || skill.purpose.length < 12) errors.push("Missing skill purpose: " + name);
  }
  if (skills["remotion-best-practices"]?.route !== "remotion-default" ||
      entries.filter(([,skill]) => skill.route === "remotion-default").length !== 1) {
    errors.push("Remotion must be the only default engine for dated lessons");
  }
  if (skills["hyperframes"]?.route !== "hyperframes-only") errors.push("HyperFrames must remain opt-in");
  const requiredSteps = ["effects","layout","captions","audio","branding","promotion","export"];
  for (const step of requiredSteps) {
    const variants = catalog.recipes[step];
    if (!variants) { errors.push("Missing functional recipe: " + step); continue; }
    for (const branch of branchNames) {
      const recipe = variants[branch];
      if (!recipe || !Object.prototype.hasOwnProperty.call(recipe,"owner")) {
        errors.push("Missing recipe branch: " + step + "/" + branch);
        continue;
      }
      const owner = recipe.owner;
      if (owner !== null && !skills[owner]) errors.push("Unknown recipe owner: " + step + "/" + branch + "/" + owner);
      if (owner !== null && branch === "lesson" && skills[owner]?.route === "hyperframes-only") {
        errors.push("Cannot route a HyperFrames owner to a lesson: " + step);
      }
      if (!Array.isArray(recipe.helpers) && recipe.helpers !== undefined) errors.push("Invalid helpers: " + step + "/" + branch);
      for (const helper of recipe.helpers ?? []) {
        if (!skills[helper]) errors.push("Unknown recipe helper: " + step + "/" + helper);
        if (branch === "lesson" && skills[helper]?.route === "hyperframes-only") errors.push("HyperFrames helper in lesson: " + step + "/" + helper);
      }
      if (typeof recipe.notes !== "string" || recipe.notes.length < 15) errors.push("Missing recipe notes: " + step + "/" + branch);
    }
  }
  // Dedicated social editorial phases are individually owned; they cannot
  // masquerade as Remotion subtitles or alter publication authorization.
  for (const [step, branch] of Object.entries({
    social_hook: "lesson", social_caption: "special", social_research: "special",
  })) {
    const owner = catalog.recipes[step]?.[branch]?.owner;
    if (!owner || skills[owner]?.category !== "social" || skills[owner]?.route !== "conditional") {
      errors.push("Missing/invalid social editorial owner: " + step + "/" + branch);
    }
  }
  return errors;
}

/**
 * Explicit strict content-readiness diagnostic for preproduction/release review.
 * Historical drafts are not rewritten. The ordinary structural CI check stays
 * nonblocking for pre-existing source backlog; CI prints a separate warning.
 */
export function validateFutureContentReadiness(root = projectRoot, { today } = {}) {
  const calendar = JSON.parse(fs.readFileSync(path.join(root, "content/calendar.json"), "utf8"));
  const date = today ?? dateInTimezone(new Date(), calendar.timezone);
  const report = auditPlanningBuffer(calendar, { today: date,
    episodeIsReady: item => inspectDraftReadiness(root, item) });
  const errors = report.missing.map(item =>
    'content/calendar.json/' + item.id + ' (' + item.date + '): ' + item.reason);
  return { report, errors };
}

export function validateConsistency(root = projectRoot) {
  const errors = validateSkillRegistry(root);
  const receipts=asPath(root,'content/feedback/publications.json');
  if(fs.existsSync(receipts)) {
    try {
      const registry=JSON.parse(fs.readFileSync(receipts,'utf8'));
      if(registry.schemaVersion!==1||!Array.isArray(registry.records))throw Error('Invalid publication registry');
      applyPublicationMappings([],registry.records);
    } catch(error){errors.push('content/feedback/publications.json: '+error.message);}
  }
  try {
    const scenario = readScenarioPolicy(root);
    if (scenario) validateScenarioWeeks(readJson(root, scenario.weeks, errors), scenario);
    readTimelines(root);
  } catch(error) { errors.push("content/studio scenario learning: " + error.message); }
  const calendar = readJson(root, "content/calendar.json", errors);
  if (calendar?.expertQueue) {
    const formats = readJson(root, "content/creative-formats.json", errors);
    const source = readJson(root, "content/expert-videos-20261202.json", errors);
    errors.push(...validateExpertFoundation(calendar, formats?.expertPolicy, source));
    try { validateExpertPresentation(readJson(root,"content/visual-system.json",errors)?.expertPresentation); } catch(error) { errors.push(error.message); }
    const expertLanguages = readLanguages(root);
    for (const [language, spec] of Object.entries(expertLanguages.languages))
      {
        const file = path.posix.join(spec.contentRoot, "expert-voice-profile.json");
        const choice=readJson(root,file,errors);
        errors.push(...validateExpertVoiceChoice(choice,language));
        if(["pending-owner-approval","approved"].includes(choice?.status)){
          const primary=readJson(root,path.posix.join(spec.contentRoot, "voice-profile.json"),errors);
          try {requireExpertVoiceReview(choice,primary,language,choice.sampleEpisodeId,{...formats.expertPolicy,voiceReviewEnabled:true});} catch(error){errors.push(error.message);}
        }
      }
  }
  let discovery=null;
  try{discovery=readDiscoveryRules(root);if(discovery)validateDiscoveryCalendar(calendar,discovery.registry);}catch(error){errors.push("Discovery: "+error.message);}
  // Owner rule 2026-11-17: one valid experiments registry, one active test (content/EXPERIMENTS.md).
  if (fs.existsSync(asPath(root, EXPERIMENTS_FILE))) {
    const registry = readJson(root, EXPERIMENTS_FILE, errors);
    const formats = readJson(root, "content/creative-formats.json", errors);
    const variety = fs.existsSync(asPath(root, "content/visual-variety.json")) ? readJson(root, "content/visual-variety.json", errors) : null;
    const experimentGoals = {
      ...(formats?.contentGoals?.byContentType ?? {}),
      ...(formats?.expertPolicy?.goal ? { expert: formats.expertPolicy } : {}),
    };
    if (registry) for (const error of validateExperiments(registry, { goals: experimentGoals, variety }))
      errors.push(`${EXPERIMENTS_FILE}: ${error}`);
  }
  const voice = readJson(root, "content/voice-profile.json", errors);
  const cta = readJson(root, "content/cta-lab.json", errors);
  const hook = readJson(root, "content/hook-lab.json", errors);
  const visual = readJson(root, "content/visual-system.json", errors);
  try {
    const promoRules=readPromoRules(root);
    for (const file of fs.readdirSync(path.join(root,"content/promos")).filter(file=>file.endsWith(".json"))) {
      const report=reviewPromoVariants(file.slice(0,-5),{root});
      for (const [language,variant] of Object.entries(report.variants))
        if(variant.stage==='blocked')errors.push(`Advertising ${file}/${language}: ${variant.error}`);
    }
    for (const [language,entry] of Object.entries(promoRules.languages)) {
      if(language===promoRules.sourceLanguage)continue;
      const folder=path.join(root,entry.contentRoot,"promos");
      if(fs.existsSync(folder))for(const file of fs.readdirSync(folder).filter(file=>file.endsWith(".json")))
        reviewPromoPlan(file.slice(0,-5),{root,language});
    }
  } catch(error) {errors.push(`Advertising policy/plans: ${error.message}`);}
  try {
    const languages = readLanguages(root);
    const roots = new Set();
    for (const [language, entry] of Object.entries(languages.languages)) {
      if (!/^[a-z]{2}$/.test(language) || !entry.languageCode ||
          typeof entry.contentRoot !== "string" || !/^content(?:\/locales\/[a-z]{2})?$/.test(entry.contentRoot) || roots.has(entry.contentRoot)) {
        errors.push(`content/languages.json: invalid/duplicate content root or locale for ${language}`);
        continue;
      }
      roots.add(entry.contentRoot);
      const profile = readJson(root, `${entry.contentRoot}/voice-profile.json`, errors);
      const localeCta = readJson(root, `${entry.contentRoot}/cta-lab.json`, errors);
      const localeHook = readJson(root, `${entry.contentRoot}/hook-lab.json`, errors);
      if (profile?.locale !== entry.languageCode) errors.push(`${language}: voice locale does not match language config`);
      if (language !== "ru") {
        if (localeCta?.languageCode !== entry.languageCode || localeHook?.languageCode !== entry.languageCode)
          errors.push(`${language}: CTA/Hook lab language mismatch`);
        if (localeCta && cta && localeCta.localization?.sourceHash !== ctaSourceHash(cta))
          errors.push(`${language}: translated CTA needs review against the current shared direction/rules`);
        if (localeCta) errors.push(...validatePlatformCtaConfig(localeCta).map(issue => `${language}: ${issue}`));
        const episodesDir = path.join(root, entry.contentRoot, "episodes");
        for (const filename of fs.readdirSync(episodesDir).filter(name => name.endsWith(".json"))) {
          const episode = readJson(root, `${entry.contentRoot}/episodes/${filename}`, errors);
          const original = readJson(root, `content/episodes/${filename}`, errors);
          if (episode && original && (episode.languageCode !== entry.languageCode || episode.id !== original.id || episode.date !== original.date ||
              episode.localization?.sourceHash !== lessonSourceHash(original) || episode.localization?.sourceEpisodeId !== original.id || episode.localization?.language !== language))
            errors.push(`${language}/${filename}: invalid/stale localized lesson binding`);
        }
      }
    }
  } catch (error) { errors.push(`Language configuration: ${error.message}`); }

  if (calendar) {
    errors.push(...validateSeriesCalendar(calendar).map(error => `content/calendar.json: ${error}`));
    errors.push(...validateScheduledContent(calendar).map(error => `content/calendar.json: ${error}`));
    if (!calendar.timezone || !Array.isArray(calendar.items) || calendar.items.length === 0) {
      errors.push("content/calendar.json: missing timezone or episodes");
    } else {
      const ids = new Set();
      const dates = new Set();
      for (const item of calendar.items) {
        if (!item.id || ids.has(item.id)) errors.push(`content/calendar.json: missing/duplicate episode id ${item.id}`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date ?? "") || dates.has(item.date)) {
          errors.push(`content/calendar.json: invalid/duplicate date ${item.date}`);
        }
        if (Object.hasOwn(item, "cta")) errors.push(`content/calendar.json: CTA must only be defined in cta-lab.json, not calendar item ${item.id}`);
        ids.add(item.id);
        dates.add(item.date);
        if(contentTypeOf(item)==='advertisement') {
          if(item.promoFile!==`promos/${item.id}.json`)errors.push(`content/calendar.json: invalid promo reference for ${item.id}`);
          else try {
            const report=reviewPromoVariants(item.id,{root});
            for(const [language,variant] of Object.entries(report.variants))
              if(variant.stage==='blocked')errors.push(`content/calendar.json: ${item.id}/${language}: ${variant.error}`);
          } catch(error){errors.push(`content/calendar.json: ${item.id}: ${error.message}`);}
          continue;
        }
        const filename = item.episodeFile;
        if (!filename || path.isAbsolute(filename) || filename.includes("..") || !filename.startsWith("episodes/")) {
          errors.push(`content/calendar.json: invalid episode path for ${item.id}`);
        } else {
          const planned = readJson(root, path.posix.join("content", filename), errors);
          if(planned&&discovery)errors.push(...discoveryDraftErrors(discovery,item,planned));
          if(planned&&item.series)try{errors.push(...readSerialArcErrors(root,item,planned,'content',planned));}catch(error){errors.push(item.id+': '+error.message);}
          if (planned && cta?.sourcePolicy?.ctaFreeFromDate &&
              item.date >= cta.sourcePolicy.ctaFreeFromDate &&
              (Object.hasOwn(planned, "cta") ||
               Object.hasOwn(planned, "ctaExperiment") ||
               planned.scenes?.some((scene) => scene.kind === "cta"))) {
            errors.push(`content/${filename}: future canonical lesson must be CTA-free; use cta-lab.json`);
          }
        }
      }
    }
  }

  const voiceProviderConfig = voice?.provider === "gemini-api"
    ? Boolean(voice?.ttsModel && voice?.transcriptionModel && voice?.outputFormat)
    : voice?.provider === "openrouter-fish-audio"
      ? Boolean(voice?.ttsModel && voice?.transcriptionModel && voice?.outputFormat && voice?.transport === "openrouter")
      : Boolean(voice?.site);
  if (!voice?.voiceName || !voice?.provider || !voice?.locale || !voice?.status || !voiceProviderConfig) {
    errors.push("content/voice-profile.json: missing canonical voice configuration");
  }
  if (!cta?.offer?.canonicalRussian || !cta?.offer?.id) {
    errors.push("content/cta-lab.json: missing canonical offer text/id");
  }
  if (cta) errors.push(...validatePlatformCtaConfig(cta).map((issue) => `content/cta-lab.json: ${issue}`));
  if (!hook?.policy) errors.push("content/hook-lab.json: missing hook policy");
  if (hook?.policy?.planningHorizonWeeks !== undefined || hook?.policy?.planningBufferSource !== "content/calendar.json#planningBuffer") errors.push("content/hook-lab.json: planning horizon must reference the canonical calendar buffer");
  if (!visual?.colors || !visual?.motion) errors.push("content/visual-system.json: missing visual tokens");

  for (const doc of activeDocs) {
    const file = asPath(root, doc);
    let contents;
    try {
      contents = fs.readFileSync(file, "utf8");
    } catch (e) {
      errors.push(`${doc}: cannot read active document (${e.message})`);
      continue;
    }
    for (const error of findDuplicatedValues(contents, { voice, cta })) {
      errors.push(`${doc}: ${error}`);
    }
  }

  // The owner must be able to run this check before a push.
  try {
    const pkg = readJson(root, "package.json", errors);
    if (pkg?.scripts?.["check:consistency"] !== "node scripts/check-consistency.mjs") {
      errors.push("package.json: missing check:consistency script");
    }
  } catch (e) {
    errors.push("package.json: missing consistency script");
  }
  errors.push(...validateContentGoals(root));
  try {
    errors.push(...validateActiveExperience(fs.readFileSync(asPath(root, "docs/audits/WORK_CONTEXT.md"), "utf8")));
  } catch (error) {
    errors.push("WORK_CONTEXT.md: " + error.message);
  }

  return errors;
}

/**
 * Owner rule 2026-11-09: every weekly content type has exactly one, distinct
 * goal (creative-formats.json#contentGoals) that agents author and judge by.
 */
export function validateActiveExperience(text) {
  const section = text.split(/^## Active experience — read first\s*$/m)[1]?.split(/^## /m)[0];
  if (!section) return ["WORK_CONTEXT.md: missing active experience"];
  const chunks = section.split(/^### /m).slice(1).filter(part=>part.startsWith("EXP-"));
  const seen = new Set(), errors = [];
  if (!chunks.length) errors.push("WORK_CONTEXT.md: no experience entries");
  for (const chunk of chunks) {
    const id = chunk.match(/^(EXP-\d+) — /)?.[1];
    if (!id || seen.has(id)) errors.push("WORK_CONTEXT.md: missing or duplicate experience ID " + (id??""));
    seen.add(id);
    for (const field of ["Symptom","Cause","Remedy","Evidence","Prevention","Status"]) {
      const values = [...chunk.matchAll(new RegExp("^- "+field+":([^\\r\\n]*)$", "gm"))];
      if (!values.length || !values[0][1].trim()) errors.push("WORK_CONTEXT.md: "+id+" missing "+field);
      if (values.length > 1) errors.push("WORK_CONTEXT.md: "+id+" duplicate "+field);
    }
  }
  return errors;
}

export function validateContentGoals(root = projectRoot) {
  const errors = [];
  const formats = readJson(root, "content/creative-formats.json", errors);
  const calendar = readJson(root, "content/calendar.json", errors);
  if (!formats || !calendar) return errors;
  const goals = formats.contentGoals?.byContentType ?? {};
  const types = new Set((calendar.weeklySchedule?.days ?? []).map((day) => day.contentType));
  for (const type of types) {
    const goal = goals[type];
    if (!goal) { errors.push(`content/creative-formats.json#contentGoals: missing goal for weekly content type ${type}`); continue; }
    for (const key of ["goal", "summary", "viewerAction", "authoring", "closing", "primaryMetric"])
      if (typeof goal[key] !== "string" || !goal[key].trim()) errors.push(`contentGoals.${type}: missing ${key}`);
  }
  for (const type of Object.keys(goals))
    if (!types.has(type)) errors.push(`contentGoals.${type} is not a calendar.json#weeklySchedule content type`);
  const names = Object.values(goals).map((goal) => goal.goal);
  if (new Set(names).size !== names.length) errors.push("contentGoals: each content type needs its own distinct goal");
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    let date;
    const strict = args.includes('--future-readiness');
    for (let i=0;i<args.length;i++) {
      if (args[i]==='--date' && args[i+1]) date=args[++i];
      else if (args[i]!=='--future-readiness') throw Error('Unknown option '+args[i]);
    }
    const errors = validateConsistency();
    if (strict) errors.push(...validateFutureContentReadiness(projectRoot,{today:date}).errors);
    if (errors.length) {
      console.error("Consistency check failed:\n" + errors.map((e) => " - " + e).join("\n"));
      process.exitCode = 1;
    } else {
      console.log("Consistency check passed: " + (strict
        ? "canonical files and current bilingual future content are complete."
        : "canonical settings, calendar and all registered skill routes are consistent."));
    }
  } catch (error) { console.error("Consistency check failed: "+error.message); process.exitCode=1; }
}
