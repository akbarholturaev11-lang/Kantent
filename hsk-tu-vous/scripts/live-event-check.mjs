#!/usr/bin/env node
/**
 * Check one episode's live event track (content/EDITING_SPEC.md#live-event-motion).
 *
 *   node scripts/live-event-check.mjs <episode-id> [--lang ru|tg|uz] [--stills]
 *
 * Without voice it checks the track against the current narration (the same
 * check as the pre-voice preflight). With --stills, after render-episode has
 * written the imported cue timeline, it compiles the track on the real cues
 * and renders one frame per event into review/<id>/live-event-stills/ to LOOK at.
 * It also runs the computed scene gate (owner rule 2026-12-08,
 * scripts/live-event-scenes.mjs) and prints its numbers: text-frame share and
 * every scenario thing the narration names that no nearby frame draws.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {withLanguage, requireLanguage} from "./language-context.mjs";
import {getEpisode, getCalendarItem, getPlannedEpisode, reviewDir, readJson, FPS, PROJECT_ROOT} from "./lib.mjs";
import {buildCaptionSections} from "./caption-utils.mjs";
import {assertToneContrastClaims} from "./tone-contrast-claims.mjs";
import {liveEventScenes, liveEventRenderProps, liveEventTrackErrors, readLiveEventTrack, liveEventTrackPath} from "./live-event-render.mjs";

const args = process.argv.slice(2);
const id = args.find((arg, i) => !arg.startsWith("--") && args[i - 1] !== "--lang");
const langIndex = args.indexOf("--lang");
const language = requireLanguage(langIndex >= 0 ? args[langIndex + 1] : process.env.HSK_CONTENT_LANGUAGE ?? "ru");
if (!id) { console.error("Usage: node scripts/live-event-check.mjs <episode-id> [--lang ru|tg|uz] [--stills]"); process.exit(2); }

await withLanguage(language, async () => {
  await check();
}).catch((error) => { console.error(error.message); process.exit(1); });

async function loadCheckEpisode() {
  try {
    return (await getEpisode(id, {seed: false})).episode;
  } catch (error) {
    if (args.includes("--stills") || /^expert-[a-z0-9-]+$/.test(id) || !/draft topilmadi|Avval draft yarating/i.test(String(error?.message ?? ""))) throw error;
    const item = await getCalendarItem(id);
    return (await getPlannedEpisode(item.date)).episode;
  }
}

async function check() {
  const episode = await loadCheckEpisode();
  assertToneContrastClaims(episode);
  const plan = await readLiveEventTrack(episode);
  const errors = liveEventTrackErrors(episode, plan);
  if (errors.length) {
    console.error(`${path.relative(PROJECT_ROOT, liveEventTrackPath(episode))}:\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  const scenes = await liveEventScenes(episode, plan);
  const numbers = scenes.metrics ? ` Text frames: ${scenes.metrics.textEvents}/${scenes.metrics.storyEvents} story events (${Math.round(scenes.metrics.textShare * 100)}%).` : " (scene gate not applicable to this episode)";
  if (scenes.errors.length) {
    console.error(`${path.relative(PROJECT_ROOT, liveEventTrackPath(episode))} — live-event-scenes-required:${numbers}\n- ${scenes.errors.join("\n- ")}`);
    for (const need of scenes.needs) console.error(`  draw: ${need.ref} «${need.word}» → ${need.show.map((pattern) => JSON.stringify(pattern)).join(" or ")}`);
    // --stills still renders so the agent can look at what is wrong; production render refuses the track.
    if (!args.includes("--stills")) process.exit(1);
  } else console.log(`${id} (${episode.languageCode}): scene gate passed.${numbers}`);
  console.log(`${id} (${episode.languageCode}): event track + cover match the current narration.`);
  if (plan?.cover) console.log(`Cover: "${plan.cover.title}" (${plan.cover.kicker ?? "no kicker"}; cast=${plan.cover.cast?.mood ?? "none"}; stage=${plan.cover.stage?.kind ?? plan.cover.stage?.type})`);
  if (!args.includes("--stills")) return;
  const folder = reviewDir(id);
  const cueTimeline = await readJson(path.join(folder, "cue-timeline.json")).catch(() => null);
  if (!cueTimeline || cueTimeline.voiceTextHash !== episode.voiceTextHash) {
    console.error("No imported cue timeline for the current voice yet: import the voice and run render-episode first.");
    process.exit(1);
  }
  const frames = Math.max(episode.scenes.reduce((n, s) => n + (s.durationFrames ?? 0), 0), Math.ceil((episode.audioDurationMs ?? 0) * FPS / 1000));
  const live = await liveEventRenderProps({episode, cueTimeline, frames, force: true});
  console.log(`${live.liveEvents.coverage.events} events, ${live.liveEvents.coverage.steps} steps, longest unchanged picture ${live.liveEvents.coverage.maxHoldMs} ms`);
  const inputProps = {episode, cueTimeline, captionSections: buildCaptionSections(episode.scenes, FPS), ...live};
  const {bundle} = await import("@remotion/bundler");
  const {renderStill, selectComposition} = await import("@remotion/renderer");
  const serveUrl = await bundle({entryPoint: path.join(PROJECT_ROOT, "src/index.ts")});
  const composition = await selectComposition({serveUrl, id: "HSKAI-Episode", inputProps});
  const out = path.join(folder, "live-event-stills");
  await fs.mkdir(out, {recursive: true});
  for (const event of live.liveEvents.scenes.flatMap((scene) => scene.events)) {
    const marks = [event.cueFrame + 10, ...event.steps.map((step) => step.frame + 12)].filter((f) => f < event.to);
    for (const frame of marks) {
      const output = path.join(out, `${event.id}-${String(frame).padStart(4, "0")}.png`);
      await renderStill({serveUrl, composition, frame, output, inputProps, scale: .5});
      console.log(path.relative(PROJECT_ROOT, output));
    }
  }
}
