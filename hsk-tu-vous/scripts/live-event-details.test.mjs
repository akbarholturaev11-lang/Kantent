import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  LIVE_DETAILS_BRIEF, LIVE_DETAILS_STAGE, detailAuditTemplate, liveEventDetailErrors, liveEventDetailsBrief,
  recentLiveEventTracks, stageSignature, trackDetailHash, trackEvents, undrawableDetails,
} from "./live-event-details.mjs";
import {LIVE_POLICY, assertLiveEventTrackReady, lessonTextHash, liveEventPreflight, liveEventRenderProps} from "./live-event-render.mjs";
import {PROJECT_ROOT} from "./lib.mjs";
import {getPlatformCtaStatus} from "./platform-cta.mjs";

const GATE = LIVE_POLICY.detailGate;
const lab = JSON.parse(await fs.readFile(path.join(PROJECT_ROOT, "content", "cta-lab.json"), "utf8"));
const TIKTOK = getPlatformCtaStatus(lab, "tiktok").copy;

const episode = (date = "2026-12-08") => ({
  id: "detail-gate-test", date, languageCode: "ru-RU", voiceTextHash: "v", audioSrc: "none.mp3",
  motionDesignStyle: "explain-actions-v1",
  scenes: [
    {id: "hook", kind: "hook", narration: "В кафе друг уронил чашку. Он говорит 对不起.",
      motionBeats: [{id: "a", localFrame: 0, visual: {hanzi: "对不起", pinyin: "", meaning: "извини", illustration: {layout: "board", images: ["x"]}}}]},
    {id: "answer", kind: "explain", narration: "Скажи 没关系 — ничего страшного. Есть вопрос?"},
    {id: "cta", kind: "cta", narration: "Подпишитесь."},
  ],
});
const CUP = {type: "object", kind: "cup"};
const SORRY = {type: "chat", messages: [{side: "left", text: "对不起！"}]};
const MEIGUANXI = {type: "hanzi", text: "没关系"};
const scenes = () => ({
  hook: [
    {cue: "В", mood: "red", headline: "друг уронил чашку", stage: {...CUP}, steps: [{cue: "уронил", set: {state: "spill"}}]},
    {cue: "Он", mood: "dark", headline: "对不起", stage: structuredClone(SORRY)},
  ],
  answer: [
    {cue: "Скажи", mood: "dark", headline: "没关系", stage: {...MEIGUANXI}},
    {cue: "Есть", mood: "dark", headline: "вопрос?", stage: {type: "question"}},
  ],
});
const cta = (copy) => ({copy, events: [{cue: copy.split(/\s+/u)[0].replace(/[^\p{L}\p{N}]/gu, ""), mood: "dark", headline: "HSK AI", stage: {type: "logo"}}]});
const bare = (ep = episode()) => ({schemaVersion: 1, episodeId: ep.id, language: ep.languageCode, lessonTextHash: lessonTextHash(ep),
  cover: {kicker: "Друг уронил чашку", title: "ЧТО СКАЗАТЬ?", mood: "red", cast: {id: "panda", mood: "wrong"}, stage: {...CUP}},
  scenes: scenes(), cta: [cta("Подпишитесь."), cta(TIKTOK)]});
/** What an honest producing agent writes after looking at every frame. */
const audit = (ep, plan, fits = {}) => {
  const detailAudit = detailAuditTemplate(ep, plan, "claude-code");
  detailAudit.events = detailAudit.events.map((entry) => ({...entry, shows: `the frame for ${entry.ref} shows its own words`, fit: "exact", ...fits[entry.ref]}));
  return {...plan, detailAudit};
};
const errorsOf = (plan, ep = episode(), options) => liveEventDetailErrors(ep, plan, LIVE_POLICY, options).errors;

test("the owner's detail gate is a canonical policy with sane limits", () => {
  assert.equal(GATE.status, "owner-rule-2026-12-07");
  assert.match(GATE.ownerWording, /UNIKAL/);
  assert.deepEqual(GATE.genericStages, ["logo", "question"]);
  assert.ok(GATE.maxGenericShare > 0 && GATE.maxGenericShare < 1);
  assert.ok(GATE.maxSharedShare > 0 && GATE.maxSharedShare < 1);
  assert.ok(Number.isInteger(GATE.recentVideos) && GATE.recentVideos > 0);
});

test("every spoken event gets a stable ref and the narration words it covers", () => {
  const events = trackEvents(episode(), bare());
  assert.deepEqual(events.map((event) => event.ref), ["hook#1", "hook#2", "answer#1", "answer#2", "cta1#1", "cta2#1"]);
  assert.deepEqual(events.slice(0, 4).map((event) => event.says), [
    "В кафе друг уронил чашку.", "Он говорит 对不起.", "Скажи 没关系 — ничего страшного.", "Есть вопрос?"]);
  assert.equal(events[4].says, "Подпишитесь.");
  assert.equal(events[5].says, TIKTOK);
  assert.deepEqual(events.map((event) => event.cta), [false, false, false, false, true, true]);
  const template = detailAuditTemplate(episode(), bare(), "codex");
  assert.equal(template.auditedBy, "codex");
  assert.equal(template.trackHash, trackDetailHash(bare()));
  assert.deepEqual(template.events[0], {ref: "hook#1", says: "В кафе друг уронил чашку.", shows: "", fit: ""});
});

test("the audit is bound to the events: cover edits keep it, event edits make it stale", () => {
  const plan = bare();
  const coverOnly = {...plan, cover: {...plan.cover, title: "ДРУГОЙ"}};
  assert.equal(trackDetailHash(coverOnly), trackDetailHash(plan));
  assert.equal(trackDetailHash({...plan, detailAudit: {x: 1}}), trackDetailHash(plan), "the audit never hashes itself");
  const reverseKeys = (value) => Array.isArray(value) ? value.map(reverseKeys)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reverseKeys(item)])) : value;
  const reordered = reverseKeys(plan);
  assert.notEqual(JSON.stringify(reordered), JSON.stringify(plan));
  assert.equal(trackDetailHash(reordered), trackDetailHash(plan), "key order does not matter");
  assert.equal(stageSignature({kind: "cup", type: "object"}), stageSignature({type: "object", kind: "cup"}));

  assert.deepEqual(errorsOf(audit(episode(), plan)), []);
  const edited = audit(episode(), plan);
  edited.scenes.hook[0].stage = {type: "object", kind: "gift"};
  assert.ok(errorsOf(edited).some((error) => error.startsWith("detailAudit is stale")));
});

test("an unaudited or carelessly audited track stops with the reason", () => {
  assert.ok(errorsOf(bare())[0].startsWith("no detailAudit"));
  const placeholder = audit(episode(), bare());
  placeholder.detailAudit.auditedBy = "<agent>";
  assert.ok(errorsOf(placeholder).some((error) => error.includes("auditedBy")));

  const careless = audit(episode(), bare());
  careless.detailAudit.events = careless.detailAudit.events.filter((entry) => entry.ref !== "answer#1");
  careless.detailAudit.events[0] = {...careless.detailAudit.events[0], says: "В кафе друг"};
  careless.detailAudit.events[1] = {...careless.detailAudit.events[1], shows: "ok"};
  careless.detailAudit.events[2] = {...careless.detailAudit.events[2], fit: "fine"};
  careless.detailAudit.events.push({ref: "hook#9", says: "x", shows: "nothing at all", fit: "exact"});
  const errors = errorsOf(careless);
  assert.ok(errors.some((error) => error.startsWith("answer#1") && error.includes("not audited")));
  assert.ok(errors.some((error) => error.startsWith("hook#1") && error.includes("says")));
  assert.ok(errors.some((error) => error.startsWith("hook#2") && error.includes("shows")));
  assert.ok(errors.some((error) => error.startsWith("answer#2") && error.includes("fit")));
  assert.ok(errors.some((error) => error.includes("hook#9 is not an event")));
});

test("a detail the library cannot draw yet stops preparation with what to build", () => {
  const need = "object kind signboard with four hanzi in one row";
  const plan = audit(episode(), bare(), {"hook#1": {fit: "missing", shows: "a plain cup without the spill"}, "answer#2": {fit: "missing"}});
  delete plan.detailAudit.events.find((entry) => entry.ref === "answer#2").need;
  plan.detailAudit.events.find((entry) => entry.ref === "hook#1").need = need;
  const result = liveEventDetailErrors(episode(), plan, LIVE_POLICY);
  assert.deepEqual(result.missing.map((item) => item.ref), ["hook#1", "answer#2"]);
  assert.equal(result.missing[0].need, need);
  assert.ok(result.errors.some((error) => error.startsWith("hook#1: the frame does not show") && error.includes(need)));
  assert.ok(result.errors.some((error) => error.startsWith("answer#2: a missing detail needs")));

  const brief = liveEventDetailsBrief(episode(), plan, result, {lang: "ru", trackFile: "content/live-events/detail-gate-test.ru.json"});
  assert.match(brief, /AI agent preparing this video \(Codex, Claude Code,\nAntigravity or any other\)/);
  assert.ok(brief.includes(`**hook#1** — says «В кафе друг уронил чашку.»; now shows: a plain cup without the spill. Build: ${need}`));
  assert.match(brief, /live-event-check\.mjs detail-gate-test --lang ru --audit-template/);
  assert.match(brief, /MEANING_ICON_KINDS/);
  assert.match(brief, /LIVE_HERO_OBJECTS/);
  assert.match(brief, /stages now: hanzi, chat/, "the brief names the stage types, not their indices");
  assert.match(brief, /public\/promo-captures/);
  assert.match(brief, /\| answer#1 \| Скажи 没关系 — ничего страшного\. \| hanzi \|/);
});

test("a kind or icon the renderer cannot draw is refused whatever the audit says", () => {
  assert.deepEqual(undrawableDetails({type: "object", kind: "cup"}), []);
  assert.deepEqual(undrawableDetails({type: "object", kind: "book"}), [], "hero objects and meaning icons are drawable");
  assert.deepEqual(undrawableDetails({type: "object", kind: "open-book", chars: ["新"]}), ["object kind «open-book»"]);
  assert.deepEqual(undrawableDetails({type: "object", kind: "cup"}, [{cue: "x", set: {kind: "umbrella-xyz"}}]), ["object kind «umbrella-xyz»"], "a step may not switch to an undrawable kind");
  assert.deepEqual(undrawableDetails({type: "swap", kind: "cup"}), ["swap kind «cup» (the swap stage only draws bags)"]);
  assert.deepEqual(undrawableDetails({type: "hanzi", text: "书", objects: ["book", "no-such-icon"]}), ["hanzi object icon «no-such-icon»"]);
  assert.deepEqual(undrawableDetails({type: "icons", items: [{icon: "phone"}, {icon: "no-such-icon"}]}), ["icon «no-such-icon»"]);

  const empty = bare();
  empty.scenes.hook[0].stage = {type: "object", kind: "open-book", chars: ["对"]};
  assert.deepEqual(errorsOf(audit(episode(), empty)), ["hook#1: the renderer cannot draw object kind «open-book», so the frame would be empty; use a drawable kind or build it (brief, step 2)"]);
});

test("generic frames are capped so the scenario's own objects carry the story", () => {
  assert.deepEqual(errorsOf(audit(episode(), bare())), [], `1 of 4 generic frames is within ${GATE.maxGenericShare}`);
  const generic = bare();
  generic.scenes.hook[1].stage = {type: "logo"};
  const errors = errorsOf(audit(episode(), generic));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^2 of 4 story events are generic frames \(logo, question: hook#2, answer#2\)/);
  assert.deepEqual(errorsOf(audit(episode(), {...bare(), cta: [cta("Подпишитесь."), cta(TIKTOK)]})), [], "CTA logos are not story frames");
});

test("two story events never show the same picture", () => {
  const repeated = bare();
  repeated.scenes.answer[0].stage = {kind: "cup", type: "object"};
  assert.deepEqual(errorsOf(audit(episode(), repeated)), ["answer#1 shows the same picture as hook#1; give this idea its own frame or make it a step of the earlier event"]);
});

test("a video may not mostly repeat the frames of a recent one", () => {
  const recent = (stages) => ({episodeId: "old-cafe-20261201", date: "2026-12-01", plan: {scenes: {hook: stages.map((stage) => ({stage}))}}});
  const plan = audit(episode(), bare());
  assert.deepEqual(errorsOf(plan, episode(), {recentTracks: [recent([CUP])]}), [], "one shared frame of four is fine");
  const errors = errorsOf(plan, episode(), {recentTracks: [recent([CUP, SORRY, {type: "logo"}])]});
  assert.deepEqual(errors, ["2 of 4 frames repeat old-cafe-20261201; this scenario needs its own frames (limit 40%)"]);
});

test("recent tracks are earlier dated videos of the same language, newest first", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "live-details-"));
  const dir = path.join(root, "content", "live-events");
  await fs.mkdir(dir, {recursive: true});
  for (const name of ["a-20261201.ru.json", "b-20261205.ru.json", "c-20261209.ru.json", "d-20261206.tg.json", "evergreen.ru.json", "detail-gate-test.ru.json"])
    await fs.writeFile(path.join(dir, name), JSON.stringify({scenes: {}}));
  const ids = async (limit) => (await recentLiveEventTracks(episode(), {root, language: "ru", limit})).map((item) => item.episodeId);
  assert.deepEqual(await ids(6), ["b-20261205", "a-20261201"]);
  assert.deepEqual(await ids(1), ["b-20261205"]);
  assert.deepEqual(await recentLiveEventTracks(episode(), {root: path.join(root, "missing"), language: "ru", limit: 6}), []);
});

test("without the canonical policy the gate is off rather than guessing limits", () => {
  const {detailGate, ...withoutGate} = LIVE_POLICY;
  assert.ok(detailGate);
  assert.deepEqual(liveEventDetailErrors(episode(), bare(), withoutGate), {errors: [], missing: []});
});

async function sandbox(plan) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "live-details-gate-"));
  await fs.mkdir(path.join(root, "content", "live-events"), {recursive: true});
  for (const file of ["visual-system.json", "meaning-visuals.json", "cta-lab.json"])
    await fs.copyFile(path.join(PROJECT_ROOT, "content", file), path.join(root, "content", file));
  if (plan) await fs.writeFile(path.join(root, "content", "live-events", "detail-gate-test.ru.json"), JSON.stringify(plan));
  return root;
}

test("preparation stops before paid voice until every frame is audited and built", async () => {
  let root = await sandbox(bare());
  let result = await liveEventPreflight(episode(), {root});
  assert.equal(result.ready, false);
  assert.equal(result.stage, LIVE_DETAILS_STAGE);
  assert.equal(result.briefPath, `review/detail-gate-test/${LIVE_DETAILS_BRIEF}`);
  assert.match(result.nextAgentAction, /Codex, Claude Code, Antigravity or any other/);
  assert.match(result.nextAgentAction, /live-event-check\.mjs detail-gate-test --lang ru/);
  let brief = await fs.readFile(path.join(root, result.briefPath), "utf8");
  assert.match(brief, /no detailAudit/);
  assert.match(brief, /content\/live-events\/detail-gate-test\.ru\.json/);

  const need = "object cup state spill: tea runs out on «уронил»";
  root = await sandbox(audit(episode(), bare(), {"hook#1": {fit: "missing", need}}));
  result = await liveEventPreflight(episode(), {root});
  assert.equal(result.stage, LIVE_DETAILS_STAGE);
  assert.deepEqual(result.missingDetails.map((item) => [item.ref, item.need]), [["hook#1", need]]);
  brief = await fs.readFile(path.join(root, result.briefPath), "utf8");
  assert.ok(brief.includes(`Build: ${need}`));

  assert.deepEqual(await liveEventPreflight(episode(), {root: await sandbox(audit(episode(), bare()))}), {required: true, ready: true});
  assert.deepEqual(await liveEventPreflight(episode("2026-12-06"), {root: await sandbox(bare())}), {required: false, ready: true}, "earlier episodes keep their look");
});

test("render refuses an active episode whose frames are not confirmed", async () => {
  const root = await sandbox(bare());
  await assert.rejects(assertLiveEventTrackReady(episode(), {root}), (error) => error.stage === LIVE_DETAILS_STAGE && /no detailAudit/.test(error.message));
  await assert.rejects(liveEventRenderProps({episode: episode(), cueTimeline: {}, frames: 10, root}), (error) => error.stage === LIVE_DETAILS_STAGE);
  const ready = await assertLiveEventTrackReady(episode(), {root: await sandbox(audit(episode(), bare()))});
  assert.equal(ready.detailAudit.auditedBy, "claude-code");
});
