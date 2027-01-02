import {assertToneContrastClaims, toneContrastClaimErrors} from "./tone-contrast-claims.mjs";
/**
 * Node side of live-event motion (content/EDITING_SPEC.md#live-event-motion,
 * owner-approved 2026-12-07). Every production render path and the pre-voice
 * preflight use this module:
 *
 * - `liveEventPreflight` runs BEFORE paid voice in content:make and
 *   prepare_today_video. When the episode's event track is missing or does
 *   not match the current lesson narration it writes the Codex brief
 *   review/<id>/live-events-codex-brief.md and returns `live-events-required`.
 * - `liveEventRenderProps` loads, checks and compiles the track on the exact
 *   imported cues and measures the narration loudness for waveform events;
 *   the renderer refuses an active episode without these props.
 * - The scene gate (scripts/live-event-scenes.mjs, owner rule 2026-12-08)
 *   runs right after the track check in both places. Its checks are computed
 *   from the narration and the track (text-frame share, the scenario things
 *   the narration names drawn at their word, no repeated picture, the CTA's
 *   own Hanzi and cast, repetition of recent videos); when one fails,
 *   review/<id>/live-event-scenes-brief.md says what to change or build and
 *   the stage is `live-event-scenes-required`.
 */
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {spawnSync} from "node:child_process";
import {
  LIVE_CAST_IDS, LIVE_HERO_OBJECTS, LIVE_STAGE_TYPES, compileLiveEvents, liveEventActive, liveEventPolicy, validateLiveEventSource,
} from "./live-event-plan.mjs";
import {MEANING_ICON_KINDS} from "./meaning-visual-plan.mjs";
import {
  LIVE_SCENES_BRIEF, LIVE_SCENES_STAGE, liveEventSceneErrors, liveEventScenesBrief, loadSceneLexicon, recentLiveEventTracks, sceneGateApplies,
} from "./live-event-scenes.mjs";
import {getPlatformCtaStatus, sharedPrivateMessageProductionEnabled, usesSeparateCtaVoice} from "./platform-cta.mjs";
import {enabledVideoPlatforms, reviewVideoPlatforms} from "./video-credentials.mjs";
import {PROJECT_ROOT, FPS, reviewDir} from "./lib.mjs";
import visualSystem from "../content/visual-system.json" with {type: "json"};
import languages from "../content/languages.json" with {type: "json"};

export const LIVE_EVENTS_STAGE = "live-events-required";
export const LIVE_EVENTS_BRIEF = "live-events-codex-brief.md";
export const LIVE_POLICY = liveEventPolicy(visualSystem);

/** Short language key of the episode (`ru`, `tg`) from content/languages.json. */
export function languageKey(episode) {
  const hit = Object.entries(languages.languages).find(([, item]) => item.languageCode === episode.languageCode);
  if (!hit) throw Error(`No configured language for ${episode.languageCode}`);
  return hit[0];
}

export const liveEventTrackPath = (episode, root = PROJECT_ROOT) =>
  path.join(root, "content", "live-events", `${episode.id}.${languageKey(episode)}.json`);

/** Whether the episode is produced in live-event motion (owner switch + date). */
export const liveEventsActive = (episode, policy = LIVE_POLICY) => liveEventActive(episode, policy);

/** SHA-256 of the lesson narration (every non-CTA scene): what the track is bound to. */
export function lessonTextHash(episode) {
  const text = episode.scenes.filter((scene) => scene.kind !== "cta").map((scene) => String(scene.narration ?? "").trim()).join("\n\n") + "\n";
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Every spoken CTA text this episode is rendered with: its own CTA scene (the
 * shared Instagram-base/YouTube/Facebook ending, or the ad brand ending) plus
 * the separately voiced endings of its enabled platforms (TikTok, RU Threads
 * lesson, shared Instagram/Facebook private message). Owner rule 2026-12-07:
 * each is told with this video's own live events; only the voice is reused.
 * A CTA-free episode (Expert, serial part) has none.
 */
export async function liveCtaCopies(episode, {root = PROJECT_ROOT, lab = null} = {}) {
  const own = episode.scenes.filter((scene) => scene.kind === "cta").map((scene) => String(scene.narration ?? "").trim()).filter(Boolean);
  if (episode.kind === "expert" || !own.length) return [];
  const language = languageKey(episode);
  const cta = lab ?? JSON.parse(await fs.readFile(path.join(root, "content", ...(language === "ru" ? ["cta-lab.json"] : ["locales", language, "cta-lab.json"])), "utf8"));
  const platforms = reviewVideoPlatforms(language);
  const copies = [...own];
  if (platforms.includes("tiktok") && usesSeparateCtaVoice(episode, "tiktok", cta)) copies.push(getPlatformCtaStatus(cta, "tiktok").copy);
  if (platforms.includes("threads") && usesSeparateCtaVoice(episode, "threads", cta)) copies.push(getPlatformCtaStatus(cta, "threads").copy);
  if (platforms.some((platform) => platform === "instagram" || platform === "facebook") && sharedPrivateMessageProductionEnabled(cta, episode))
    copies.push(getPlatformCtaStatus(cta, "instagram", {reviewOnly: true}).copy);
  return [...new Set(copies.filter(Boolean).map((copy) => String(copy).trim()))];
}

export async function readLiveEventTrack(episode, root = PROJECT_ROOT) {
  try {
    return JSON.parse(await fs.readFile(liveEventTrackPath(episode, root), "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

/** Every reason the track cannot be used for the current narration (empty = ready). */
export function liveEventTrackErrors(episode, plan, policy = LIVE_POLICY, {ctaCopies} = {}) {
  if (!plan) return [`no event track at content/live-events/${episode.id}.${languageKey(episode)}.json`];
  const errors = validateLiveEventSource(episode, plan, policy, {ctaCopies});
  if (plan.language !== episode.languageCode) errors.push(`track language ${plan.language} is not ${episode.languageCode}`);
  if (plan.lessonTextHash !== lessonTextHash(episode)) errors.push(`lessonTextHash does not match the current lesson narration (expected ${lessonTextHash(episode)})`);
  return errors;
}

/** Per-frame narration loudness 0..1 measured from the imported voice (RMS, 95th-percentile normalised). */
export function voiceEnvelope(audioFile, frames) {
  const rate = 16000;
  const result = spawnSync("ffmpeg", ["-v", "error", "-i", audioFile, "-ac", "1", "-ar", String(rate), "-f", "f32le", "-"], {maxBuffer: 1 << 30});
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`ffmpeg could not read the voice for the waveform: ${String(result.stderr).slice(-2000)}`);
  const raw = result.stdout;
  const pcm = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
  const per = rate / FPS, rms = [];
  for (let f = 0; f < frames; f++) {
    let sum = 0, n = 0;
    for (let i = Math.floor(f * per); i < Math.min(pcm.length, Math.floor((f + 1) * per)); i++) { sum += pcm[i] * pcm[i]; n++; }
    rms.push(n ? Math.sqrt(sum / n) : 0);
  }
  const sorted = [...rms].sort((a, b) => a - b), ref = sorted[Math.floor(sorted.length * .95)] || 1;
  return rms.map((v) => Math.round(Math.min(1, v / ref) * 1000) / 1000);
}

/** The episode's checked event track; throws (stage live-events-required) when it is missing or stale. */
export async function requireLiveEventTrack(episode, {root = PROJECT_ROOT, policy = LIVE_POLICY, ctaCopies} = {}) {
  const plan = await readLiveEventTrack(episode, root);
  const errors = liveEventTrackErrors(episode, plan, policy, {ctaCopies});
  if (errors.length) {
    const error = Error(`${LIVE_EVENTS_STAGE}: ${errors.join("; ")}. Author the event track (content/WORKFLOW.md; brief from content:make) before render.`);
    error.stage = LIVE_EVENTS_STAGE;
    throw error;
  }
  return plan;
}

/**
 * The scene gate's computed findings for a checked track (owner rule 2026-12-08;
 * scripts/live-event-scenes.mjs). Empty for episodes the gate does not apply to.
 */
export async function liveEventScenes(episode, plan, {root = PROJECT_ROOT, policy = LIVE_POLICY} = {}) {
  if (!sceneGateApplies(episode, policy)) return {errors: [], needs: [], metrics: null};
  const lang = languageKey(episode);
  const lexicon = await loadSceneLexicon(root);
  const recentTracks = await recentLiveEventTracks(episode, {root, language: lang, limit: policy.sceneGate.recentVideos ?? 0});
  return liveEventSceneErrors(episode, plan, policy, {lexicon, lang, recentTracks});
}

/** Throws (stage live-event-scenes-required) when the frames do not yet show this video's own scenario. */
export async function assertLiveEventScenes(episode, plan, options = {}) {
  const {errors} = await liveEventScenes(episode, plan, options);
  if (!errors.length) return;
  const error = Error(`${LIVE_SCENES_STAGE}: ${errors.join("; ")}. Fix the track (content/EDITING_SPEC.md#live-event-motion item 12; brief from content:make).`);
  error.stage = LIVE_SCENES_STAGE;
  throw error;
}

/** Early render gate: an active episode cannot start rendering without a current track that passes the scene gate. */
export async function assertLiveEventTrackReady(episode, options = {}) {
  if (!liveEventActive(episode, options.policy ?? LIVE_POLICY)) return null;
  assertToneContrastClaims(episode);
  const plan = await requireLiveEventTrack(episode, {...options, ctaCopies: options.ctaCopies ?? await liveCtaCopies(episode, options)});
  await assertLiveEventScenes(episode, plan, options);
  return plan;
}

/**
 * Extra render props for an episode under live-event motion, or {} when the
 * style is not active for its date. Throws (stage live-events-required) when
 * the track is missing or stale; never falls back to the old look.
 */
export async function liveEventRenderProps({episode, cueTimeline, frames, motionKitPlan = null, root = PROJECT_ROOT, policy = LIVE_POLICY, force = false, envelope = null, staged = true}) {
  if (!force && !liveEventActive(episode, policy)) return {};
  if (!cueTimeline) throw Error("Live-event motion needs the exact imported cue timeline");
  if (motionKitPlan) throw Error("A MotionKit TEST plan cannot be combined with live-event motion");
  const plan = await requireLiveEventTrack(episode, {root, policy});
  // `force` is for private comparisons and stills of saved props; every production render passes the scene gate.
  if (!force) await assertLiveEventScenes(episode, plan, {root, policy});
  const liveEvents = compileLiveEvents({episode, cueTimeline, plan, fps: FPS, policy, lessonTextHash: lessonTextHash(episode)});
  // Owner-switched look (visual-system.json#studioStage). Loaded only when it is on.
  let studioStage = null;
  // `staged: false` is for the tools that write the story itself.
  if (staged && !force && visualSystem.studioStage?.enabled === true && path.resolve(root) === path.resolve(PROJECT_ROOT)) {
    const {studioStagePlan, studioStageActive} = await import("./studio/production.mjs");
    const stagePolicy = visualSystem.studioStage;
    studioStage = studioStagePlan(episode, frames, {policy: stagePolicy});
    if (studioStageActive(episode, stagePolicy)) {
      const {primaryFormat, classroomCamera, productFocus} = await import("./primary-montage.mjs");
      const primary = primaryFormat(episode);
      if (studioStage && primary) studioStage = classroomCamera(studioStage, primary);
      else if (!studioStage && primary === "advertisement") await productFocus(liveEvents, root);
    }
  }
  return {motionVersion: 3, liveEvents, ...(studioStage && {studioStage}), voiceEnvelope: envelope ?? voiceEnvelope(path.join(root, "public", episode.audioSrc), frames)};
}

/** The Codex brief for authoring an episode's event track (pure; tested). */
export function liveEventsBrief(episode, errors, policy = LIVE_POLICY, ctaCopies = []) {
  const lang = languageKey(episode);
  const ctas = ctaCopies.length
    ? ctaCopies.map((copy) => `- «${copy}»`).join("\n")
    : episode.endingPolicy === "no-cta"
      ? "- none: a serial part (owner 2026-12-07) has no CTA on any platform; its last event shows the story's open question."
      : "- none: this video ends on its last lesson scene (no CTA).";
  const scenes = episode.scenes.filter((scene) => scene.kind !== "cta")
    .map((scene) => `### ${scene.id} (${scene.kind})\n\n> ${String(scene.narration ?? "").trim()}`).join("\n\n");
  const stages = Object.entries(LIVE_STAGE_TYPES).map(([type, keys]) => `\`${type}\`${keys.length ? ` (needs ${keys.join(", ")})` : ""}`).join(", ");
  const isAd = episode.kind === "advertisement";
  const coverCastRule = isAd
    ? `  "cover.cast": optional for ads (include only if a character belongs to the story); "cover.stage" may use genuine app \`screen\`.`
    : `  "cover.cast": required matching reaction character (e.g. \`{"id": "panda", "mood": "wrong"|"dismissive"|"talk"|"proud"}\`).`;
  return `# Live event track to author — ${episode.id} (${episode.languageCode})

Owner rule 2026-12-07: whatever the voice says is shown at that word as one large, understandable
live event — never a frozen picture, a slow zoom on one image or a small corner badge.
Cover rule (all 4 formats: lesson, series-part, advertisement, expert): content/EDITING_SPEC.md#video-cover.
Write \`content/live-events/${episode.id}.${lang}.json\`.

## Why preparation stopped

${errors.map((e) => `- ${e}`).join("\n")}

## Narration

${scenes}

## CTA endings to tell in this video's context

Owner rule 2026-12-07: the CTA is not a separate template. Each spoken CTA below gets its own events in
\`cta\`, told with this video's characters, objects and situation (unique frames), under the same rules as the
lesson (one large live event per idea at its word, no frozen picture, safe band). Only the CTA voice is reused.

${ctas}

## File

\`\`\`json
{"schemaVersion": 1, "episodeId": "${episode.id}", "language": "${episode.languageCode}",
 "lessonTextHash": "${lessonTextHash(episode)}",
 "cover": {
   "kicker": "<short intrigue lead-in matching script tension, <= 36 chars>",
   "title": "<1-LINE punchy uppercase hook, 1–3 words, <= 24 chars>",
   "hanzi": ["<target Chinese term or contrast under headline>"],
   "mood": "<${Object.keys(policy.moods).join("|")}>",
   ${isAd ? `"stage": {"type": "screen|object", ...}` : `"cast": {"id": "panda", "mood": "<wrong|dismissive|talk|proud>"},\n   "stage": {"type": "object", "kind": "<open-book|cup|bag|...>", "state": "<confused|spilled|wrong|...>"}`}
 },
 "cta": [{"copy": "<exact CTA text from the list above>", "events": [<events, same schema>]}],
 "scenes": {"<scene id>": [
   {"cue": "<spoken word the event starts on>", "mood": "<${Object.keys(policy.moods).join("|")}>",
    "headline": "<the spoken words, large; {icon} tokens allowed>", "highlight": "<key word>",
    "highlightTone": "<${Object.keys(policy.accents).join("|")}>", "caption": false,
    "stage": {"type": "<stage>", "...": "..."},
    "steps": [{"cue": "<later word of the same idea>", "set": {"state": "..."}}],
    "cast": {"id": "<${LIVE_CAST_IDS.join("|")}>", "mood": "idle", "cue": "<word>", "moods": [{"cue": "<word>", "mood": "wrong"}]}}
 ]}}
\`\`\`

- **Minimalist grid cover (\`cover\`):** concise single-line hook \`title\` (<= 24 chars) + optional \`kicker\` + Chinese focus pill(s) directly below + story-matching \`stage\` prop (\`open-book\`, \`cup\`, etc.) and matching-reaction character rising cleanly from the bottom of the 3:4 grid.
${coverCastRule}
- One event per spoken idea, in narration order; every scene and every CTA text above has at least one.
- A step changes the same picture on a later word (the ribbon disappears on «нет», the waveform plays on the word
  for "sound", the phone rings on "ring", a cursor presses the answer). The stage may not stay unchanged longer
  than ${policy.maxEventHoldMs} ms and an event may not be shorter than ${policy.minEventFrames} frames.
- Stages: ${stages}.
- Large original object drawings: ${LIVE_HERO_OBJECTS.join(", ")}; any other \`kind\` comes from the meaning-icon lexicon
  (${MEANING_ICON_KINDS.length} kinds in scripts/meaning-visual-plan.mjs). A new idea that no stage can show gets a new
  original stage in src/live-event/Stages.tsx (+ LIVE_STAGE_TYPES, stageNaturalHeight and a test).
- **Detail audit (owner rule 2026-12-07):** every frame must show the concrete detail its words name in THIS
  scenario (its own objects, places, actions, HSK AI cast, real screens), not a generic logo, «?» or a frame
  repeated from a recent video. Add \`detailAudit\` (\`node scripts/live-event-check.mjs ${episode.id} --lang ${lang} --audit-template\`):
  per event \`says\`, \`shows\`, \`fit: exact|missing\` (+ \`need\`). A missing detail is built into the shared library
  first (the live-event-scenes-brief.md describes missing visuals); preparation stops until the computed scene checks pass.
- App screens only from public/promo-captures and platform-route screens only from the owner's public/cta captures
  (genuine, in the video's UI language or a language-neutral crop); never a fictional click on a screenshot. A spoken
  «сюда» / «ин ҷо» is shown with \`point\` (arrow at the platform's channel name) or a \`screen\` with \`pointer: true\`
  and a \`ring\` on the real element. Characters only from the HSK AI cast.

## Done when

- \`node scripts/live-event-check.mjs ${episode.id} --lang ${lang}\` exits 0;
- after voice, the same command with \`--stills\` renders the cue frames and you LOOKED at each one: the event matches
  the spoken word, nothing is covered by the platform interface (safe band), nothing is cut off;
- then rerun preparation. Commit the track with the episode.
`;
}

/** Production preflight, run BEFORE paid voice. */
export async function liveEventPreflight(episode, {root = PROJECT_ROOT, policy = LIVE_POLICY} = {}) {
  if (!liveEventActive(episode, policy)) return {required: false, ready: true};
  const toneErrors = toneContrastClaimErrors(episode);
  if (toneErrors.length)
    return {required: true, ready: false, stage: "tone-contrast-mismatch", missing: toneErrors,
      nextAgentAction: "Verify the dictionary tone patterns and correct the localized source claims before voice/render."};
  const ctaCopies = await liveCtaCopies(episode, {root});
  const plan = await readLiveEventTrack(episode, root);
  const errors = liveEventTrackErrors(episode, plan, policy, {ctaCopies});
  const folder = root === PROJECT_ROOT ? reviewDir(episode.id) : path.join(root, "review", episode.id);
  if (!errors.length) {
    // Owner rule 2026-12-08: computed scene checks; stop until the frames show this video's own scenario.
    const scenes = await liveEventScenes(episode, plan, {root, policy});
    if (!scenes.errors.length) return {required: true, ready: true};
    const lang = languageKey(episode);
    const brief = path.join(folder, LIVE_SCENES_BRIEF);
    await fs.mkdir(folder, {recursive: true});
    await fs.writeFile(brief, liveEventScenesBrief(episode, plan, scenes, {lang, trackFile: path.relative(root, liveEventTrackPath(episode, root)), policy}));
    const briefPath = path.relative(root, brief);
    return {required: true, ready: false, stage: LIVE_SCENES_STAGE, briefPath, missing: scenes.errors, missingScenes: scenes.needs,
      nextAgentAction: `Producing agent task (any agent): follow ${briefPath} — change the frames (or build the missing visual) until node scripts/live-event-check.mjs ${episode.id} --lang ${lang} exits 0, then rerun preparation.`};
  }
  const file = path.join(folder, LIVE_EVENTS_BRIEF);
  await fs.mkdir(path.dirname(file), {recursive: true});
  await fs.writeFile(file, liveEventsBrief(episode, errors, policy, ctaCopies));
  const briefPath = path.relative(root, file);
  return {required: true, ready: false, stage: LIVE_EVENTS_STAGE, briefPath, missing: errors,
    nextAgentAction: `Codex task: author the live event track described in ${briefPath} (one large live event per spoken idea, bound to its word), pass node scripts/live-event-check.mjs ${episode.id} --lang ${languageKey(episode)}, then rerun preparation.`};
}
