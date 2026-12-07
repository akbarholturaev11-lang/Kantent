import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  LIVE_EVENTS_BRIEF, LIVE_EVENTS_STAGE, LIVE_POLICY, assertLiveEventTrackReady, lessonTextHash, liveEventPreflight,
  liveCtaCopies, liveEventRenderProps, liveEventTrackErrors, liveEventsBrief,
} from "./live-event-render.mjs";
import {meaningVisualPreflight, assertMeaningVisualsCovered} from "./meaning-visual-preflight.mjs";
import {assertLessonArtReviewed, lessonArtPreflight} from "./review-lesson-art.mjs";
import {PROJECT_ROOT} from "./lib.mjs";
import {detailAuditTemplate} from "./live-event-details.mjs";
import {getPlatformCtaStatus} from "./platform-cta.mjs";

const lab = JSON.parse(await fs.readFile(path.join(PROJECT_ROOT, "content", "cta-lab.json"), "utf8"));
const TIKTOK = getPlatformCtaStatus(lab, "tiktok").copy;
const ctaEvents = (copy) => ({copy, events: [{cue: copy.split(/\s+/u)[0].replace(/[^\p{L}\p{N}]/gu, ""), mood: "dark", headline: "HSK AI", stage: {type: "logo"}}]});

const episode = (date, ctaText = "Подпишитесь.") => ({
  id: "live-gate-test", date, languageCode: "ru-RU", voiceTextHash: "v", audioSrc: "none.mp3",
  motionDesignStyle: "explain-actions-v1",
  scenes: [
    {id: "hook", kind: "hook", narration: "На сумке нет красной ленты.",
      motionBeats: [{id: "a", localFrame: 0, visual: {hanzi: "护照", pinyin: "", meaning: "паспорт", illustration: {layout: "board", images: ["x"]}}}]},
    {id: "cta", kind: "cta", narration: ctaText},
  ],
});
/** The producing agent's audit (owner rule 2026-12-07): every frame confirmed against its words. */
const audited = (ep, plan) => {
  const detailAudit = detailAuditTemplate(ep, plan, "test-agent");
  detailAudit.events = detailAudit.events.map((entry) => ({...entry, shows: "the bag whose red ribbon is missing", fit: "exact"}));
  return {...plan, detailAudit};
};
const track = (ep) => audited(ep, {schemaVersion: 1, episodeId: ep.id, language: ep.languageCode, lessonTextHash: lessonTextHash(ep),
  cover: {kicker: "На сумке нет ленты", title: "ЧЬЯ СУМКА?", mood: "red",
    cast: {id: "panda", mood: "wrong"}, stage: {type: "object", kind: "bag", state: "missing-x"}},
  scenes: {hook: [{cue: "На", mood: "red", headline: "на сумке нет красной ленты", stage: {type: "object", kind: "bag"},
    steps: [{cue: "нет", set: {ribbon: "missing"}}]}]},
  cta: [ctaEvents(ep.scenes.at(-1).narration), ctaEvents(TIKTOK)]});

async function sandbox(withTrack) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "live-gate-"));
  await fs.mkdir(path.join(root, "content", "live-events"), {recursive: true});
  for (const file of ["visual-system.json", "meaning-visuals.json", "cta-lab.json"])
    await fs.copyFile(path.join(PROJECT_ROOT, "content", file), path.join(root, "content", file));
  if (withTrack) await fs.writeFile(path.join(root, "content", "live-events", `${withTrack.id}.ru.json`), JSON.stringify(track(withTrack)));
  return root;
}

test("the track is bound to the lesson narration, so every platform's own CTA voice shares it", () => {
  assert.equal(lessonTextHash(episode("2026-12-08")), lessonTextHash(episode("2026-12-08", "Напиши HSK в директ.")));
  const changed = episode("2026-12-08");
  changed.scenes[0].narration = "На сумке есть красная лента.";
  assert.notEqual(lessonTextHash(changed), lessonTextHash(episode("2026-12-08")));
  assert.deepEqual(liveEventTrackErrors(episode("2026-12-08"), track(episode("2026-12-08"))), []);
  const noCta = {...track(episode("2026-12-08")), cta: []};
  assert.ok(liveEventTrackErrors(episode("2026-12-08"), noCta).some((e) => e.includes("CTA «Подпишитесь.»")), "the CTA needs its own events");
  assert.ok(liveEventTrackErrors(changed, track(episode("2026-12-08"))).some((e) => e.includes("lessonTextHash")));
  assert.ok(liveEventTrackErrors(episode("2026-12-08"), null)[0].includes("no event track"));
});

test("an active episode without its track stops before paid voice with the Codex brief", async () => {
  const root = await sandbox(null);
  const result = await liveEventPreflight(episode("2026-12-08"), {root});
  assert.equal(result.ready, false);
  assert.equal(result.stage, LIVE_EVENTS_STAGE);
  assert.match(result.nextAgentAction, /live-event-check\.mjs live-gate-test --lang ru/);
  const brief = await fs.readFile(path.join(root, "review", "live-gate-test", LIVE_EVENTS_BRIEF), "utf8");
  assert.match(brief, /content\/live-events\/live-gate-test\.ru\.json/);
  assert.match(brief, new RegExp(lessonTextHash(episode("2026-12-08"))));
  assert.match(brief, /На сумке нет красной ленты/);
  assert.match(brief, /«Подпишитесь\.»/, "the video's own CTA is listed for context-specific events");
  assert.ok(brief.includes(TIKTOK), "the separately voiced TikTok ending is listed too");
  const partial = {...track(episode("2026-12-08")), cta: [ctaEvents("Подпишитесь.")]};
  assert.ok(liveEventTrackErrors(episode("2026-12-08"), partial, LIVE_POLICY, {ctaCopies: await liveCtaCopies(episode("2026-12-08"), {root})})
    .some((e) => e.includes(TIKTOK.slice(0, 20))), "a missing TikTok ending stops preparation too");
  assert.deepEqual(await liveEventPreflight(episode("2026-12-08"), {root: await sandbox(episode("2026-12-08"))}), {required: true, ready: true});
  assert.deepEqual(await liveEventPreflight(episode("2026-12-06"), {root}), {required: false, ready: true}, "earlier episodes keep their look");
});

test("render refuses an active episode whose track is missing and leaves earlier episodes untouched", async () => {
  const root = await sandbox(null);
  await assert.rejects(assertLiveEventTrackReady(episode("2026-12-08"), {root}), (error) => error.stage === LIVE_EVENTS_STAGE);
  await assert.rejects(liveEventRenderProps({episode: episode("2026-12-08"), cueTimeline: {}, frames: 10, root}), (error) => error.stage === LIVE_EVENTS_STAGE);
  await assert.rejects(liveEventRenderProps({episode: episode("2026-12-08"), cueTimeline: {}, frames: 10, root, motionKitPlan: {scenes: []}}), /MotionKit/);
  assert.deepEqual(await liveEventRenderProps({episode: episode("2026-12-06"), cueTimeline: null, frames: 10, root}), {});
  assert.equal(await assertLiveEventTrackReady(episode("2026-12-06"), {root}), null);
});

test("the event-track gate replaces the lesson-art and meaning-visual gates for active episodes only", async () => {
  const root = await sandbox(null);
  assert.deepEqual(await meaningVisualPreflight(episode("2026-12-08"), {root}), {required: false, ready: true});
  await assertMeaningVisualsCovered(episode("2026-12-08"), {root});
  assert.equal((await meaningVisualPreflight(episode("2026-12-01"), {root})).stage, "meaning-visuals-required", "earlier lessons keep their gate");
  assert.deepEqual(await lessonArtPreflight(episode("2026-12-08")), {required: false, ready: true});
  assert.equal(await assertLessonArtReviewed(episode("2026-12-08"), {persist: false}), null);
});

test("the brief lists the stage types and the policy limits it must respect", () => {
  const brief = liveEventsBrief(episode("2026-12-08"), ["no event track"]);
  assert.match(brief, new RegExp(`${LIVE_POLICY.maxEventHoldMs} ms`));
  assert.match(brief, /`object` \(needs kind\)|`object`/);
  assert.match(brief, /safe band/);
  assert.match(brief, /Minimalist grid cover/);
});

test("a CTA-free episode (Expert) needs no CTA events", async () => {
  const expert = {...episode("2026-12-08"), kind: "expert", scenes: [episode("2026-12-08").scenes[0]]};
  assert.deepEqual(await liveCtaCopies(expert), []);
  assert.deepEqual(await liveCtaCopies(episode("2026-12-08")), ["Подпишитесь.", TIKTOK]);
});
