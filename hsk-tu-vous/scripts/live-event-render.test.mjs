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
import {primaryFormat, classroomCamera, productFocus} from "./primary-montage.mjs";
import {stageStateAt} from "./live-event-plan.mjs";
import {stageOf, lensAt, actorAt, project} from "./studio/performance.mjs";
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
const track = (ep) => ({schemaVersion: 1, episodeId: ep.id, language: ep.languageCode, lessonTextHash: lessonTextHash(ep),
  cover: {kicker: "На сумке нет ленты", title: "ЧЬЯ СУМКА?", mood: "red",
    cast: {id: "panda", mood: "wrong"}, stage: {type: "object", kind: "bag", state: "missing-x"}},
  scenes: {hook: [{cue: "На", mood: "red", headline: "на сумке нет красной ленты", stage: {type: "object", kind: "bag"},
    steps: [{cue: "нет", set: {ribbon: "missing"}}]}]},
  cta: [ctaEvents(ep.scenes.at(-1).narration), ctaEvents(TIKTOK)]});

async function sandbox(withTrack) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "live-gate-"));
  await fs.mkdir(path.join(root, "content", "live-events"), {recursive: true});
  for (const file of ["visual-system.json", "meaning-visuals.json", "cta-lab.json", "live-event-scenes.json"])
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

test("dated primary motion keeps the fourth format, other lanes and saved releases out", () => {
  const pending = {publishingStatus: "pending-owner-review"};
  const route = (fields) => {
    const ep = {...pending, ...fields};
    return primaryFormat(ep);
  };
  assert.equal(route({}), "lesson");
  assert.equal(route({kind: "advertisement"}), "advertisement");
  assert.equal(route({creativeFormatId: "micro-series"}), "series-part");
  assert.equal(route({endingPolicy:"no-cta", threadsNoVideoCta:true, contentIdentity:{type:"lesson"}}), "lesson");
  assert.equal(route({endingPolicy:"no-cta", contentIdentity:{type:"series-part"}}), "series-part");
  for (const fields of [
    {id: "expert-serial-001", endingPolicy: "no-cta"},
    {kind: "expert", contentType: "advertisement"},
    {contentType: "expert"},
    {contentIdentity: {type: "expert"}},
    {direction: "professional"},
    {contentType: "shop"},
    {publishingStatus: "approved"},
    {publishingStatus: "published"},
  ])
    assert.equal(route(fields), null);
});

const cueShot = (from, to, data = {}) => ({
  from,
  at: from,
  to,
  context: String(from),
  angle: "wide",
  choices: ["wide", "close:panda"],
  title: "order",
  props: {},
  does: {panda: "wait", monkey: "listen"},
  ...data,
});
function primaryStory(track) {
  const actors = ["panda", "monkey"];
  const stage = stageOf({location: "cafe", cast: actors, track});
  return {direction: "hsk-ai", set: "stage", cast: actors, stage, track, fps: 30};
}

test("lesson holds the target phrase through a short setup, preserves foreground text, inserts and measured cues", () => {
  const line = {voice: "panda", bubble: "马！", does: {panda: "call"}};
  const plan = primaryStory([
    cueShot(0, 60, {does: {panda: "enter"}}),
    cueShot(60, 81, {does: {panda: "think"}}),
    cueShot(81, 105, line),
    cueShot(105, 150, {props: {tone: "front:left"}}),
    cueShot(150, 201, line),
    cueShot(201, 247, {props: {tone: "none"}, angle: "prop:menu", choices: ["prop:menu", "wide"]}),
  ]);
  const result = classroomCamera(plan, "lesson");
  assert.deepEqual(
    result.track.map((s) => s.angle),
    ["wide", "close:panda", "close:panda", "wide", "wide", "prop:menu"],
  );
  assert.strictEqual(result.track, result.stage.track);
  assert.deepEqual(
    result.track.map((s) => [s.from, s.at, s.to]),
    plan.track.map((s) => [s.from, s.at, s.to]),
  );
  assert.equal(plan.track[1].angle, "wide");
  assert.notEqual(plan.track.at(-1).context, result.track.at(-1).context);
  for (const skip of [{direction: "professional"}, {set: "train"}, {direction: "shop"}]) {
    const other = {...plan, ...skip};
    assert.strictEqual(classroomCamera(other, "lesson"), other);
  }
});

test("an educational series holds the reaction into its open question and keeps a reply in view", () => {
  const plan = primaryStory([
    cueShot(0, 58),
    cueShot(58, 95, {voice: "monkey", angle: "close:monkey", choices: ["close:monkey", "wide"]}),
    cueShot(95, 127, {voice: "panda", angle: "close:panda", choices: ["close:panda", "wide"]}),
    cueShot(127, 169),
    cueShot(169, 193, {does: {panda: "shrug"}}),
    cueShot(193, 210, {voice: "panda", think: "?"}),
  ]);
  const edited = classroomCamera(plan, "series-part");
  assert.equal(edited.track[1].angle, "wide");
  const lens = lensAt(edited.stage, 95);
  assert.ok(project(lens, actorAt(edited.stage, "panda", 95).head)[0] > 160);
  assert.deepEqual(
    edited.track.slice(-2).map((s) => s.angle),
    ["close:panda", "close:panda"],
  );
  assert.equal(edited.track.at(-1).to, 210);
  assert.equal(edited.track.at(-1).think, "?");
  assert.equal(classroomCamera(plan, "lesson").track.at(-1).angle, "wide");
});

test("ad focus uses a real capture, aligns the microphone and leaves a reading hold before the next event", async () => {
  const crop = {x: 0, y: 1200, width: 1170, height: 1332, sourceWidth: 1170};
  const ring = {x: 845, y: 2365, width: 132, height: 132};
  const stage = {
    type: "screen",
    image: "promo-captures/uz/voice-v8-food-20261221.png",
    marked: true,
    pointer: true,
    crop,
    ring,
  };
  const event = {from: 40, cueFrame: 52, to: 94, stage, steps: []};
  const short = {...event, to: 60},
    swap = {...event, steps: [{frame: 61, set: {marked: false}}]};
  const cta = {...event};
  await productFocus(
    {fps: 30, scenes: [{events: [event, short, swap]}, {cta: true, events: [cta]}]},
    PROJECT_ROOT,
  );
  for (const skipped of [short, swap, cta]) assert.equal(skipped.screenFocus, undefined);
  const {start, duration, height} = event.screenFocus;
  assert.equal(start, event.cueFrame);
  assert.ok(start + duration * 2 <= event.to);
  assert.deepEqual(stageStateAt(event, start - 1).props.crop, crop);
  const latest = stageStateAt(event, event.to - 1).props;
  assert.ok(latest.crop.width < crop.width);
  assert.deepEqual(latest.crop, stageStateAt(event, start + duration).props.crop);
  // Renderers seek out of order. Verify registration to the original pixels at every frame.
  for (let f = event.to - 1; f >= event.from; f--) {
    const {props, changed} = stageStateAt(event, f);
    const c = props.crop,
      r = props.ring;
    assert.equal(changed.marked, event.from);
    assert.equal(props.image, stage.image);
    assert.ok(
      c.x >= crop.x &&
        c.y >= crop.y &&
        c.y + c.height <= crop.y + crop.height + 0.001 &&
        c.x + c.width <= crop.x + crop.width + 0.001,
    );
    assert.ok(Math.abs(c.width / c.height - crop.width / crop.height) < 1e-9);
    const scale = 1 + (0.03 * (f - event.from)) / 120;
    for (const [axis, size, span] of [
      ["x", "width", crop.sourceWidth],
      ["y", "height", height],
    ]) {
      const pixel = ring[axis] + ring[size] / 2;
      const projected = span / 2 + (pixel - span / 2) * scale;
      assert.ok(Math.abs(projected - r[axis] - r[size] / 2) < 1e-9);
      assert.ok(r[axis] >= c[axis] && r[axis] + r[size] <= c[axis] + c[size]);
    }
  }
  assert.equal(event.stage.crop, crop);
  assert.equal(event.stage.ring, ring);
});
