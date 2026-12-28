import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { checkWords, hash, read } from "./studio/source.mjs";
import { direct, locate } from "./studio/director.mjs";
import { checkChoices, shotKey, shotSettings } from "./studio/renderer.mjs";
import { nextDraft, trialResult, evidence } from "./studio/learning.mjs";
import { assertLocalizedPromoPlan, promoSourceHash } from "./promo-plan.mjs";
import "./shop-factory/shop-factory.test.mjs";

test("SQL migrations install together in the existing D1 order", () => {
  const dir = new URL("../cloud/migrations/", import.meta.url);
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of readdirSync(dir)
      .filter((n) => n.endsWith(".sql"))
      .sort())
      db.exec(readFileSync(new URL(file, dir), "utf8"));
    assert.equal(
      db.prepare("SELECT COUNT(*) AS n FROM shop_publication_slots").get().n,
      0,
    );
  } finally {
    db.close();
  }
});
test("one local storyline can change length and visual beats while preserving verified claims", () => {
  const source = {
    id: "example",
    kind: "product",
    styleId: "brand",
    language: "ru",
    title: "Отправь сообщение",
    benefit: "Произнеси фразу",
    formatId: "practice",
    claims: [{ id: "a", text: "Текст на экране", evidenceIds: ["x"] }],
    evidence: [{ id: "x", kind: "real", sourcePath: "a" }],
    beats: [
      {
        id: "a",
        role: "body",
        narration: "Прочитай фразу",
        visual: { type: "demo" },
      },
    ],
  };
  const plan = {
    ...source,
    language: "uz",
    title: "Yo‘lda",
    benefit: "Mashq",
    localization: {
      mode: "independent",
      language: "uz",
      status: "draft",
      sourcePromoId: source.id,
      authoredOn: "2026-12-28",
      sourceHash: promoSourceHash(source),
    },
    claims: [{ ...source.claims[0], text: "Matn" }],
    beats: [
      {
        id: "hook",
        visual: { type: "story" },
        narration: "Bekatga keldingiz.",
      },
      { id: "payoff", visual: { type: "demo" }, narration: "Gapni o‘qing." },
    ],
  };
  assert.doesNotThrow(() => assertLocalizedPromoPlan(plan, source));
  assert.throws(
    () => assertLocalizedPromoPlan({ ...plan, claims: [] }, source),
    /PROMO_LOCALIZATION/,
  );
  assert.throws(
    () =>
      assertLocalizedPromoPlan(
        { ...plan, beats: [...plan.beats, ...source.beats] },
        source,
      ),
    /copied/,
  );
  assert.throws(
    () =>
      assertLocalizedPromoPlan(plan, {
        ...source,
        benefit: "Версия изменилась",
      }),
    /PROMO_LOCALIZATION/,
  );
});
test("exact speech anchors, actor continuity, alternative shot keys and closing boundary", () => {
  const words = [
    { text: "Привет", startMs: 40, endMs: 590 },
    { text: "Панда", startMs: 750, endMs: 1310 },
  ];
  const take = {
    words,
    narration: "Привет, Панда!",
    frames: 48,
    audioSha256: "a".repeat(64),
    liveEvents: { fps: 30 },
  };
  const story = {
    ...read("content/studio/cafe.ru.json"),
    scriptHash: hash(take.narration),
    shots: [
      ["Привет", "wide", "call", "Позови"],
      ["Панда", "speaker", "listen", "Послушай"],
    ],
  };
  checkWords(take.narration, words, 1600);
  const a = direct(story, take).track,
    b = direct(story, take, { camera: { 1: "wide" } }).track;
  assert.deepEqual(
    a.map((s) => [s.from, s.at, s.to]),
    [
      [0, 1, 23],
      [23, 23, 48],
    ],
  );
  assert.equal(a[0].continuity, a[1].continuity);
  assert.equal(shotKey("base", a[0]), shotKey("base", b[0]));
  assert.notEqual(shotKey("base", a[1]), shotKey("base", b[1]));
  assert.throws(
    () => direct(story, { ...take, narration: "Другая фраза" }),
    /script changed/,
  );
  assert.throws(
    () => direct({ ...story, cast: ["panda", "panda"] }, take),
    /invalid cast/,
  );
  assert.throws(() => locate([...words, ...words], "Панда"), /ambiguous/);
  assert.throws(() => checkWords("Привет", words, 1600), /mismatch/);
  assert.throws(
    () => checkWords(take.narration, words, 1200),
    /invalid measured/,
  );
});
const policy = read("content/hook-lab.json").policy;
const brief = read("content/studio/briefs.json")[0];
const route = {
  platform: "instagram",
  accountId: "account",
  topic: brief.reference,
  window: "lifetime",
};
const row = {
  ...route,
  language: brief.language,
  type: brief.type,
  direction: brief.direction,
  features: { topic: brief.reference, duration: "25-29s" },
  primary: "views",
  metrics: {
    skipRatePercent: 81,
    views: 650,
    savesPer1000Views: 12,
    sharesPer1000Views: 10,
  },
};
test("independent editorial drafts isolate topic, route, language, type and evaluation window", () => {
  const change = nextDraft(brief, [row], route, policy);
  assert.equal(change.changed, true);
  assert.equal(change.approval, null);
  assert.equal(change.calendarChanged, false);
  for (const mismatch of [
    { language: "uz" },
    { accountId: "b" },
    { platform: "youtube" },
    { direction: "shop" },
    { type: "advertisement" },
    { window: "7d" },
    { topic: "other" },
  ]) {
    const other = nextDraft(
      brief,
      [{ ...row, ...mismatch }],
      { ...route, topic: mismatch.topic ?? route.topic },
      policy,
    );
    assert.equal(other.changed, false);
  }
  const briefs = read("content/studio/briefs.json");
  for (const type of ["expert", "lesson"]) {
    const group = briefs.filter((b) => b.type === type);
    assert.deepEqual(group.map((b) => b.language).sort(), ["ru", "tg", "uz"]);
    for (const key of ["body", "opening", "close", "actions"])
      assert.equal(new Set(group.map((b) => JSON.stringify(b[key]))).size, 3);
  }
});
test("published native account binding must be unique and exact, unavailable outcomes stay null", () => {
  const r = {
    status: "published",
    accountId: "a",
    accountUsername: "name",
    platform: "instagram",
    platformPostId: "abc123",
    content: {
      id: "lesson-one",
      language: "tg",
      type: "lesson",
      sourceHash: "a".repeat(64),
    },
    videoSha256: "b".repeat(64),
    approvedVideoSha256: "b".repeat(64),
    approvedAt: "2026-12-02T00:00:00Z",
    verifiedAt: "2026-12-03T00:00:00Z",
    source: { provider: "Zernio", endpoint: "posts" },
  };
  const p = {
    accountId: "a",
    accountUsername: "@name",
    platform: "instagram",
    postId: "abc123",
    contentId: "lesson-one",
    contentType: "lesson",
    language: "tg",
    sourceHash: r.content.sourceHash,
  };
  assert.equal(evidence([p], [r])[0].metrics.purchases, null);
  for (const receipts of [
    [r, r],
    [{ ...r, status: "scheduled" }],
    [{ ...r, accountId: "other" }],
    [{ ...r, approvedVideoSha256: "c".repeat(64) }],
  ])
    assert.deepEqual(evidence([p], receipts), []);
});
test("only comparable registered exact windows may recommend an experiment for owner review", () => {
  const n = policy.minimumPostsPerFormat;
  const rows = Array.from({ length: n * 2 }, (_, i) => ({
    ...row,
    window: "7d",
    publishedAt: "2026-12-07T15:00:00Z",
    sourceHash: hash(i),
    metrics: { ...row.metrics, views: i < n ? 700 : 950 },
  }));
  const trial = {
    ...row,
    variable: "hook",
    duration: row.features.duration,
    registeredAt: "2026-12-05T15:00:00Z",
    assignments: rows.map(({ sourceHash }, i) => ({
      sourceHash,
      arm: i < n ? "A" : "B",
    })),
  };
  assert.equal(trialResult(rows, trial, policy).decision, "owner-review");
  for (const mismatch of [
    { language: "uz" },
    { window: "lifetime" },
    { publishedAt: "2026-10-01" },
    { metrics: { views: 100 } },
  ]) {
    assert.equal(
      trialResult(
        [{ ...rows[0], ...mismatch }, ...rows.slice(1)],
        trial,
        policy,
      ).decision,
      "hold",
    );
  }
  for (const r of rows.slice(n)) r.metrics.sharesPer1000Views = 1;
  assert.equal(trialResult(rows, trial, policy).decision, "retire-candidate");
});

import { shopEvidence } from "./studio/shop-results.mjs";
import { loadShopFactoryConfig } from "./shop-factory/plan-format-pack.mjs";
import { validateObservation } from "./feedback-analyzer.mjs";
import { featureReport } from "./studio/learning.mjs";
test("distinct notebook copy for every format and locale, no silent fallback", () => {
  const { formats, pacing, scripts } = loadShopFactoryConfig();
  for (const language of pacing.languages) {
    const entries = formats.formats.map(({ id }) => scripts[language][id]);
    assert.ok(entries.every((t) => t?.trim().length > 24));
    assert.equal(new Set(entries).size, formats.formats.length);
  }
  assert.match(scripts.tg.F07, /пӯшонд/);
  assert.match(scripts.ru.F07, /середину/);
  assert.equal(
    hash(scripts.ru.F07),
    read("content/studio/notebook.ru.json").scriptHash,
  );
});
test("SHOP native results require a connected route identity and independent authenticated product aggregates", () => {
  const config = loadShopFactoryConfig();
  const channel = config.pacing.channels.telegram;
  const same = {
    platform: "telegram",
    accountId: channel.verifiedAccountId,
    platformPostId: "52",
    publishedAt: "2026-12-10T10:00:00Z",
    accountUsername: channel.handle,
    creativeKey: "creative_test_1",
  };
  const receipt = {
    ...same,
    status: "published",
    content: {
      id: "p1-F24",
      type: "shop",
      sourceHash: hash(47),
      language: "tg",
    },
    productId: "p1",
    formatId: "F24",
    videoSha256: hash(42),
    approvedVideoSha256: hash(42),
    approvedAt: "2026-12-09T10:00:00Z",
    verifiedAt: "2026-12-10T12:00:00Z",
    source: { provider: "Zernio", endpoint: "posts" },
  };
  const observation = {
    ...same,
    window: "lifetime",
    observedAt: "2026-12-11T09:00:00Z",
    source: {
      provider: "Zernio",
      endpoint: "analytics",
      syncedAt: "2026-12-11T09:00:00Z",
    },
    metrics: {
      views: 200,
      saves: null,
      likes: null,
      shares: 4,
      comments: null,
      reach: null,
      avgWatchMs: null,
      durationSeconds: 16,
      skipRatePercent: null,
      clicks: 12,
      purchases: 8,
      registrations: 5,
    },
  };
  const collect = (r = receipt, o = observation) =>
    shopEvidence(
      { schemaVersion: 1, publications: [{ receipt: r, observation: o }] },
      config,
      new Date("2026-12-12"),
    );
  assert.ok(validateObservation(observation).includes("invalid platform"));
  const result = collect();
  assert.equal(result.length, 1);
  assert.equal(result[0].metrics.sharesPer1000Views, 20);
  assert.equal(result[0].metrics.clicks, 12);
  assert.equal(result[0].metrics.purchases, null);
  assert.equal(result[0].metrics.registrations, null);
  assert.ok(
    featureReport(result).every(
      (g) => g.metrics.purchases.median === null && g.sample === 1,
    ),
  );
  for (const change of [
    { approvedVideoSha256: hash(31) },
    { accountId: "wrong" },
    { formatId: "F23" },
    { content: { ...receipt.content, language: "uz" } },
  ]) {
    assert.throws(() => collect({ ...receipt, ...change }), /binding failed/);
  }
  assert.throws(
    () => collect(receipt, { ...observation, window: "7d" }),
    /binding failed/,
  );
  assert.throws(
    () =>
      collect(receipt, {
        ...observation,
        metrics: { ...observation.metrics, completionPercent: 104 },
      }),
    /binding failed/,
  );
});

import { verifySrt, correlation } from "./studio/qa.mjs";
import { shotSections } from "./studio/director.mjs";
import { captionsToSrt } from "./lib.mjs";
test("on-screen pages and SRT end at a cut or the last video frame even with caption hold", () => {
  const words = [
    { text: "Чай", startMs: 100, endMs: 700 },
    { text: "готов!", startMs: 700, endMs: 2199 },
  ];
  const cuts = shotSections(
    words.map((w) => ({ words: [w] })),
    66,
    30,
  );
  const text = captionsToSrt(
    words,
    read("content/visual-system.json").captions,
    cuts,
  );
  assert.equal(verifySrt(text, "Чай готов!", 2200), 2);
  assert.match(text, /00:00:02,200/);
  assert.throws(
    () => verifySrt(text.replace("02,200", "02,299"), "Чай готов!", 2200),
    /time mismatch/,
  );
  assert.throws(() => verifySrt(text, "Чай!", 2200), /copy mismatch/);
  assert.equal(correlation([1, -1, 2], [1, -1, 2]), 1);
  assert.ok(correlation([1, -1, 2], [2, 1, -1]) < 0.5);
});

test("both resolved and input props select the requested shot, duplicate camera evidence is rejected", () => {
  const initial = { track: [{ angle: "wide" }], frames: 84 };
  const settings = { composition: { props: initial, durationInFrames: 84 } };
  const shot = { id: "2", angle: "speaker" };
  const resolved = shotSettings(settings, { frames: 84 }, shot);
  assert.equal(resolved.composition.props, resolved.inputProps);
  assert.deepEqual(resolved.composition.props.track, [shot]);
  assert.equal(settings.composition.props.track[0].angle, "wide");
  assert.equal(resolved.composition.durationInFrames, 84);
  assert.throws(() => checkChoices(["same", "same"], shot.id), /duplicate/);
  assert.throws(() => checkChoices(["one"], shot.id), /missing/);
  checkChoices(["one", "two"], shot.id);
});
test("notebook opening alternatives cover all local format keys independently", () => {
  const { formats, pacing, scripts } = loadShopFactoryConfig();
  const openings = read("content/shop/notebook-openings.json");
  const ids = formats.formats.map((f) => f.id);
  const seen = new Set();
  for (const language of pacing.languages) {
    assert.deepEqual(Object.keys(openings[language]), ids);
    for (const id of ids) {
      const value = openings[language][id];
      assert.ok(value.trim().length > 8 && !seen.has(value));
      assert.ok(!scripts[language][id].startsWith(value));
      assert.doesNotMatch(value, /[{}]|TJS|сомони|сомон[ӣи]/iu);
      seen.add(value);
    }
  }
  assert.equal(seen.size, 48);
});

test("each independent script has a concrete sequence and a separate ending", () => {
  const briefs = read("content/studio/briefs.json");
  assert.equal(briefs.length, 6);
  for (const brief of briefs) {
    assert.ok(brief.actions.length >= 5);
    assert.equal(new Set(brief.actions).size, brief.actions.length);
    assert.notEqual(brief.opening, brief.control);
    if (brief.type === "lesson") {
      assert.ok(brief.opening.split(/\s+/u).length <= 14);
      assert.ok(brief.body.includes("买单"));
      assert.match(brief.close, /\?$/u);
    }
  }
});
