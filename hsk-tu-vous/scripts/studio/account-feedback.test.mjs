import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accounts,
  collectAccount,
  observation,
  publishedReceipt,
} from "./account-feedback.mjs";
import { read, root } from "./base.mjs";
import { latestCoverage, incompleteAccounts } from "./coverage.mjs";
import { summary } from "./learning-sync.mjs";

const map = read("content/publication-destinations.json");
const target = accounts(map).find(
  (a) =>
    a.language === "ru" && a.platform === "instagram" && !a.expertDuplicate,
);
const receipt = read("content/feedback/publications.json").records.find(
  (r) =>
    r.accountId === target.accountId &&
    r.status === "published" &&
    r.platformPostId,
);
const hours = (n) => new Date(Date.parse(receipt.publishedAt) + n * 36e5);
const now = hours(185);
const row = {
  platform: target.platform,
  accountId: target.accountId,
  platformPostId: receipt.platformPostId,
  postId: receipt.zernioPostId,
  syncStatus: "synced",
  lastSyncedAt: hours(180).toISOString(),
  metrics: { views: 1080, comments: 0, averageWatchTime: 3.1, skipRate: 0.21 },
  post: { videoDurationSeconds: 14 },
};
const settings = {
  map,
  target,
  now,
  days: 30,
  env: { ZERNIO_API_KEY: "fixture" },
  reading: read("content/studio/scenario-policy.json").reading,
};
const account = {
  id: target.accountId,
  platform: target.platform,
  username: target.expectedUsername,
  status: "connected",
  platformStatus: "active",
};
const post = {
  id: row.postId,
  platforms: [
    {
      accountId: row.accountId,
      platform: row.platform,
      publishedAt: receipt.publishedAt,
      platformPostUrl: "https://www.instagram.com/reel/example/",
      platformPostId: row.platformPostId,
    },
  ],
  status: "published",
};
const pending = {
  ...receipt,
  status: "scheduled",
  scheduledFor: receipt.publishedAt,
  publishedAt: null,
  platformPostId: null,
  platformPostUrl: null,
};
const mock = async (path) => {
  if (path.startsWith("/accounts/")) return account;
  if (path.startsWith("/posts/")) return post;
  if (path.startsWith("/metrics/catalog"))
    return {
      data: [
        {
          entity: "posts",
          metrics: [
            { name: "averageWatchTime", unit: "seconds" },
            { name: "skipRate", unit: "ratio" },
          ],
          includes: [{ name: "samples" }, { name: "post" }],
        },
      ],
    };
  const q = new URL(path, "https://example.test").searchParams;
  const meta = {
    entity: "posts",
    stale: false,
    granularity: "total",
    fromDate: q.get("fromDate"),
    toDate: q.get("toDate"),
    missingIds: [],
  };
  if (q.has("postId"))
    return {
      meta,
      data: [
        {
          ...row,
          samples: [65, 72, 78].map((n) => ({
            syncedAt: hours(n).toISOString(),
            views: 800 + n,
            watchSeconds: 3,
          })),
        },
      ],
    };
  assert.equal(q.get("include"), "post");
  return {
    data: [row],
    meta,
    pagination: { hasMore: false, nextCursor: null },
  };
};
test("readback, missed sample, fresh totals and retry preserve the receipt and every real time", async () => {
  const registry = { schemaVersion: 1, records: [pending] };
  const first = await collectAccount({
    ...settings,
    registry,
    request: mock,
    existing: [],
  });
  assert.equal(first.health.state, "ok");
  assert.equal(first.health.updated, 1);
  assert.equal(
    registry.records[0].approvedVideoSha256,
    receipt.approvedVideoSha256,
  );
  assert.equal(first.observations.length, 2);
  const [sample, total] = first.observations;
  assert.equal(sample.observedAt, hours(72).toISOString());
  assert.equal(sample.metrics.views, 872);
  assert.equal(sample.metrics.skipRatePercent, null);
  assert.equal(total.metrics.avgWatchMs, 3100);
  assert.equal(total.metrics.skipRatePercent, 21);
  assert.equal(total.metrics.comments, 0);
  assert.equal(total.metrics.saves, null);
  assert.ok(
    first.observations.every(
      (x) => x.window === "lifetime" && !x.source.windowEvidence,
    ),
  );
  const again = await collectAccount({
    ...settings,
    registry,
    request: mock,
    existing: first.observations,
  });
  assert.equal(again.health.updated, 0);
  assert.equal(again.health.duplicates, 1);
  assert.deepEqual(again.observations, []);
});
test("unknown identity, inactive account, stale metrics or incomplete history cannot invent evidence", async () => {
  for (const change of [
    { postId: "other" },
    { accountId: "other" },
    { platform: "other" },
    { platformPostId: "other" },
    { syncStatus: "pending" },
    { lastSyncedAt: hours(186).toISOString() },
  ])
    assert.equal(observation({ ...row, ...change }, receipt, now), null);
  assert.equal(publishedReceipt({ ...post, id: "bad" }, pending, now), null);
  assert.equal(
    publishedReceipt(
      { ...post, platforms: [{ ...post.platforms[0], accountId: "other" }] },
      pending,
      now,
    ),
    null,
  );
  const input = { ...settings, registry: { records: [receipt] }, existing: [] };
  const inactive = await collectAccount({
    ...input,
    request: async () => ({ ...account, status: "needs_reconnection" }),
  });
  assert.equal(inactive.connected, false);
  assert.equal(inactive.observations.length, 0);
  const partial = await collectAccount({
    ...input,
    request: async (path) =>
      path.includes("postId=") ? { meta: { stale: true } } : mock(path),
  });
  assert.equal(partial.observations.length, 1);
  assert.equal(partial.health.recovered, 0);
});
test("replay the same weekly draft before and after archived analytics arrived", () => {
  const early = summary(root, new Date("2026-12-10T10:00:00Z"));
  const late = summary(root, new Date("2026-12-29T15:00:00Z"));
  assert.equal(early.writing.week, late.writing.week);
  assert.ok(late.scripts > early.scripts);
  const ru = (plan) => plan.writing.drafts.find((d) => d.language === "ru");
  if (early.writing.frozen) {
    assert.deepEqual(early.writing, late.writing);
  } else {
    assert.notDeepEqual(ru(early).assignment, ru(late).assignment);
    assert.notEqual(ru(early).lines[0], ru(late).lines[0]);
  }
  assert.equal(late.writing.publication, false);
});
test("a historical handle remains in the denominator and needs both post IDs on its verified account", async () => {
  const historical = { ...receipt, accountUsername: "former-handle" };
  const input = {
    ...settings,
    registry: { records: [historical] },
    existing: [],
  };
  const ok = await collectAccount({ ...input, request: mock });
  assert.equal(ok.health.expected, 1);
  assert.equal(ok.health.previousHandle, 1);
  assert.equal(ok.health.matched, 1);
  assert.equal(ok.observations[0].accountUsername, "former-handle");
  for (const change of [
    { postId: null },
    { postId: "other" },
    { platformPostId: "other" },
  ]) {
    const other = await collectAccount({
      ...input,
      request: async (path) => {
        const result = await mock(path);
        if (path.startsWith("/metrics/posts"))
          Object.assign(result.data[0], change);
        return result;
      },
    });
    assert.equal(other.health.expected, 1);
    assert.equal(other.health.matched, 0);
    assert.equal(other.health.segments[receipt.content.type].missing, 1);
    assert.equal(other.observations.length, 0);
  }
});

test("stored evidence accepts historical ISO cutoffs without future leakage or stale recommendations", () => {
  const at = "2026-12-29T20:41:00.879Z";
  const report = latestCoverage(root, at);
  assert.equal(report.asOf, at);
  assert.deepEqual(report, latestCoverage(root, new Date(at)));
  assert.notEqual(
    latestCoverage(root, new Date(Date.parse(at) - 1).toISOString())?.asOf,
    at,
  );
  const healthy = report.channels.find((c) => c.state === "ok").accountId;
  assert.equal(incompleteAccounts(report, at).has(healthy), false);
  assert.equal(
    incompleteAccounts(report, "2027-01-06T00:00:00Z").has(healthy),
    true,
  );
  assert.throws(() => latestCoverage(root, "invalid"), RangeError);
});
