import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hash, read, root } from "./studio/base.mjs";
import {
  decide,
  followUp,
  leads,
  missedPosts,
  readPosts,
  scriptResults,
  standing,
  weigh,
} from "./studio/results.mjs";
import {
  advice,
  freezeScenarioWeek,
  nextTest,
  planScenarioWeek,
  readEvidence,
  readScenarioPolicy,
  rehearse,
  scenarioBrief,
  scenarioErrors,
  scenarioPreflight,
  sketch,
  speak,
  validateScenarioWeeks,
} from "./studio/scenario.mjs";
import {
  checkTimelines,
  collectTimelines,
  readTimelines,
} from "./studio/timelines.mjs";
import { sceneOf, traitsOf } from "./studio/traits.mjs";

const policy = readScenarioPolicy();
const lexicon = read("content/studio/action-lexicon.json");
const homes = {
  ru: "content",
  tg: "content/locales/tg",
  uz: "content/locales/uz",
};
const episode = (id, language) =>
  read(`${homes[language]}/episodes/${id}.json`);
const account = "a".repeat(24);
const script = (id, text, extra = {}) => ({
  id,
  date: "2026-12-01",
  scenes: [{ id: "hook", kind: "hook", narration: text }],
  ...extra,
});
const T0 = Date.parse("2026-12-01T13:00:00Z");
const seen = (n, views, hours = 72, more = {}) => {
  const published = T0 + n * 864e5;
  const at = new Date(published + hours * 36e5).toISOString();
  return {
    platform: "instagram",
    accountId: account,
    accountUsername: "x",
    platformPostId: "post" + String(n).padStart(4, "0"),
    publishedAt: new Date(published).toISOString(),
    observedAt: at,
    collectedAt: at,
    window: "lifetime",
    source: { syncStatus: "synced" },
    metrics: { views, saves: 1, shares: 0, comments: 0, durationSeconds: 25 },
    ...more,
  };
};
const asOf = "2027-01-20T00:00:00Z";

test("a script is read by what is seen and said, equally in three languages", () => {
  const of = (text, language) => traitsOf(script("x", text), language, lexicon);
  assert.equal(of("Панда бежит в кафе!", "ru").opening, "action");
  assert.equal(of("Панда ба қаҳвахона медавад!", "tg").opening, "action");
  assert.equal(of("Panda kafega yuguradi!", "uz").opening, "action");
  assert.equal(of("Панда кричит: 给我钱!", "ru").opening, "line");
  assert.equal(of("Как попросить чай: 想 или 要?", "ru").opening, "question");
  // Things and mere existence are not actions.
  for (const [text, language] of [
    ["На столе есть чай и кофе.", "ru"],
    ["Рӯи миз чой ҳаст.", "tg"],
    ["Stolda choy bor.", "uz"],
  ])
    assert.deepEqual(sceneOf(text, language, lexicon).verbs, []);
  const depth = ["ru", "tg", "uz"].map(
    (l) => Object.values(lexicon.actions).filter((v) => v[l]?.length).length,
  );
  assert.ok(Math.max(...depth) - Math.min(...depth) <= 1, String(depth));
});

test("posts are read once at one age, and only with what was known then", () => {
  const rows = [
    seen(0, 90, 30),
    seen(0, 100, 70),
    seen(0, 130, 95),
    seen(0, 900, 400),
    seen(1, 50, 72, { source: { syncStatus: "pending" } }),
  ];
  const posts = readPosts(rows, { reading: policy.reading, asOf });
  assert.deepEqual(
    posts.map((p) => p.metrics.views),
    [100],
  );
  assert.deepEqual(
    readPosts(rows, { reading: policy.reading, asOf: "2026-12-02T00:00:00Z" }),
    [],
  );
  // A daily total only fills a gap and brings no invented first-seconds number.
  const daily = (n) => ({
    ...seen(n, 0),
    collectedAt: "2027-01-01T00:00:00Z",
    days: [
      {
        date: new Date(T0 + (n + 2) * 864e5).toISOString().slice(0, 10),
        views: 5,
      },
      {
        date: new Date(T0 + (n + 3) * 864e5).toISOString().slice(0, 10),
        views: 7,
      },
    ],
  });
  const filled = readPosts(rows, {
    reading: policy.reading,
    asOf,
    timelines: [daily(0), daily(1)],
  });
  assert.deepEqual(
    filled.map((p) => [p.metrics.views, p.metrics.skipRatePercent]),
    [
      [100, null],
      [7, null],
    ],
  );
});

test("a result is the share of neighbours on the same account, not a raw number", () => {
  const posts = readPosts(
    [10, 20, 30, 40, 500].map((v, n) => seen(n, v * 10)),
    { reading: policy.reading, asOf },
  );
  assert.equal(standing(posts[2], "views", posts, policy.neighbours), 0.5);
  assert.equal(standing(posts[4], "views", posts, policy.neighbours), 1);
  assert.equal(
    standing(posts[2], "skipRatePercent", posts, policy.neighbours),
    null,
  );
  const quiet = readPosts(
    [1, 2, 3, 4, 5].map((v, n) => seen(n, v)),
    { reading: policy.reading, asOf },
  );
  assert.equal(standing(quiet[4], "views", quiet, policy.neighbours), null);
});

test("only the exact published words count, and platforms do not multiply a script", () => {
  const source = script("one", "Панда бежит!");
  const receipt = (platform, sourceHash) => ({
    content: { id: "one", type: "lesson", language: "ru", sourceHash },
    platform,
    accountId: account,
    accountUsername: "x",
    zernioPostId: "z-" + platform,
    platformPostId: "post0002",
    status: "published",
    publishedAt: seen(2, 0).publishedAt,
    videoSha256: "b".repeat(64),
    approvedVideoSha256: "b".repeat(64),
    approvedAt: "2026-12-01T00:00:00Z",
    verifiedAt: "2026-12-04T00:00:00Z",
    source: { provider: "Zernio", endpoint: "x" },
  });
  const run = (sourceHash) =>
    scriptResults({
      observations: ["instagram", "tiktok"].flatMap((platform) =>
        [100, 200, 300, 400, 500].map((v, n) => seen(n, v, 72, { platform })),
      ),
      publications: ["instagram", "tiktok"].map((p) => receipt(p, sourceHash)),
      sourceOf: () => source,
      traits: (s, l) => traitsOf(s, l, lexicon),
      policy,
      goals: { lesson: { primaryMetric: "commentsPer1000Views" } },
      asOf,
    });
  const good = run(hash(source));
  assert.equal(good.scripts.length, 1);
  assert.equal(good.scripts[0].score.views, 0.5);
  const changed = run("c".repeat(64));
  assert.equal(changed.scripts.length, 0);
  assert.equal(changed.skipped.changedSource, 2);
});

const rows = (withIt, without) => [
  ...withIt.map((value) => ({ type: "lesson", has: true, value })),
  ...without.map((value) => ({ type: "lesson", has: false, value })),
];
test("a lead needs several videos, distance, little luck and no single hero", () => {
  const rule = policy.signal;
  const judge = (r, questions = 1) =>
    decide(
      Array.from({ length: questions }, (_, i) => ({
        trait: "t" + i,
        metric: "views",
        ...weigh(r, rule),
      })),
      rule,
    )[0];
  const strong = rows(
    [0.9, 0.85, 0.8, 0.95, 0.9, 0.88],
    [0.1, 0.2, 0.15, 0.3, 0.2, 0.1],
  );
  assert.equal(judge(strong).verdict, "more");
  assert.deepEqual(judge(strong), judge(strong));
  assert.equal(judge(rows([0.9, 0.9], [0.1, 0.1])).verdict, "untested");
  assert.equal(
    judge(rows([0.5, 0.4, 0.6, 0.5], [0.5, 0.6, 0.4, 0.5])).verdict,
    "unclear",
  );
  // The same evidence is worth less when it answers one of many questions.
  const fair = rows([0.8, 0.7, 0.9, 0.6], [0.3, 0.4, 0.2, 0.5]);
  assert.equal(judge(fair).verdict, "more");
  assert.equal(judge(fair, 12).verdict, "unclear");
  // Lessons are compared with lessons, so a strong type cannot fake a lead.
  const types = [
    ...[0.9, 0.8, 0.85].map((value) => ({ type: "lesson", has: true, value })),
    ...[0.1, 0.2, 0.15].map((value) => ({
      type: "series-part",
      has: false,
      value,
    })),
  ];
  assert.equal(weigh(types, rule).verdict, "untested");
});

const lead = (over = {}) => ({
  trait: "action",
  value: "most",
  metric: "views",
  points: 30,
  withIt: 6,
  without: 6,
  chance: 0.05,
  verdict: "more",
  ...over,
});
test("advice is dropped when later videos do not confirm it", () => {
  const week = {
    weekStart: "2027-01-11",
    languages: { ru: { more: [lead()], less: [], test: null } },
  };
  const later = (value, n, day) =>
    Array.from({ length: n }, () => ({
      language: "ru",
      type: "lesson",
      publishedAt: Date.parse(day),
      traits: { action: "most" },
      score: { views: value },
    }));
  const state = (list) => followUp([week], list, policy)[0].state;
  // The videos that suggested the lead cannot confirm it.
  assert.equal(state(later(0.9, 6, "2026-12-20")), "waiting");
  assert.equal(state(later(0.9, 3, "2027-01-15")), "held");
  assert.equal(state(later(0.2, 3, "2027-01-15")), "dropped");
  assert.deepEqual(advice([lead()], new Set(["action|most|views"])).more, []);
  assert.deepEqual(
    advice([lead(), lead({ metric: "averageWatchRatio", verdict: "less" })]),
    { more: [], less: [] },
  );
});

test("the next trial goes where one video teaches the most", () => {
  const base = { rows: [], decided: new Set() };
  assert.equal(
    nextTest({ ...base, elsewhere: [{ ...lead(), language: "ru" }] }).trait,
    "action",
  );
  const near = lead({ trait: "length", value: "medium", verdict: "unclear" });
  assert.equal(nextTest({ ...base, rows: [near] }).trait, "length");
  assert.notEqual(
    nextTest({ ...base, rows: [near], recent: [near] }).trait,
    "length",
  );
  assert.notEqual(
    nextTest({ ...base, rows: [near], decided: new Set(["length"]) }).trait,
    "length",
  );
});

test("a week is written once, after its cutoff, and can be recomputed", () => {
  // Far ahead, so the real weekly records never meet this one.
  const at = { today: "2031-01-05", now: new Date("2031-01-05T06:02:00Z") };
  const plan = planScenarioWeek(at);
  assert.equal(plan.status, "ready-to-freeze");
  assert.deepEqual(planScenarioWeek(at), plan);
  assert.equal(
    planScenarioWeek({ ...at, now: new Date("2031-01-04T00:00:00Z") }).status,
    "preview",
  );
  assert.equal(
    planScenarioWeek({
      today: "2026-12-29",
      now: new Date("2027-01-03T06:00Z"),
    }).status,
    "before-start",
  );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scenario-"));
  try {
    fs.mkdirSync(path.join(dir, "content/studio"), { recursive: true });
    fs.copyFileSync(
      path.join(root, policy.weeks),
      path.join(dir, policy.weeks),
    );
    freezeScenarioWeek(dir, plan, policy);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, policy.weeks)));
    assert.ok(validateScenarioWeeks(saved, policy));
    assert.equal(saved.weeks.at(-1).weekStart, "2031-01-06");
    assert.throws(() => freezeScenarioWeek(dir, plan, policy), /out of order/);
    assert.throws(
      () => freezeScenarioWeek(dir, { ...plan, status: "frozen" }, policy),
      /already written/,
    );
    const weak = structuredClone(saved);
    weak.weeks.at(-1).languages.ru.more = [lead({ withIt: 1 })];
    assert.throws(() => validateScenarioWeeks(weak, policy), /enough evidence/);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

const item = { id: "x", date: "2027-01-13", contentType: "lesson" };
test("a draft that cannot be acted goes back with the exact sentence", () => {
  const week = { languages: { ru: { test: null } } };
  const why = (source, more = {}) =>
    scenarioErrors(source, item, "ru", { policy, lexicon, week, ...more }).join(
      "\n",
    );
  const good = episode("maidan-bill-cafe-20270106", "ru");
  assert.equal(why(good), "");
  assert.match(
    why(script("x", "Сегодня разберём одно слово.")),
    /nobody is on stage in the first sentence «Сегодня/,
  );
  assert.match(
    why({
      ...good,
      scenes: [
        good.scenes[0],
        { id: "answer", narration: "Это правило важное и полезное." },
      ],
    }),
    /scene answer only explains/,
  );
  assert.match(why(script("x", "Панда бежит!")), /no place the stage can draw/);
  assert.match(why(good, { week: undefined }), /freeze --write/);
  assert.match(
    why(good, {
      week: {
        languages: {
          ru: { test: { date: item.date, trait: "opening", value: "action" } },
        },
      },
    }),
    /this slot tries opening=action/,
  );
  // Scripts written before the rule started stay as they are.
  assert.deepEqual(
    scenarioErrors(
      script("x", "Сегодня разберём одно слово."),
      { ...item, date: "2027-01-08" },
      "ru",
      { policy, lexicon, week },
    ),
    [],
  );
});

test("every finished lesson story rehearses on the estimated voice", () => {
  const stories = fs
    .readdirSync(path.join(root, "content/studio"))
    .filter((f) => /\.(ru|tg|uz)\.json$/.test(f))
    .map((f) => read("content/studio/" + f))
    .filter(
      (s) =>
        s.set === "stage" &&
        s.production !== false &&
        !s.id.startsWith("expert-"),
    );
  assert.ok(stories.length >= 14);
  for (const s of stories) {
    const { seconds, shots } = rehearse(
      episode(s.id, s.language),
      s,
      s.language,
      policy,
    );
    assert.ok(seconds > 10 && seconds < 60 && shots > 5, s.id + s.language);
  }
  const [story] = stories.filter(
    (s) => s.id === "maidan-bill-cafe-20270106" && s.language === "ru",
  );
  const source = episode(story.id, "ru");
  const sparse = {
    ...story,
    shots: story.shots.filter((s, i) => i < 2 || i > 8),
  };
  assert.throws(
    () => rehearse(source, sparse, "ru", policy),
    /add a shot inside it|missing or ambiguous|never shown/,
  );
  const draft = sketch(source, "ru", policy);
  assert.equal(draft.status, "author-required");
  assert.ok(draft.coverage.staged / draft.coverage.shots > 0.6);
  // Whoever is named first acts, even when Panda is named later in the clause.
  const { story: first } = sketch(
    script("x", "Quyon likopchani olib ketadi — Panda baqiradi: 不要!"),
    "uz",
    policy,
  );
  assert.notEqual(first.shots[0].does.rabbit, "listen");
  assert.equal(first.shots[0].does.panda, "listen");
  assert.equal(first.shots.at(-1).voice, "panda");
  const words = speak("服务员，买单! Панда", "ru", policy);
  assert.deepEqual(
    words.map((w) => w.text),
    ["服务员，", "买单!", "Панда"],
  );
  assert.ok(words.every((w, i) => !i || w.startMs >= words[i - 1].endMs));
});

test("no voice is generated for a script the stage cannot play", () => {
  const old = scenarioPreflight(
    episode("maidan-bill-cafe-20270106", "ru"),
    "ru",
  );
  assert.deepEqual([old.required, old.ready], [false, true]);
  const late = scenarioPreflight(
    { ...episode("maidan-bill-cafe-20270106", "ru"), date: "2027-01-13" },
    "ru",
  );
  assert.equal(late.required, true);
  assert.equal(late.stage, "studio-scenario-required");
  // An advertisement and an expert video follow their own rules.
  for (const extra of [{ kind: "advertisement" }, { kind: "expert" }])
    assert.equal(
      scenarioPreflight({ id: "x", date: "2027-01-13", ...extra }, "ru")
        .required,
      false,
    );
  const make = fs.readFileSync(
    path.join(root, "scripts/make-episode.mjs"),
    "utf8",
  );
  assert.ok(
    make.indexOf("scenarioPreflight(episode") > 0 &&
      make.indexOf("scenarioPreflight(episode") <
        make.indexOf('runStage("generate-voice-gemini.mjs")'),
  );
});

test("daily history is asked per account, keeps its source and never adds unknown numbers", async () => {
  readTimelines();
  const receipt = {
    content: { id: "one", type: "lesson", language: "ru" },
    platform: "youtube",
    accountId: "6ac96e053f8f4ffc10b0655f",
    platformPostId: "abcdefghijk",
    zernioPostId: "z1",
    publishedAt: "2026-12-01T13:00:00.000Z",
    status: "published",
  };
  const calls = [];
  const { data, left } = await collectTimelines({
    missing: [
      receipt,
      { ...receipt, platform: "threads" },
      { ...receipt, accountId: "f".repeat(24) },
    ],
    env: { ZERNIO_RU_API_KEY: "test-only" },
    now: "2026-12-20T00:00:00Z",
    request: async (route) => {
      calls.push(route);
      return {
        timeline: [
          {
            date: "2026-12-04",
            platform: "youtube",
            platformPostId: "abcdefghijk",
            views: 9,
            likes: 1,
            comments: 0,
            shares: 0,
            reach: 0,
          },
        ],
      };
    },
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /fromDate=2026-12-03&toDate=2026-12-05/);
  assert.equal(left.length, 2);
  assert.deepEqual(data.posts[0].days, [
    { date: "2026-12-04", views: 9, likes: 1, comments: 0 },
  ]);
  assert.ok(!JSON.stringify(data).includes("test-only"));
  assert.throws(() =>
    checkTimelines({
      ...data,
      posts: [
        {
          ...data.posts[0],
          days: [{ date: "2026-12-04", views: 9, shares: 0 }],
        },
      ],
    }),
  );
  assert.deepEqual(
    missedPosts({
      observations: [],
      timelines: checkTimelines(data),
      publications: [receipt],
      policy,
      now: "2026-12-21T00:00:00Z",
    }),
    [],
  );
});

test("the real evidence and the writer's brief stay inside their language", () => {
  const evidence = readEvidence(root, { asOf: "2026-12-29T00:00:00Z" });
  assert.ok(evidence.scripts.length >= 15);
  for (const language of policy.languages) {
    const own = leads(evidence.scripts, language, policy);
    const videos = evidence.scripts.filter((s) => s.language === language);
    assert.ok(own.every((r) => (r.withIt ?? 0) <= videos.length));
    const brief = scenarioBrief({ date: "2027-01-11", language, evidence });
    assert.equal(brief.language, language);
    assert.ok(Object.keys(brief.stage.actions).length > 15);
    assert.ok(brief.learned.strongest.length <= 3);
  }
  assert.equal(scenarioBrief({ date: "2027-01-12", language: "ru" }), null);
});
