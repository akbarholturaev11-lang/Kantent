import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  LIVE_SCENES_BRIEF, LIVE_SCENES_STAGE, conceptsIn, contentKey, liveEventSceneErrors, liveEventScenesBrief,
  loadSceneLexicon, recentLiveEventTracks, sceneGateApplies, showsConcept, trackEvents, undrawableDetails,
} from "./live-event-scenes.mjs";
import {LIVE_POLICY, assertLiveEventTrackReady, lessonTextHash, liveEventPreflight, liveEventRenderProps} from "./live-event-render.mjs";
import {LIVE_SCENE_ITEMS, LIVE_SCENE_PLACES, LIVE_SCENE_SLOTS, LIVE_STAGE_TYPES} from "./live-event-plan.mjs";
import {PROJECT_ROOT} from "./lib.mjs";
import {getPlatformCtaStatus} from "./platform-cta.mjs";

const GATE = LIVE_POLICY.sceneGate;
const lexicon = await loadSceneLexicon(PROJECT_ROOT);
const fixtures = JSON.parse(await fs.readFile(path.join(PROJECT_ROOT, "scripts", "fixtures", "live-event-scenes-20261208.json"), "utf8"));
const fixture = (id, lang = "ru") => fixtures.cases.find((item) => item.id === id && item.lang === lang);
const cafe = fixture("duibuqi-meiguanxi-cafe-20261207");
const asRecent = (item) => ({episodeId: item.id, date: item.episode.date, plan: item.plan});
const run = (item, recent = []) => liveEventSceneErrors(item.episode, item.plan, LIVE_POLICY, {lexicon, lang: item.lang, recentTracks: recent.map(asRecent)});
const has = (errors, pattern) => errors.some((error) => pattern.test(error));
const neededConcepts = (result) => [...new Set(result.needs.map((need) => need.concept))].sort();

test("the canonical policy defines the computed gate (no self-audit)", () => {
  assert.equal(GATE.status, "owner-rule-2026-12-08");
  assert.equal(GATE.lexicon, "content/live-event-scenes.json");
  assert.ok(GATE.maxTextShare > 0 && GATE.maxTextShare < 1);
  assert.ok(GATE.maxSharedShare > 0 && GATE.maxSharedShare < 1);
  for (const type of [...GATE.textStages, ...GATE.sharedStages]) assert.ok(Object.hasOwn(LIVE_STAGE_TYPES, type), type);
  assert.equal(LIVE_POLICY.detailGate, undefined, "the rubber-stamped detailAudit gate is gone");
});

test("real defect: the Dec 9 taxi video (Antigravity) is stopped with numbers", () => {
  const taxi = fixture("shenme-vs-zenme-taxi-20261209");
  const {errors, metrics} = run(taxi, [cafe]);
  assert.deepEqual([metrics.textEvents, metrics.storyEvents], [5, 5]);
  assert.ok(has(errors, /^5 of 5 story events \(100%\) are text frames/));
  assert.deepEqual(neededConcepts(run(taxi)), ["button", "station", "taxi"], "taxi, driver, station and button are never drawn");
  assert.ok(has(errors, /practice#2 shows the same hanzi as answer#1 \(这是什么\)/), "a near-duplicate card (other pinyin) is still the same picture");
  assert.ok(has(errors, /cta1#1 shows Hanzi that are not in this lesson \(谢不客气对起没关系\)/), "the CTA copied the cafe video's tiles");
  assert.ok(has(errors, /cta1#1 shows monkey, who is not in this video's story \(panda\)/), "and its monkey");
  assert.ok(has(errors, /^8 of 12 frames \(67%\) repeat duibuqi-meiguanxi-cafe-20261207/));
  const tg = run(fixture("shenme-vs-zenme-taxi-20261209", "tg"));
  assert.ok(has(tg.errors, /hook#1 says «ронанда»/), "the Tajik narration names the driver too");
  assert.deepEqual(neededConcepts(tg), ["button", "station", "taxi"]);
});

test("real defect: the Dec 11 cafe-order video shows no cash desk, tea or cup", () => {
  const {errors, metrics} = run(fixture("xiang-vs-yao-order-20261211"), [cafe]);
  assert.deepEqual([metrics.textEvents, metrics.storyEvents], [4, 4]);
  assert.ok(has(errors, /hook#1 says «кассе»/));
  assert.ok(has(errors, /answer#1 says «чаю»/));
  assert.ok(has(errors, /practice#1 says «бариста», «стакан»/));
  assert.ok(has(errors, /cta1#5 shows Hanzi that are not in this lesson/));
});

test("real defect: the Dec 10 ad shows a Chinese menu as a text card and copies the Dec 8 CTA tiles", () => {
  const {errors} = run(fixture("dictionary-search-menu-20261210"));
  assert.ok(has(errors, /opening#1 says «меню»/));
  assert.ok(has(errors, /cta1#1 shows Hanzi that are not in this lesson \(鸟哭亮过\)/));
  assert.ok(!has(errors, /product-rows#1 shows the same screen/), "one genuine capture with a ring on a different element is a different picture");
});

test("real defect: the handwriting Expert video never draws the notebook or the phone it talks about", () => {
  const {errors, metrics} = run(fixture("expert-handwriting-priority"));
  assert.deepEqual([metrics.textEvents, metrics.storyEvents], [6, 7]);
  assert.ok(has(errors, /^6 of 7 story events \(86%\) are text frames/));
  assert.deepEqual(neededConcepts(run(fixture("expert-handwriting-priority"))), ["device", "notebook"]);
});

test("the owner-liked Dec 7 cafe video passes the text-share, scenario and CTA checks", () => {
  const {errors, needs, metrics} = run(cafe);
  assert.deepEqual([metrics.textEvents, metrics.storyEvents], [5, 11]);
  assert.deepEqual(needs, []);
  // Its one finding is real: the monkey's 对不起 bubble is shown twice, unchanged.
  assert.deepEqual(errors, [errors.find((error) => /^practice#2 shows the same chat as hook#2/.test(error))]);
});

const TIKTOK = getPlatformCtaStatus(JSON.parse(await fs.readFile(path.join(PROJECT_ROOT, "content", "cta-lab.json"), "utf8")), "tiktok").copy;

// A small RU lesson about a taxi, to show the gate is satisfiable and how adjacency works.
const taxiEpisode = (date = "2026-12-20") => ({
  id: "scene-gate-test", date, languageCode: "ru-RU", voiceTextHash: "v", audioSrc: "none.mp3", motionDesignStyle: "explain-actions-v1",
  scenes: [
    {id: "hook", kind: "hook", narration: "Ты садишься в такси и говоришь 这是什么. Таксист молчит.",
      motionBeats: [{id: "a", localFrame: 0, visual: {hanzi: "什么", pinyin: "", meaning: "что", illustration: {layout: "board", images: ["x"]}}}]},
    {id: "answer", kind: "answer", narration: "Правильно 怎么走 — как доехать до вокзала."},
    {id: "cta", kind: "cta", narration: "Подпишитесь."},
  ],
});
const taxiScene = (extra = {}) => ({type: "scene", place: "taxi", actors: [{id: "rabbit", slot: "driver"}, {id: "panda", slot: "passenger"}],
  says: [{by: "passenger", text: "这是什么？"}], count: 0, ...extra});
const goodPlan = (ep) => ({schemaVersion: 1, episodeId: ep.id, language: ep.languageCode, lessonTextHash: lessonTextHash(ep),
  cover: {kicker: "Такси", title: "КАК ДОЕХАТЬ?", mood: "red", cast: {id: "panda", mood: "wrong"}, stage: {type: "object", kind: "car"}},
  scenes: {
    hook: [
      {cue: "Ты", mood: "dark", headline: "садишься в такси", stage: taxiScene(), steps: [{cue: "这是什么", set: {count: 1}}]},
      {cue: "Таксист", mood: "red", headline: "таксист молчит", stage: {type: "hanzi", text: "这是什么", pinyin: "zhè shì shénme"}},
    ],
    answer: [
      {cue: "Правильно", mood: "green", headline: "怎么走", stage: {type: "hanzi", text: "怎么走", pinyin: "zěnme zǒu"}},
      {cue: "как", mood: "green", headline: "до вокзала", stage: {type: "scene", place: "station", actors: [{id: "panda", slot: "left"}], items: ["sign"]}},
    ],
  },
  cta: [{copy: "Подпишитесь.", events: [{cue: "Подпишитесь", mood: "dark", headline: "HSK AI", stage: {type: "logo", tiles: ["怎", "么", "走"]}, cast: {id: "panda", mood: "proud"}}]},
    {copy: TIKTOK, events: [{cue: TIKTOK.split(/\s+/u)[0].replace(/[^\p{L}\p{N}]/gu, ""), mood: "dark", headline: "HSK AI", stage: {type: "progress", label: "怎么走", items: ["怎么走"]}}]}]});
const runPlan = (ep, plan, recent = []) => liveEventSceneErrors(ep, plan, LIVE_POLICY, {lexicon, lang: "ru", recentTracks: recent});

test("a track that draws its own scenario passes; adjacency is per narration scene", () => {
  const ep = taxiEpisode();
  assert.deepEqual(runPlan(ep, goodPlan(ep)).errors, [], "taxi drawn next to «Таксист», station at «вокзала», CTA uses 怎么走 and panda");
  const plan = goodPlan(ep);
  plan.scenes.hook[0].stage = {type: "object", kind: "car"};
  const result = runPlan(ep, plan);
  assert.ok(has(result.errors, /hook#1 says «такси»/) && has(result.errors, /hook#2 says «таксист»/), "a car icon is not the taxi with its driver");
  assert.deepEqual(result.needs.map((need) => need.ref), ["hook#1", "hook#2"]);
  const moved = goodPlan(ep);
  moved.scenes.answer[1].stage = {type: "hanzi", text: "车站"};
  assert.ok(has(runPlan(ep, moved).errors, /answer#2 says «вокзала»/), "a station drawn in another scene does not count");
});

test("things added on a later word count, decoration does not make a new picture", () => {
  const button = lexicon.concepts.find((concept) => concept.id === "button");
  assert.ok(!showsConcept({stage: taxiScene()}, button));
  assert.ok(showsConcept({stage: taxiScene(), steps: [{cue: "x", set: {items: ["button"]}}]}, button));
  const card = (pinyin, mood) => ({stage: {type: "hanzi", text: "这是什么？", pinyin}, steps: [{cue: "x", set: {mood}}]});
  assert.equal(contentKey(card("zhè shì shénme", "red")), contentKey(card("zhèshì shénme?", "green")));
  assert.notEqual(contentKey({stage: taxiScene()}), contentKey({stage: taxiScene({says: [{by: "driver", text: "去哪儿？"}]})}));
  assert.notEqual(contentKey({stage: {type: "link", left: {hanzi: "谢谢"}, right: {hanzi: "不客气"}}}),
    contentKey({stage: {type: "link", left: {hanzi: "对不起"}, right: {hanzi: "没关系"}}}));
});

test("narration words are matched by stem or whole word, in Russian and Tajik", () => {
  const ids = (text, lang) => conceptsIn(text, lexicon, lang).map((item) => item.concept.id);
  assert.deepEqual(ids("Водитель нажал кнопку у вокзала.", "ru"), ["taxi", "station", "button"]);
  assert.deepEqual(ids("Стакан воды, пожалуйста.", "ru"), ["drink"]);
  assert.deepEqual(ids("Воздух и водопад", "ru"), [], "«вода» is a whole word, not a stem");
  assert.deepEqual(ids("Ронанда тугмаро пахш кард.", "tg"), ["taxi", "button"]);
  assert.deepEqual(ids("Ёлка в магазине", "ru"), ["shop"]);
});

test("every shared lexicon concept has RU/TG/UZ words; UZ-only dictionary has UZ words and all visuals are drawable", () => {
  const ids = new Set();
  for (const concept of lexicon.concepts) {
    assert.ok(!ids.has(concept.id), `duplicate concept ${concept.id}`);
    ids.add(concept.id);
    for (const lang of concept.id === "uz-dictionary" ? ["uz"] : ["ru", "tg", "uz"]) assert.ok((concept.stems?.[lang]?.length ?? 0) + (concept.words?.[lang]?.length ?? 0) > 0, `${concept.id} has no ${lang} words`);
    for (const pattern of concept.show) {
      assert.ok(Object.hasOwn(LIVE_STAGE_TYPES, pattern.type), `${concept.id}: stage type ${pattern.type}`);
      if (pattern.type !== "scene") { assert.deepEqual(undrawableDetails(pattern), [], `${concept.id}: ${JSON.stringify(pattern)}`); continue; }
      const places = pattern.place ? [pattern.place] : LIVE_SCENE_PLACES.filter((place) => LIVE_SCENE_ITEMS[place].includes(pattern.items));
      assert.ok(places.length, `${concept.id}: no scene place can draw ${JSON.stringify(pattern)}`);
      for (const place of places) assert.deepEqual(undrawableDetails({...pattern, place}), [], `${concept.id}: ${place}`);
    }
  }
  for (const place of LIVE_SCENE_PLACES) assert.ok(LIVE_SCENE_SLOTS[place]?.length && LIVE_SCENE_ITEMS[place], place);
  assert.deepEqual(undrawableDetails({type: "scene", place: "airport"}), ["scene place «airport»"]);
  assert.deepEqual(undrawableDetails({type: "scene", place: "desk"}, [{set: {items: ["menu"]}}]), ["«menu» in scene place «desk»"]);
});

test("the gate applies from its date, to undated Expert videos, and not to exempt scheduled ones", () => {
  assert.equal(sceneGateApplies({id: "a-20261208", date: "2026-12-08"}, LIVE_POLICY), false);
  assert.equal(sceneGateApplies({id: "a-20261209", date: GATE.effectiveFromDate}, LIVE_POLICY), true);
  assert.equal(sceneGateApplies({id: "expert-x", date: null}, LIVE_POLICY), true);
  for (const {episodeId} of GATE.exempt) assert.equal(sceneGateApplies({id: episodeId, date: "2026-12-12"}, LIVE_POLICY), false);
  for (const {episodeId} of GATE.exempt) assert.equal(sceneGateApplies({id: episodeId, date: "2026-12-12", languageCode: "uz-UZ"}, LIVE_POLICY), true);
  assert.deepEqual(conceptsIn("Vokzalda telefon aloqasi uzildi, poyezd ketdi", lexicon, "uz").map(x => x.concept.id), ["station", "train", "device", "call"]);
  const {sceneGate, ...withoutGate} = LIVE_POLICY;
  assert.ok(sceneGate);
  assert.deepEqual(liveEventSceneErrors(taxiEpisode(), {}, withoutGate, {lexicon, lang: "ru"}).errors, [], "no canonical policy → no guessed limits");
});

test("recent tracks: same language, older dates, newest first", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scene-recent-"));
  const dir = path.join(root, "content", "live-events");
  await fs.mkdir(dir, {recursive: true});
  for (const name of ["a-20261201.ru.json", "b-20261205.ru.json", "c-20261230.ru.json", "b-20261205.tg.json", "expert-x.ru.json"])
    await fs.writeFile(path.join(dir, name), "{}");
  const ids = async (episode, limit = 6) => (await recentLiveEventTracks(episode, {root, language: "ru", limit})).map((item) => item.episodeId);
  assert.deepEqual(await ids({id: "z-20261210", date: "2026-12-10"}), ["b-20261205", "a-20261201"]);
  assert.deepEqual(await ids({id: "z-20261210", date: "2026-12-10"}, 1), ["b-20261205"]);
  assert.deepEqual(await ids({id: "expert-y", date: null}), ["c-20261230", "b-20261205", "a-20261201"]);
});

test("the brief gives the numbers, the visuals to draw and the command that must pass", () => {
  const taxi = fixture("shenme-vs-zenme-taxi-20261209");
  const result = run(taxi);
  const brief = liveEventScenesBrief(taxi.episode, taxi.plan, result, {lang: "ru", trackFile: "content/live-events/x.ru.json", policy: LIVE_POLICY});
  assert.match(brief, /Story events: 5; text frames: 5 \(100%, limit 50%\)/);
  assert.match(brief, /\*\*hook#1\*\* says «таксист» \(now hanzi\): show `\{"type":"scene","place":"taxi"\}`/);
  assert.match(brief, /node scripts\/live-event-check\.mjs shenme-vs-zenme-taxi-20261209 --lang ru/);
  assert.match(brief, /taxi \(button, sign, station\)/);
  assert.doesNotMatch(brief, /detailAudit|fit: exact/);
  assert.equal(trackEvents(taxi.episode, taxi.plan).filter((event) => !event.cta).length, 5);
});

async function sandbox(ep, plan) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scene-gate-"));
  await fs.mkdir(path.join(root, "content", "live-events"), {recursive: true});
  for (const file of ["visual-system.json", "meaning-visuals.json", "cta-lab.json", "live-event-scenes.json"])
    await fs.copyFile(path.join(PROJECT_ROOT, "content", file), path.join(root, "content", file));
  await fs.writeFile(path.join(root, "content", "live-events", `${ep.id}.ru.json`), JSON.stringify(plan));
  return root;
}
const textCards = (ep) => {
  const plan = goodPlan(ep);
  plan.scenes.hook[0].stage = {type: "hanzi", text: "什么"};
  plan.scenes.answer[1].stage = {type: "hanzi", text: "到"};
  return plan;
};

test("preparation stops before paid voice and render refuses the track until the scenes are drawn", async () => {
  const ep = taxiEpisode();
  const root = await sandbox(ep, textCards(ep));
  const result = await liveEventPreflight(ep, {root});
  assert.equal(result.ready, false);
  assert.equal(result.stage, LIVE_SCENES_STAGE);
  assert.equal(result.briefPath, `review/scene-gate-test/${LIVE_SCENES_BRIEF}`);
  assert.match(result.nextAgentAction, /live-event-check\.mjs scene-gate-test --lang ru/);
  assert.deepEqual([...new Set(result.missingScenes.map((need) => need.concept))].sort(), ["station", "taxi"]);
  const brief = await fs.readFile(path.join(root, result.briefPath), "utf8");
  assert.match(brief, /4 of 4 story events \(100%\) are text frames/);
  await assert.rejects(assertLiveEventTrackReady(ep, {root}), (error) => error.stage === LIVE_SCENES_STAGE && /text frames/.test(error.message));
  await assert.rejects(liveEventRenderProps({episode: ep, cueTimeline: {}, frames: 10, root}), (error) => error.stage === LIVE_SCENES_STAGE);

  const fixed = await sandbox(ep, goodPlan(ep));
  assert.deepEqual(await liveEventPreflight(ep, {root: fixed}), {required: true, ready: true});
  assert.ok(await assertLiveEventTrackReady(ep, {root: fixed}));
  const before = taxiEpisode("2026-12-08");
  assert.deepEqual(await liveEventPreflight(before, {root: await sandbox(before, textCards(before))}), {required: true, ready: true},
    "videos dated before the rule keep the earlier checks");
});
