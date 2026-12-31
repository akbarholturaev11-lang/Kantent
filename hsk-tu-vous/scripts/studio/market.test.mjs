import test from "node:test";
import assert from "node:assert/strict";
import { channels, readFeed, selectSignals, scanMarket } from "./market.mjs";
import { usage, prepareDraft } from "./research-brief.mjs";
import {
  scriptsForRoute,
  readEvidence,
  channelAdvice,
  readScenarioPolicy,
  scenarioBrief,
} from "./scenario.mjs";
const at = "2026-12-29T00:00:00.000Z";
const published = "2026-12-24T00:00:00Z";
const feed = (id, views, channel = channels[0].channel) =>
  `<entry><yt:videoId>${id}</yt:videoId><title>untrusted market title</title><published>${published}</published><yt:channelId>${channel}</yt:channelId><media:statistics views="${views}"/></entry>`;
test("separate reach, recent pace and measured acceleration, including provider failures", async () => {
  const item = feed("aaaaaaaabbb", 200);
  const raw =
    item +
    item +
    feed("zzzzzzzzzzz", 99999, "other") +
    feed("cccccaaaaaa", 5000) +
    feed("dddddaaaaaa", 900) +
    feed("eeeeeaaaaaa", 800);
  const rows = readFeed(raw, channels[0], at);
  assert.equal(rows.length, 4);
  assert.equal(selectSignals(rows, at).rising, null);
  const moved = readFeed(raw, channels[0], at, {
    at: "2026-12-28T00:00:00Z",
    samples: rows.map((r, i) => ({
      ...r,
      views: r.views - (i === 0 ? 100 : 5),
    })),
  });
  const lead = selectSignals(moved, at);
  assert.equal(lead.rising.id, "aaaaaaaabbb");
  assert.equal(lead.mostViewed.views, 5000);
  const market = await scanMarket({
    now: at,
    request: async (_, options) => {
      assert.equal(options.redirect, "manual");
      return new Response(raw);
    },
  });
  assert.equal(market.report.filter((x) => !x.observed).length, 3);
  assert.equal(market.samples.length, 4);
  assert.doesNotMatch(
    JSON.stringify(
      prepareDraft(
        { lane: "hsk-ai", language: "uz", platform: "youtube" },
        market,
      ),
    ),
    /untrusted market title/,
  );
});
test("nine native routes, only one experimental variable, never import a foreign result", () => {
  const active = [
    {
      language: "ru",
      platform: "youtube",
      accountId: "x",
      more: [{ trait: "action", value: "most" }],
    },
  ];
  let n = 0;
  for (const [lane, list] of Object.entries(usage))
    for (const language of list) {
      const args = { lane, language, accountId: "x", platform: "youtube" };
      const r = prepareDraft(args, null, active);
      assert.deepEqual(r.candidate.slice(1), r.control.slice(1));
      assert.notEqual(r.candidate[0], r.control[0]);
      assert.equal(!!r.ownEvidence, lane === "hsk-ai" && language === "ru");
      for (const diff of [{ platform: "instagram" }, { accountId: "y" }])
        assert.equal(
          prepareDraft({ ...args, ...diff }, null, active).ownEvidence,
          null,
        );
      assert.equal(r.publication, false);
      n++;
    }
  assert.equal(n, 9);
  const uz = prepareDraft({
    lane: "shop",
    language: "uz",
    platform: "instagram",
  });
  assert.equal(uz.publication, false);
  assert.match(uz.control[0], /katak/u);
  assert.throws(() => prepareDraft({ lane: "shop", language: "xx" }));
});
test("one account, locale and channel per script and later follow-up", () => {
  const sample = [
    {
      language: "ru",
      routes: [
        { accountId: "other", platform: "youtube", score: { views: 0 } },
        { accountId: "mine", platform: "youtube", score: { views: 1 } },
      ],
    },
  ];
  const [s] = scriptsForRoute(sample, {
    language: "ru",
    platform: "youtube",
    accountId: "mine",
  });
  assert.equal(s.score.views, 1);
  const evidence = readEvidence(undefined, { asOf: at });
  const accounts = channelAdvice(evidence.scripts, readScenarioPolicy());
  assert.ok(accounts.length > 1);
  for (const c of accounts)
    assert.equal(c.videos, scriptsForRoute(evidence.scripts, c).length);
  const brief = scenarioBrief({
    date: "2027-01-11",
    language: "ru",
    platform: "youtube",
    evidence,
  });
  assert.ok(
    brief.channels.length &&
      brief.channels.every((x) => x.platform === "youtube"),
  );
});

import { refreshFromFeeds } from "./market.mjs";
test("a weekly backup reuses the public parser, retains original dates and expires stale signals", async () => {
  const objects = new Map();
  const bucket = {
    async get(key) {
      const body = objects.get(key);
      return body ? { etag: "1", json: async () => JSON.parse(body) } : null;
    },
    async put(key, body) {
      objects.set(key, body);
      return true;
    },
  };
  const data = await refreshFromFeeds(
    bucket,
    { [channels[0].channel]: feed("aaaaaaaabbb", 200) },
    new Date(at),
  );
  assert.equal(data.samples.length, 1);
  const fallback = await refreshFromFeeds(
    bucket,
    {},
    new Date(Date.parse(at) + 86400000),
  );
  assert.equal(fallback.stale, true);
  assert.equal(fallback.at, data.at);
  const expired = await refreshFromFeeds(
    bucket,
    {},
    new Date(Date.parse(at) + 8 * 86400000),
  );
  assert.equal(expired.samples.length, 0);
});
