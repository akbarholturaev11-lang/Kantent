import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import {
  LIVE_CANVAS_W, LIVE_STAGE_TYPES, compileLiveEvents, ctaEntryFor, findCue, headlineFit, iconRowLayout, liveEventActive, liveEventPolicy, normToken, planLiveSfx,
  stageStateAt, validateLiveEventSource,
} from "./live-event-plan.mjs";
import {lessonTextHash} from "./live-event-render.mjs";
import {readLanguages} from "./language-context.mjs";
import {liveEventSceneErrors} from "./live-event-scenes.mjs";
import {ILLUSTRATED_LAYOUT} from "./illustrated-layout.mjs";

const visual = JSON.parse(fs.readFileSync(new URL("../content/visual-system.json", import.meta.url)));
const policy = liveEventPolicy(visual);
const FPS = 30;

/** Small synthetic episode with imported-style word cues (no real voice needed). */
function fixture() {
  const episode = {
    id: "demo-episode", date: "2026-12-10", languageCode: "ru-RU", voiceTextHash: "hash-1",
    scenes: [
      {id: "hook", kind: "hook", narration: "На сумке нет красной ленты. 这是谁的包？"},
      {id: "next", kind: "example", narration: "И тут телефон начинает звонить."},
      {id: "cta", kind: "cta", narration: "Подпишитесь."},
    ],
  };
  const words = [["На", 0], ["сумке", 300], ["нет", 700], ["красной", 1000], ["ленты.", 1400], ["这是谁的包", 2200],
    ["И", 4000], ["тут", 4200], ["телефон", 4500], ["начинает", 5200], ["звонить.", 5800], ["Подпишитесь.", 7200]];
  const cueTimeline = {
    episodeId: episode.id, fps: FPS, voiceTextHash: "hash-1", audioSha256: "a".repeat(64),
    scenes: [{sceneId: "hook", startMs: 0, endMs: 3900}, {sceneId: "next", startMs: 3900, endMs: 7000}, {sceneId: "cta", startMs: 7000, endMs: 8000}],
    wordCues: words.map(([text, startMs]) => ({text, startMs, endMs: startMs + 250})),
  };
  const plan = {
    schemaVersion: 1, episodeId: episode.id, language: "ru-RU", lessonTextHash: lessonTextHash(episode),
    cover: {
      kicker: "На сумке нет ленты", title: "ЧЬЯ ЭТО СУМКА?", hanzi: ["这是谁的包？"],
      mood: "red", cast: {id: "panda", mood: "wrong"}, stage: {type: "object", kind: "bag", state: "missing-x"},
    },
    scenes: {
      hook: [
        {cue: "На", mood: "red", headline: "на сумке нет красной ленты", highlight: "нет", caption: false,
          stage: {type: "object", kind: "bag"}, steps: [{cue: "нет", set: {ribbon: "missing", state: "missing-x"}}]},
        {cue: "这是谁的包", mood: "dark", headline: "Чья это сумка?", stage: {type: "hanzi", text: "这是谁的包？"}},
      ],
      next: [
        {cue: "телефон", mood: "dark", headline: "И тут телефон начинает звонить", highlight: "звонить",
          stage: {type: "phone", call: true}, steps: [{cue: "звонить", set: {ring: true}, sfx: "ring"}]},
      ],
    },
    cta: [{copy: "Подпишитесь.", events: [{cue: "Подпишитесь", mood: "dark", headline: "Подпишитесь", stage: {type: "logo"}}]}],
  };
  return {episode, cueTimeline, plan};
}

/** Compile the way production does: bound to the current lesson narration hash. */
const compile = ({episode, cueTimeline, plan}) =>
  compileLiveEvents({episode, cueTimeline, plan, fps: FPS, policy, lessonTextHash: lessonTextHash(episode)});

test("cue search normalises case, ё and punctuation and respects occurrence", () => {
  const words = ["Дар", "китоб", "дар", "телефонат", "Ёлка!"].map((text) => ({text}));
  assert.equal(normToken("«Ёлка!»"), "елка");
  assert.deepEqual(findCue(words, "дар", 0, 2), {start: 2, end: 2});
  assert.deepEqual(findCue(words, "елка"), {start: 4, end: 4});
  assert.equal(findCue(words, "сумка"), null);
});

test("every event appears on its own word cue and headline words appear when spoken", () => {
  const {episode, cueTimeline, plan} = fixture();
  const compiled = compile({episode, cueTimeline, plan});
  const [hook, next] = compiled.scenes;
  assert.equal(hook.events[0].from, 0, "first event of a scene fills the scene from its start");
  assert.equal(hook.events[1].cueFrame, 66, "Hanzi event binds to its imported cue (2200 ms)");
  assert.equal(hook.events[1].from, 66 - policy.leadFrames);
  assert.equal(hook.events[0].steps[0].frame, 21 - policy.leadFrames, "the ribbon disappears on «нет»");
  const net = hook.events[0].headline.find((t) => t.text === "нет");
  assert.equal(net.highlight, true);
  assert.equal(net.frame, 21 - policy.leadFrames);
  assert.equal(next.events[0].steps[0].frame, 174 - policy.leadFrames, "the phone rings on «звонить»");
  assert.ok(compiled.sfx.some((s) => s.id === "ring"), "ringing step has its ring sound");
  assert.ok(compiled.coverage.maxHoldMs <= policy.maxEventHoldMs);
});

test("a frozen picture longer than the policy maximum is refused", () => {
  const {episode, cueTimeline, plan} = fixture();
  plan.scenes.hook = [plan.scenes.hook[0]];
  delete plan.scenes.hook[0].steps;
  assert.throws(() => compile({episode, cueTimeline, plan}), /unchanged for \d+ ms/);
});

test("track bound to another narration or missing a scene is refused before render", () => {
  const {episode, cueTimeline, plan} = fixture();
  assert.throws(() => compile({episode, cueTimeline, plan: {...plan, lessonTextHash: "other"}}), /different narration/);
  assert.throws(() => compile({episode, cueTimeline: {...cueTimeline, voiceTextHash: "other"}, plan}), /exact imported cue timeline/);
  const errors = validateLiveEventSource(episode, {...plan, scenes: {hook: plan.scenes.hook}}, policy);
  assert.ok(errors.some((e) => e.includes("scene next: no live events")));
  const badCue = structuredClone(plan);
  badCue.scenes.next[0].cue = "самолёт";
  assert.ok(validateLiveEventSource(episode, badCue, policy).some((e) => e.includes("is not in the narration order")));
});

test("product screens must be genuine captures and the cast is the HSK AI cast only", () => {
  const {episode, plan} = fixture();
  const fake = structuredClone(plan);
  fake.scenes.next[0].stage = {type: "screen", image: "lesson-art/fake.png", crop: {x: 0, y: 0, width: 10, height: 10, sourceWidth: 10}};
  assert.ok(validateLiveEventSource(episode, fake, policy).some((e) => e.includes("genuine capture")));
  const human = structuredClone(plan);
  human.scenes.next[0].cast = {id: "teacher"};
  assert.ok(validateLiveEventSource(episode, human, policy).some((e) => e.includes("HSK AI character")));
});

test("a word spoken just before a boundary belongs to the scene whose narration it opens", () => {
  const {episode, cueTimeline, plan} = fixture();
  cueTimeline.wordCues.find((w) => w.text === "И").startMs = 3700; // 200 ms before the boundary
  const compiled = compile({episode, cueTimeline, plan});
  const tokens = compiled.scenes[1].events[0].headline;
  assert.equal(tokens[0].text, "И");
  assert.ok(!compiled.scenes[0].events.flatMap((e) => e.caption).some((w) => w.text === "И"), "not duplicated in the previous scene");
});

test("stage state merges steps in time order", () => {
  const event = {from: 10, stage: {type: "object", kind: "bag"}, steps: [{frame: 20, set: {ribbon: "missing"}}, {frame: 30, set: {state: "missing-x"}}]};
  assert.deepEqual(stageStateAt(event, 25).props, {type: "object", kind: "bag", ribbon: "missing"});
  assert.equal(stageStateAt(event, 31).changed.state, 30);
});

test("sound effects keep their minimum spacing", () => {
  const scenes = [{events: [{from: 0, transition: "first", stage: {type: "object"}, steps: [{frame: 10, set: {state: "wrong"}, sfx: null}, {frame: 12, set: {state: "fixed"}, sfx: null}]}]}];
  assert.equal(planLiveSfx(scenes, policy).length, 1);
});

test("owner switch 2026-12-07: every episode from the effective date is live-event motion, earlier ones keep their look", () => {
  assert.equal(policy.enabled, true);
  assert.equal(policy.effectiveFromDate, "2026-12-07");
  assert.equal(policy.status, "owner-approved");
  assert.equal(liveEventActive({date: "2026-12-06"}, policy), false);
  assert.equal(liveEventActive({date: "2026-12-07"}, policy), true);
  assert.equal(liveEventActive({date: "2026-12-07", kind: "expert"}, policy), true, "all formats, expert included");
  assert.equal(liveEventActive({date: null, kind: "expert"}, policy), true, "unscheduled canonical expert episodes use live-event motion");
  assert.equal(liveEventActive({date: "2026-12-10"}, {...policy, enabled: false}), false);
  assert.equal(liveEventActive({date: "2026-12-10"}, {...policy, enabled: true, effectiveFromDate: "2026-12-11"}), false);
  assert.equal(liveEventActive({date: "2026-12-11"}, {...policy, enabled: true, effectiveFromDate: "2026-12-11"}), true);
});

test("authored tracks use known stage types and are bound to their episode", () => {
  const dir = new URL("../content/live-events/", import.meta.url);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  assert.ok(files.length >= 3);
  for (const file of files) {
    const plan = JSON.parse(fs.readFileSync(new URL(file, dir)));
    assert.equal(plan.schemaVersion, 1);
    assert.ok(file.startsWith(plan.episodeId + "."), file);
    assert.match(plan.lessonTextHash, /^[0-9a-f]{64}$/, `${file}: narration hash required`);
    const lang = file.match(/\.([a-z]{2})\.json$/u)?.[1];
    const spec = readLanguages().languages[lang];
    assert.ok(spec, `${file}: configured language required`);
    assert.equal(plan.language, spec.languageCode, `${file}: track language mismatch`);
    if (plan.episodeId.startsWith("expert-") || lang === "uz") {
      const episodeUrl = new URL(`../${spec.contentRoot}/episodes/${plan.episodeId}.json`, import.meta.url);
      const promoUrl = new URL(`../${spec.contentRoot}/promos/${plan.episodeId}.json`, import.meta.url);
      const source = JSON.parse(fs.readFileSync(fs.existsSync(episodeUrl) ? episodeUrl : promoUrl));
      const episode = source.scenes ? source : {...source, kind: "advertisement", scenes: source.beats};
      assert.equal(episode.languageCode, spec.languageCode, `${file}: source language mismatch`);
      assert.equal(plan.lessonTextHash, lessonTextHash(episode), `${file}: stale narration hash`);
      assert.deepEqual(validateLiveEventSource(episode, plan, policy, {ctaCopies: plan.cta?.map(entry => entry.copy)}), [], `${file}: invalid authored cues/stages`);
      if (lang === "uz") {
        const lexicon = JSON.parse(fs.readFileSync(new URL("../content/live-event-scenes.json", import.meta.url)));
        const result = liveEventSceneErrors(episode, plan, policy, {lexicon, lang});
        assert.deepEqual(result.errors, [], `${file}: authored scene gate errors`);
      }
    }
    assert.equal(plan.voiceTextHash, undefined, `${file}: tracks bind to the lesson narration, not one voice take`);
    if (plan.cover) assert.ok([...String(plan.cover.title ?? "")].length <= 24, `${file}: cover title fits 1 line`);
    for (const events of Object.values(plan.scenes)) for (const event of events) {
      assert.ok(LIVE_STAGE_TYPES[event.stage.type], `${file}: ${event.stage.type}`);
      for (const key of LIVE_STAGE_TYPES[event.stage.type]) assert.ok(event.stage[key] !== undefined, `${file}: ${event.cue} needs ${key}`);
      assert.ok(headlineFit(event.headline.split(/\s+/u).filter(Boolean), policy.layout), `${file}: headline "${event.headline}" fits the safe band`);
    }
  }
});

test("original live sound effects match their manifest", () => {
  const manifest = JSON.parse(fs.readFileSync(new URL("../public/sfx/live/manifest.json", import.meta.url)));
  for (const [file, hash] of Object.entries(manifest.files)) {
    const bytes = fs.readFileSync(new URL("../public/sfx/live/" + file, import.meta.url));
    assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), hash, file);
  }
  for (const effect of Object.values(policy.sound.effects))
    assert.ok(fs.existsSync(new URL("../public/" + effect.file, import.meta.url)), effect.file);
});

test("owner condition 2026-12-07: every live-event box stays inside the platform safe band", () => {
  const L = policy.layout;
  const {safeTopPx, safeBottomPx} = ILLUSTRATED_LAYOUT;
  const {safeLeftPx, safeRightPx} = visual.expertPresentation;
  const captionBlock = L.captionLinesMax * L.captionFontPx * 1.2;
  assert.ok(L.logoTopPx >= safeTopPx, "logo below the top platform bar");
  assert.ok(L.headlineTopPx >= L.logoTopPx + L.logoSizePx, "headline below the logo");
  assert.ok(L.headlineTopPx + L.headlineMaxLines * L.headlineFontPx * L.headlineLineHeight <= L.stageTopPx, "full-size headline ends above the stage");
  assert.ok(L.stageBottomPx <= safeBottomPx && L.stageWithCastBottomPx <= L.castBottomPx - L.castHeightPx, "stage above the cast and the bottom bar");
  assert.ok(L.captionTopPx + captionBlock <= safeBottomPx, "caption above the bottom bar");
  assert.ok(L.captionWithCastTopPx + captionBlock <= L.castBottomPx - L.castWithCaptionHeightPx, "caption above the cast");
  assert.ok(L.castBottomPx <= safeBottomPx, "cast feet above the bottom bar");
  assert.ok(L.stageLeftPx >= safeLeftPx && L.stageRightPx >= safeRightPx, "stage, headline and cast clear of the side buttons");
  assert.ok(Math.min(L.headlineMaxWidthPx, LIVE_CANVAS_W - L.stageLeftPx - L.stageRightPx) <= LIVE_CANVAS_W - safeLeftPx - safeRightPx);
});

test("a headline shrinks to fit its lines above the stage and a headline that cannot fit is refused", () => {
  const L = policy.layout;
  assert.equal(headlineFit(["Чья", "это", "сумка?"], L).size, L.headlineFontPx);
  const long = "И тут телефон внутри чужой сумки начинает звонить".split(" ");
  const fit = headlineFit(long, L);
  assert.ok(fit.size < L.headlineFontPx && fit.lines <= L.headlineMaxLines);
  assert.equal(headlineFit(Array(40).fill("Длинноесловосообщение"), L), null);
  const {episode, plan} = fixture();
  const bad = structuredClone(plan);
  bad.scenes.hook[1].headline = Array(30).fill("сумка").join(" ");
  assert.ok(validateLiveEventSource(episode, bad, policy).some((e) => e.includes("too long to fit")));
});

test("owner rule 2026-12-07: the CTA is part of the video and is compiled from its own live events", () => {
  const {episode, cueTimeline, plan} = fixture();
  const compiled = compile({episode, cueTimeline, plan});
  const cta = compiled.scenes.at(-1);
  assert.equal(cta.cta, true);
  assert.equal(cta.events[0].cueFrame, 216, "the CTA event starts on its spoken word (7200 ms)");
  const missing = structuredClone(plan);
  delete missing.cta;
  assert.ok(validateLiveEventSource(episode, missing, policy).some((e) => e.includes("CTA «Подпишитесь.»: no live events")));
  assert.throws(() => compile({episode, cueTimeline, plan: missing}), /no live events/);
  const other = validateLiveEventSource(episode, plan, policy, {ctaCopies: ["Подпишитесь.", "Спроси у ИИ."]});
  assert.ok(other.some((e) => e.includes("Спроси у ИИ")), "every platform ending needs its own events");
  assert.equal(ctaEntryFor(plan, "подпишитесь").copy, "Подпишитесь.", "copy match ignores case and punctuation");
  assert.equal(normToken("Учи́шь"), "учишь", "combining acute stress marks are ignored when matching cues");
});

test("owner cover rule: every active format (lesson, series-part, advertisement, expert) validates 1-line hook cover", () => {
  const {episode, plan} = fixture();
  for (const kind of ["lesson", "series-part", "advertisement", "expert"]) {
    const typed = kind === "expert"
      ? {...episode, date: null, kind, scenes: episode.scenes.slice(0, 2)}
      : kind === "series-part"
        ? {...episode, kind, endingPolicy: "no-cta", scenes: episode.scenes.slice(0, 2)}
        : {...episode, kind};
    const typedPlan = kind === "advertisement"
      ? {...plan, cover: {title: "РЕПЕТИЦИЯ!", stage: {type: "object", kind: "cup"}}}
      : plan;
    assert.deepEqual(validateLiveEventSource(typed, typedPlan, policy), [], kind);
    const missing = structuredClone(typedPlan);
    delete missing.cover;
    assert.ok(validateLiveEventSource(typed, missing, policy).some((e) => e.includes("cover:")), `${kind} requires cover`);
    const tooLong = structuredClone(typedPlan);
    tooLong.cover.title = "Слишком длинный заголовок в две строки";
    assert.ok(validateLiveEventSource(typed, tooLong, policy).some((e) => e.includes("<= 24 chars")), `${kind} enforces 1-line title`);
  }
});

 test("scoped UI screens cannot cross languages or treat shared logos as app captures", () => {
  const {episode, plan} = fixture();
  const next = plan.scenes.next[0];
  const crop = {x: 0, y: 0, width: 10, height: 10, sourceWidth: 10};
  next.stage = {type: "screen", image: "promo-captures/ru/dictionary.png", crop};
  assert.deepEqual(validateLiveEventSource(episode, plan, policy), []);
  next.stage.image = "promo-captures/uz/dictionary.png";
  assert.ok(validateLiveEventSource(episode, plan, policy).some(e => /UI capture language mismatch/.test(e)));
  next.stage.image = "promo-captures/shared/hsk-ai-logo-1024.png";
  assert.ok(validateLiveEventSource(episode, plan, policy).some(e => /Shared brand artwork/.test(e)));
  next.stage.image = "promo-captures/ru/dictionary.png";
  next.steps[0].set.image = "promo-captures/tg/dictionary.png";
  assert.ok(validateLiveEventSource(episode, plan, policy).some(e => /step: UI capture language mismatch/.test(e)));
  delete next.steps[0].set.image;
  plan.cover.stage = {type: "phone", screen: "promo-captures/uz/dictionary.png"};
  assert.ok(validateLiveEventSource(episode, plan, policy).some(e => /cover: UI capture language mismatch/.test(e)));
});

test("joined 2-word opening span starting <=400ms before scene start moves cleanly to that scene", () => {
  const {episode, cueTimeline, plan} = fixture();
  const ep = structuredClone(episode);
  const ct = structuredClone(cueTimeline);
  const pl = structuredClone(plan);
  ep.scenes[1].narration = "HSK AI показывает ответ.";
  pl.scenes.next[0].cue = "HSK";
  pl.scenes.next[0].steps[0].cue = "ответ";
  ct.wordCues = [
    ...ct.wordCues.filter((w) => w.startMs < ct.scenes[1].startMs),
    {text: "HSK", startMs: ct.scenes[1].startMs - 30, endMs: ct.scenes[1].startMs + 250},
    {text: "AI", startMs: ct.scenes[1].startMs - 30, endMs: ct.scenes[1].startMs + 250},
    {text: "показывает", startMs: ct.scenes[1].startMs + 250, endMs: ct.scenes[1].startMs + 900},
    {text: "ответ", startMs: ct.scenes[1].startMs + 900, endMs: ct.scenes[1].endMs - 100},
    ...ct.wordCues.filter((w) => w.startMs >= ct.scenes[2].startMs),
  ];
  pl.lessonTextHash = lessonTextHash(ep);
  const compiled = compile({episode: ep, cueTimeline: ct, plan: pl});
  assert.equal(compiled.scenes[1].events.length, 1);
  assert.equal(compiled.scenes[1].events[0].cueFrame, Math.round((ct.scenes[1].startMs - 30) * 30 / 1000));
});

test("two cup labels have separate columns within the action-safe band", () => {
  const track = JSON.parse(fs.readFileSync(new URL("../content/editorial/tracks/mei-vs-bu-breakfast-20261214.ru.instagram.json", import.meta.url)));
  const items = track.scenes.hook[0].steps[0].set.items;
  const width = LIVE_CANVAS_W - policy.layout.stageLeftPx - policy.layout.stageRightPx;
  const {size, column, gap, font} = iconRowLayout(items, width);
  assert.equal(items.length, 2);
  assert.equal(size, 230);
  assert.ok(column > size && 2 * column + gap <= width);
  for (const {label} of items) assert.ok([...label].length * .62 * font <= column);
  const short = iconRowLayout([{label: "вчера"}, {label: "школа"}], width);
  assert.equal(short.column, size);
  assert.equal(short.font, 40);
  assert.ok(iconRowLayout(items, 490).height > short.height, "narrow rows allow wrapping");
});
