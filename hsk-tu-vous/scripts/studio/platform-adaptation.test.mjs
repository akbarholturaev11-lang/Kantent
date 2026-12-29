import { test } from "node:test";
import assert from "node:assert/strict";
import { platformAdvice } from "./platform-adaptation.mjs";
import { prepareDraft, draftKey, usage } from "./research-brief.mjs";
import { fixedWindowAdvice, nextDraft } from "./learning.mjs";
import { channelAdvice, readScenarioPolicy } from "./scenario.mjs";
import { summary } from "./learning-sync.mjs";
import policyFile from "../../content/hook-lab.json" with { type: "json" };
const rules = readScenarioPolicy(),
  policy = policyFile.policy;
const weak = { platform: "instagram", accountId: "a" };
const good = { platform: "tiktok", accountId: "b" };
const pairs = () =>
  Array.from({ length: 3 }, (_, i) => ({
    id: "s" + i,
    traits: {},
    type: "lesson",
    language: "ru",
    routes: [
      {
        ...weak,
        publishedAt: i,
        goal: 0.25,
        start: 0,
        watch: 0.1,
        score: { views: 1 },
      },
      {
        ...good,
        publishedAt: i,
        goal: 0.5,
        start: null,
        watch: null,
        score: { views: 0 },
      },
    ],
  }));
test("the latest independent scripts can suggest a trial only on the weak route", () => {
  const scenarios = pairs();
  const decide = (route = weak) => platformAdvice(scenarios, route, rules);
  assert.equal(decide().variable, "opening");
  assert.equal(decide(good).reason, "goal-met");
  assert.equal(decide({ ...weak, accountId: "c" }).variable, null);
  for (const s of scenarios) s.routes[0].start = 0.9;
  assert.equal(decide().variable, "pacing");
  scenarios[1].routes[0].start = null;
  assert.equal(decide().variable, null);
  for (const s of scenarios) s.routes[1].goal = 0;
  assert.equal(decide().action, "review-story-offer-audience");
});
test("no splitting on mixed peers, sparse evidence, duplicate scripts, broken destinations or missing goals", () => {
  for (const mutate of [
    (a) => a.pop(),
    (a) => (a[1].id = a[0].id),
    (a) => (a[2].routes[1].accountId = "c"),
    (a) => (a[1].routes[0].eligible = false),
    (a) => (a[1].routes[0].goal = null),
    (a) => (a[0].routes[1].platform = "instagram"),
    (a) => (a[2].routes[0].goal = 0.5),
    (a) => a[0].routes.push({ ...a[0].routes[0] }),
  ]) {
    const a = pairs();
    mutate(a);
    assert.equal(platformAdvice(a, weak, rules).action, "keep-control");
  }
  for (const mismatch of [{ type: "series-part" }, { language: "tg" }]) {
    const a = pairs();
    Object.assign(a[0], mismatch);
    assert.equal(channelAdvice(a, rules)[0].adaptations.lesson.variable, null);
  }
});
function samples(route) {
  return Array.from({ length: 9 }, (_, i) =>
    [weak, good].map((target, j) => ({
      ...route,
      ...target,
      postId: "p" + i + j,
      sourceHash: "h" + i,
      features: { topic: route.topic, script: "s" + i },
      publishedAt: new Date(Date.UTC(2026, 10, i + 1)).toISOString(),
      metrics: {
        views: 1000,
        skipRatePercent: i >= 6 && !j ? 90 : 25,
        savesPer1000Views: i >= 6 && !j ? 1 : 9,
      },
    })),
  ).flat();
}
test("fixed window baselines require real matched scripts on the same product and objective", () => {
  const route = {
    ...weak,
    direction: "shop",
    type: "shop",
    language: "tg",
    topic: "sku-F07",
    window: "7d",
    primary: "savesPer1000Views",
  };
  const rows = samples(route);
  assert.equal(fixedWindowAdvice(rows, route, policy).variable, "opening");
  for (const mismatch of [
    { primary: "views" },
    { window: "lifetime" },
    { language: "ru" },
    { direction: "professional" },
    { type: "expert" },
    { features: { topic: "sku-F09" } },
    { metrics: { views: 1 } },
    { destinationValid: false },
  ]) {
    const copy = structuredClone(rows);
    Object.assign(copy.at(-2), mismatch);
    assert.equal(fixedWindowAdvice(copy, route, policy).variable, null);
  }
});
test("eight native drafts keep an identical body. The server needs an exact script and account match", () => {
  let count = 0;
  for (const [lane, languages] of Object.entries(usage))
    for (const language of languages) {
      const args = { lane, language, ...weak };
      const type =
        lane === "professional"
          ? "expert"
          : lane === "shop"
            ? "shop"
            : "lesson";
      const route = {
        ...weak,
        topic: "local",
        window: "7d",
        primary: "savesPer1000Views",
      };
      const base = prepareDraft(args, null);
      assert.equal(base.limit, 0);
      assert.deepEqual(base.selected, base.control);
      const brief = {
        direction: lane,
        type,
        language,
        control: base.control[0],
        opening: base.candidate[0],
        body: base.control[1],
        close: base.control[2],
      };
      const local = nextDraft(
        brief,
        samples({ ...route, direction: lane, type, language }),
        route,
        policy,
      );
      assert.equal(local.changed, true);
      const decision = {
        ...args,
        control: draftKey(base.control),
        candidate: draftKey(base.candidate),
        adaptation: local.adaptation,
      };
      const remote = prepareDraft(args, null, [], [decision]);
      assert.deepEqual(remote.selected, local.script.filter(Boolean));
      assert.equal(remote.limit, 1);
      for (const d of [
        { ...decision, candidate: "different" },
        { ...decision, accountId: "other" },
        { ...decision, language: "en" },
      ]) {
        assert.equal(prepareDraft(args, null, [], [d]).limit, 0);
      }
      assert.equal(
        prepareDraft(args, null, [], [decision], { [lane]: "held" }).limit,
        0,
      );
      count++;
    }
  assert.equal(count, 8);
});
test("the transfer carries aggregate decisions without publication identifiers", () => {
  const data = summary(process.cwd(), new Date("2026-12-29T12:00:00Z"));
  assert.ok(data.decisions.length);
  assert.ok(Buffer.byteLength(JSON.stringify(data)) < 65536);
  assert.doesNotMatch(
    JSON.stringify(data),
    /"(postId|sourceHash|accountUsername|metrics|publishedAt)":/,
  );
  for (const d of data.decisions) {
    const draft = prepareDraft(
      d,
      null,
      data.channels,
      data.decisions,
      data.holds,
    );
    assert.deepEqual(draft.adaptation, d.adaptation);
    assert.equal(draft.publication, false);
  }
});
