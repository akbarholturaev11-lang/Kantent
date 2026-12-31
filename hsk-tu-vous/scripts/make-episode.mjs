import { confirmedPublishedFor, confirmedPublishedInAllLanguages } from "./published-evidence.mjs";
import { requireFreshGitMain } from './git-freshness.mjs';
import { requestedLanguages, prepareLanguagePackages, prepareInstagramKeywordReview } from "./bilingual-production.mjs";
import { languageEnvironment, languageSettings } from "./language-context.mjs";
import { resolveTodayVideo } from "./resolve-production-date.mjs";
import { resolveTodayAllFormats, splitExpertLanguages } from "./today-formats.mjs";
import { isExpertRequest, inspectExpertEditorialEligibility } from "./expert-format.mjs";
import {prepareExpertReview} from "./expert-prepare.mjs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { hasCurrentImportedVoice } from "./voice-import-state.mjs";
import { lessonArtPreflight } from "./review-lesson-art.mjs";
import { meaningVisualPreflight } from "./meaning-visual-preflight.mjs";
import { liveEventPreflight } from "./live-event-render.mjs";
import { scenarioPreflight } from "./studio/scenario.mjs";
import { keepVerifiedCtas } from "./cta-voice-library.mjs";
import {prepareCodexMotionKitTestBrief} from "./codex-motionkit-test.mjs";
import {prepareCodexSoundKitTestBrief} from "./codex-soundkit-test.mjs";
import { requirePlatformPackage,materializeSharedPrivateMessagePackages } from "./platform-exports.mjs";
import {readCtaLab} from "./cta-lab.mjs";
import {enabledVideoPlatforms, reviewVideoPlatforms} from "./video-credentials.mjs";
import {usesSeparateCtaVoice,sharedPrivateMessageProductionEnabled} from "./platform-cta.mjs";
import {
  PROJECT_ROOT,
  CALENDAR_PATH,
  getCalendarItem,
  getCalendarItemByDate,
  getRunEpisodeByDate,
  requireApprovedVoiceProfile,
  readStatus,
  readJson,
  reviewDir,
  writeJson,
} from "./lib.mjs";

const input = process.argv[2];
if (input === "--coverage") {
  if (process.argv.length !== 3) throw Error("Use content:make -- --coverage alone");
  const { productionCoverage } = await import("./studio/production-coverage.mjs");
  await new Promise(resolve => process.stdout.write(JSON.stringify(productionCoverage(), null, 2) + "\n", resolve));
  process.exit(0);
}
if (!input) {
  throw new Error("Foydalanish: npm run content:make -- today|YYYY-MM-DD|episode-ID [--language all|ru|tg|uz] [--slot all|primary|expert]");
}

const rawArgs=process.argv.slice(3);
// An explicit editorial-only preflight never enters normal media production.
if(rawArgs.includes("--expert-editorial-check")){
  if(rawArgs.length!==1||!isExpertRequest(input))throw Error("Usage: content:make -- expert|<original-expert-id> --expert-editorial-check");
  const revision=requireFreshGitMain();
  if(!revision.sourceTreeClean)throw Error("Expert editorial preflight requires a clean source checkout; reconcile edits first");
  const result=await inspectExpertEditorialEligibility(PROJECT_ROOT,input);
  console.log(JSON.stringify({...result,revision},null,2));
  process.exit(result.results.some(row=>row.status==="blocked")?2:0);
}
const slotIdx = rawArgs.indexOf("--slot");
const slotMode = slotIdx >= 0 ? rawArgs[slotIdx + 1] : "all";
if (!["all", "primary", "expert"].includes(slotMode)) throw new Error("Foydalanish: --slot all|primary|expert");
const rawWithoutSlot = slotIdx >= 0 ? rawArgs.filter((_, i) => i !== slotIdx && i !== slotIdx + 1) : rawArgs;
const instagramKeywordReview=rawWithoutSlot.includes("--instagram-dm-review");
if(rawWithoutSlot.filter(a=>a==="--instagram-dm-review").length>1)throw Error("Duplicate --instagram-dm-review");
const args=rawWithoutSlot.filter(a=>a!=="--instagram-dm-review");
let selectedLanguage = process.env.HSK_CONTENT_LANGUAGE ?? "all";
if (args.length) {
  if (args.length === 2 && args[0] === "--language") selectedLanguage = args[1];
  else if (args.length === 1 && args[0].startsWith("--language=")) selectedLanguage = args[0].slice(11);
  else throw new Error("Only --language all|ru|tg|uz and optional --instagram-dm-review are supported after the date/ID.");
}
const languages = requestedLanguages(selectedLanguage);

const sourceRevision = requireFreshGitMain();
console.log('GitHub source verified:', sourceRevision.remoteMainSha);

if (isExpertRequest(input)) {
  if(instagramKeywordReview)throw Error("Instagram keyword review applies only to lessons, never Expert");
  const result=await prepareExpertReview(input,languages,(script,id,language)=>{
    const run=spawnSync(process.execPath,[path.join(PROJECT_ROOT,"scripts",script),id],{cwd:PROJECT_ROOT,stdio:"inherit",env:languageEnvironment(language)});
    if(run.error)throw run.error;if(run.status!==0)throw Error(script+" failed");
  });
  console.log(JSON.stringify(result,null,2));
  process.exit(result.complete?0:2);
}

let resolved;
if (input === "today" && slotMode === "all") {
  const calendar = await readJson(CALENDAR_PATH);
  const plan = resolveTodayAllFormats(calendar, new Date(), {
    confirmedPublishedEpisodeIds: confirmedPublishedInAllLanguages(languages),
  });
  const summary = [];
  let hasFailure = false;
  for (const slot of plan.slots) {
    if (slot.format === "expert") {
      if (!slot.contentId) {
        summary.push({ format: "expert", status: "queue-empty" });
        continue;
      }
      const { active, paused } = splitExpertLanguages(PROJECT_ROOT, languages);
      for (const p of paused) console.log(`[4/4 expert] ${p.language.toUpperCase()}: paused — ${p.reason}`);
      const langResults = {};
      for (const lang of active) {
        const res = spawnSync(process.execPath, [path.join(PROJECT_ROOT, "scripts", "make-episode.mjs"), slot.contentId, "--language", lang], {
          cwd: PROJECT_ROOT,
          stdio: "inherit",
        });
        langResults[lang] = res.status === 0 ? "ok" : `exit-${res.status ?? 1}`;
        if (res.status !== 0) hasFailure = true;
      }
      summary.push({ format: "expert", contentId: slot.contentId, status: active.length ? undefined : "paused", languages: langResults, paused });
      continue;
    }
    if (slot.status !== "ready-to-prepare") {
      console.log(`[${slot.format}] AUTHORING REQUIRED for ${slot.dates.join(", ")}: ${slot.reason ?? ""}`);
      summary.push({ format: slot.format, status: "authoring-required", dates: slot.dates, reason: slot.reason });
      hasFailure = true;
      continue;
    }
    const dates = slot.format === "series-part" ? slot.dates : [slot.date];
    const dateResults = {};
    for (const d of dates) {
      const cmdArgs = [path.join(PROJECT_ROOT, "scripts", "make-episode.mjs"), d, "--language", selectedLanguage];
      if (instagramKeywordReview && slot.format === "lesson") cmdArgs.push("--instagram-dm-review");
      const res = spawnSync(process.execPath, cmdArgs, { cwd: PROJECT_ROOT, stdio: "inherit" });
      dateResults[d] = res.status === 0 ? "ok" : `exit-${res.status ?? 1}`;
      if (res.status !== 0) hasFailure = true;
    }
    summary.push({ format: slot.format, dates, episodeIds: slot.episodeIds, results: dateResults });
  }
  console.log("TODAY 4-FORMAT SUMMARY:", JSON.stringify({ mode: plan.mode, requestedDate: plan.requestedDate, summary }, null, 2));
  process.exit(hasFailure ? 1 : 0);
}
if (input === "today" && slotMode === "expert") {
  const result = await prepareExpertReview("today", languages, (script, id, language) => {
    const run = spawnSync(process.execPath, [path.join(PROJECT_ROOT, "scripts", script), id], { cwd: PROJECT_ROOT, stdio: "inherit", env: languageEnvironment(language) });
    if (run.status !== 0) throw Error(`${script} (${language}) exited ${run.status}`);
  });
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.stage === "ready-for-review" ? 0 : 1);
}
if (input === "today") {
  try {
    resolved = resolveTodayVideo(await readJson(CALENDAR_PATH), new Date(), { confirmedPublishedEpisodeIds: confirmedPublishedInAllLanguages(languages) });
  } catch (error) {
    if (error?.code !== "AUTHORING_REQUIRED") throw error;
    console.log(JSON.stringify({ stage: "authoring-required", ...error.authoring, nextAgentAction: error.message }, null, 2));
    process.exit(2);
  }
  console.log(`Calendar ${resolved.timezone}: ${resolved.requestedDate} -> ${resolved.selectedDate} (${resolved.selection})`);
}
const item = resolved ? await getCalendarItemByDate(resolved.selectedDate) : /^\d{4}-\d{2}-\d{2}$/.test(input)
  ? await getCalendarItemByDate(input)
  : await getCalendarItem(input);
const result = await prepareLanguagePackages(languages, async (language) => {
  const published = confirmedPublishedFor(item.id);
  if (published.length) return { status: { stage: "externally-verified-published", records: published },
    motionKitTest:{mode:"TEST_ONLY",language,status:"skipped-already-published",aiApiConnected:false},
    soundKitTest:{mode:"TEST_ONLY",language,status:"skipped-already-published",aiApiConnected:false,productionEffectsEnabled:false},
    reviewFolder: reviewDir(item.id) };
  // Separate TEST briefs and Codex decisions for each narration language.
  // This advisory step does not enable effects or invoke a separate AI API.
  const motionKitTest = await prepareCodexMotionKitTestBrief(item.id,{language}).catch(error=>({
    mode:"TEST_ONLY",language,status:"source-not-ready",reason:String(error.message||error),
    aiApiConnected:false,productionEffectsEnabled:false
  }));
  console.log("[MOTIONKIT TEST ONLY — Codex chooses, "+language+", no new AI API]");
  console.log(JSON.stringify(motionKitTest,null,2));
  const soundKitTest = await prepareCodexSoundKitTestBrief(item.id,{language}).catch(error=>({
    mode:"TEST_ONLY",language,status:"source-not-ready",reason:String(error.message||error),
    aiApiConnected:false,productionEffectsEnabled:false
  }));
  console.log("[SOUNDKIT TEST ONLY — Codex decides sound/silence, "+language+", no new AI API, no audio mix]");
  console.log(JSON.stringify(soundKitTest,null,2));
  const { episode } = await getRunEpisodeByDate(item.date);
  const voiceProfile = await requireApprovedVoiceProfile(item.id);
  if (episode.voiceProvider !== voiceProfile.provider)
    throw new Error("Episode voice provider does not match " + languageSettings().voiceProfilePath);

  const folder = reviewDir(item.id);
  const hasImportedVoice = await hasCurrentImportedVoice(episode, voiceProfile, { projectRoot: PROJECT_ROOT });
  const runStage = (script, ...stageArgs) => {
    const result = spawnSync(
      process.execPath,
      [path.join(PROJECT_ROOT, "scripts", script), item.id, ...stageArgs],
      { cwd: PROJECT_ROOT, stdio: "inherit", env: languageEnvironment(language) },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(script + " завершился с ошибкой.");
  };

  // Frames come before paid voice (illustrated-glass lessons, WORKFLOW §2.6).
  const art = await lessonArtPreflight(episode);
  if (!art.ready) {
    const error = new Error(`lesson-art-required: ${art.reason ?? art.failures.join("; ")}. ${art.nextAgentAction}`);
    error.stage = "lesson-art-required";
    throw error;
  }
  // Meaning visuals come before paid voice too (professional-motion lessons):
  // a form the library cannot show stops here with the Codex build brief.
  const meaning = await meaningVisualPreflight(episode);
  if (!meaning.ready) {
    const error = new Error(`${meaning.stage}: ${meaning.missing.join("; ")}. ${meaning.nextAgentAction}`);
    error.stage = meaning.stage;
    throw error;
  }
  // Live-event motion (owner 2026-12-07): from its approved date the event
  // track is authored before paid voice; it replaces the two gates above.
  const live = await liveEventPreflight(episode);
  if (!live.ready) {
    const error = new Error(`${live.stage}: ${live.missing.join("; ")}. ${live.nextAgentAction}`);
    error.stage = live.stage;
    throw error;
  }
  // The cartoon is rehearsed on an estimated voice, so a scene that cannot be
  // played stops before a voice take is spent (content/studio/README.md).
  const scenario = scenarioPreflight(episode, language);
  if (!hasImportedVoice && !scenario.ready) {
    const error = new Error(`${scenario.stage}: ${scenario.missing.join("; ")}. ${scenario.nextAgentAction}`);
    error.stage = scenario.stage;
    throw error;
  }
  if (!hasImportedVoice) {
    (await import("./studio/production.mjs")).checkStoryBeforeVoice(episode);
    runStage("generate-voice-gemini.mjs");
  }
  runStage("render-episode.mjs");
  // Owner rule 2026-12-07: a CTA-free serial part is one video for every
  // platform (render-episode already wrote the TikTok and Threads packages);
  // there is no separate CTA voice to prepare, keep or render.
  const ctaLabForMake = await readCtaLab();
  if (episode.endingPolicy !== "no-cta") {
    const tiktokSeparate = usesSeparateCtaVoice(episode, "tiktok", ctaLabForMake);
    if (tiktokSeparate) {
      runStage("prepare-tiktok-review.mjs");
      const tiktokEpisode = await readJson(path.join(folder, "tiktok", "episode.json"));
      const hasTikTokVoice=await hasCurrentImportedVoice(tiktokEpisode,voiceProfile,{projectRoot:PROJECT_ROOT});
      if (!hasTikTokVoice)
        runStage("generate-voice-gemini.mjs", "--platform", "tiktok");
    }
    const threadsSeparate=usesSeparateCtaVoice(episode,"threads",ctaLabForMake)&&reviewVideoPlatforms(language).includes("threads");
    if(threadsSeparate){
      runStage("prepare-tiktok-review.mjs","--platform","threads");
      const threadsEpisode=await readJson(path.join(folder,"threads","episode.json"));
      if(!await hasCurrentImportedVoice(threadsEpisode,voiceProfile,{projectRoot:PROJECT_ROOT}))
        runStage("generate-voice-gemini.mjs","--platform","threads");
    }
    // Owner 2026-11-17: every verified CTA voice and its subtitles are kept, so the
    // next episode reuses them instead of voicing (and re-checking) them again.
    const ctas = await keepVerifiedCtas({ language, episodeId: item.id });
    if (ctas.failed.length) console.warn(`CTA voice could not be kept for ${ctas.failed.map((c) => c.platform ?? "main").join(", ")}; ` +
      "run node scripts/cta-voice-library.mjs --seed (content/WORKFLOW.md#reusable-cta-voice).");
    if (tiktokSeparate) runStage("render-tiktok-review.mjs");
    if(threadsSeparate)runStage("render-tiktok-review.mjs","--platform","threads");
  }
  console.log("Пакет готов для ручной проверки: " + folder);
  let status = await readStatus(item.id);
  const renderedEpisode = await readJson(path.join(folder, "episode.json"));
  const sharedProduction=sharedPrivateMessageProductionEnabled(await readCtaLab(),renderedEpisode);
  const instagramReview=await prepareInstagramKeywordReview({requested:instagramKeywordReview||sharedProduction,episode:renderedEpisode,
    folder,runStage,readJson});
  if(sharedProduction){
    if(instagramReview?.stage!=="ready-for-isolated-review")return {stage:"partial",reviewFolder:folder,status,instagramKeywordReview:instagramReview};
    try{status=await materializeSharedPrivateMessagePackages(renderedEpisode);}
    catch(error){return {stage:"partial",reviewFolder:folder,status,instagramKeywordReview:instagramReview,sharedPrivateMessageError:error.message};}
  }
  for (const platform of reviewVideoPlatforms(language))
    await requirePlatformPackage(renderedEpisode, status, platform, { requireCover: true });
  for (const [platform, exported] of Object.entries(status.platformPackages ?? {})) {
    console.log(`${platform}: ${exported.video}`);
  }
  return { stage: instagramReview?.stage==="blocked"?"partial":"ready-for-review", motionKitTest, soundKitTest,
    reviewFolder: folder, status, sourceRevision,...(instagramReview?{instagramKeywordReview:instagramReview}:{}) };
});
await writeJson(path.join(PROJECT_ROOT, "review", item.id, "languages-status.json"), { date: item.date, episodeId: item.id, ...result });
console.log(JSON.stringify(result, null, 2));
if (!result.complete) process.exitCode = 1;
