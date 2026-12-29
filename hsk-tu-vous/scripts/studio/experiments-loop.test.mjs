import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJson } from "../publication-control.mjs";
import { hash } from "./source.mjs";
import {
  attributeVerifiedOutcomes,
  registerBoundedExperiment,
  evaluateBoundedExperiment,
  buildThreeProjectSummary,
} from "./experiments-loop.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const policy = readJson(path.join(ROOT, "content/hook-lab.json")).policy;

function makePostAndReceipt(idx, overrides = {}) {
  const sourceHash = hash(`post-${idx}`);
  const contentHash = hash(`content-${idx}`);
  const contentId = overrides.contentId ?? "expert-active-vocabulary";
  const contentType = overrides.contentType ?? "expert";
  const postId = `native-${idx}`;
  const publishedAt = "2026-12-07T15:00:00Z";
  const windowEnd = "2026-12-14T15:00:00Z";
  const receipt = {
    status: "published",
    accountId: "6a411e989d9472faae10a430",
    accountUsername: "hskai.app",
    platform: "instagram",
    platformPostId: postId,
    publishedAt,
    campaignRef: overrides.campaignRef ?? `cmp-${idx}`,
    sourceRef: overrides.sourceRef ?? `src-${idx}`,
    content: {
      id: contentId,
      language: overrides.language ?? "ru",
      type: contentType,
      sourceHash,
    },
    ...(contentType === "expert"
      ? {
          contentHash,
          contentVersionId: `${contentId}-${contentHash.slice(0, 24)}`,
          endingPolicy: "no-cta",
        }
      : {}),
    videoSha256: hash(`vid-${idx}`),
    approvedVideoSha256: hash(`vid-${idx}`),
    approvedAt: "2026-12-06T00:00:00Z",
    verifiedAt: "2026-12-07T16:00:00Z",
    source: { provider: "Zernio", endpoint: "posts" },
    ...(overrides.receipt ?? {}),
  };
  const post = {
    accountId: receipt.accountId,
    accountUsername: "@hskai.app",
    platform: receipt.platform,
    postId,
    publishedAt,
    windowEnd,
    window: overrides.window ?? "7d",
    observedAt: "2026-12-14T16:00:00Z",
    contentId: receipt.content.id,
    contentType: receipt.content.type,
    language: receipt.content.language,
    sourceHash,
    durationBand: "25-29s",
    goalPrimaryMetric: "views",
    views: overrides.views ?? 700,
    averageWatchRatio: 0.55,
    skipRatePercent: 42,
    completionPercent: 31,
    savesPer1000Views: 14,
    sharesPer1000Views: overrides.sharesPer1000Views ?? 11,
    clicks: overrides.clicks ?? 18,
  };
  return { post, receipt };
}

test("Task 4.4: separates orders/sales/refunds/learners, keeps missing values null, blocks double-counting, and isolates campaign totals", () => {
  // Two posts accidentally sharing the same (campaignRef, sourceRef) -> MUST NOT double-count!
  const dup1 = makePostAndReceipt(1, {
    campaignRef: "cmp-shared",
    sourceRef: "src-shared",
  });
  const dup2 = makePostAndReceipt(2, {
    campaignRef: "cmp-shared",
    sourceRef: "src-shared",
  });
  // One unique SHOP post with orders, purchases, and refunds
  const shopPost = makePostAndReceipt(3, {
    contentId: "prd_1-F07",
    contentType: "shop",
    campaignRef: "cmp-shop-1",
    sourceRef: "src-shop-1",
  });
  // One unique HSK AI post with learners/firstLesson/firstPro
  const hskPost = makePostAndReceipt(4, {
    contentId: "lesson-1",
    contentType: "lesson",
    campaignRef: "cmp-hsk-1",
    sourceRef: "src-hsk-1",
  });

  const sharedAgg = {
    product: "hsk-ai",
    level: "post",
    campaign: "cmp-shared",
    source: "src-shared",
    from: "2026-12-07T15:00:00Z",
    until: "2026-12-14T15:00:00Z",
    outcome: { learners: 12, firstLesson: 9, firstPro: 2 },
  };
  const uniqueHskAgg = {
    product: "hsk-ai",
    level: "post",
    campaign: "cmp-hsk-1",
    source: "src-hsk-1",
    from: "2026-12-07T15:00:00Z",
    until: "2026-12-14T15:00:00Z",
    outcome: { registrations: 20, learners: 18, firstLesson: 11, firstPro: 3 },
  };
  const uniqueShopAgg = {
    product: "shop",
    level: "post",
    campaign: "cmp-shop-1",
    source: "src-shop-1",
    from: "2026-12-07T15:00:00Z",
    until: "2026-12-14T15:00:00Z",
    outcome: { requests: 14, sales: 6, refunds: 1, returnedMinor: 3000 },
  };
  const campaignOnlyAgg = {
    product: "hsk-ai",
    level: "campaign",
    campaign: "cmp-hsk-1",
    source: null,
    from: "2026-12-07T15:00:00Z",
    until: "2026-12-14T15:00:00Z",
    outcome: { learners: 99, firstLesson: 50, firstPro: 10 },
  };

  // HSK AI attribution (including double-count block + campaign-level isolation)
  const hskRes = attributeVerifiedOutcomes({
    posts: [dup1.post, dup2.post, hskPost.post],
    records: [dup1.receipt, dup2.receipt, hskPost.receipt],
    productAggregates: [sharedAgg, uniqueHskAgg, campaignOnlyAgg],
  });
  assert.equal(hskRes.postEvidence.length, 3);
  assert.deepEqual(hskRes.doubleCountBlockedKeys, ["cmp-shared|src-shared"]);
  // Shared posts MUST have null learners/firstPro (zero double-counting!)
  assert.equal(hskRes.postEvidence[0].metrics.learners, null);
  assert.equal(hskRes.postEvidence[1].metrics.learners, null);
  // Unique post gets exact verified values, while SHOP metrics stay null
  assert.equal(hskRes.postEvidence[2].metrics.registrations, 20);
  assert.equal(hskRes.postEvidence[2].metrics.learners, 18);
  assert.equal(hskRes.postEvidence[2].metrics.firstLesson, 11);
  assert.equal(hskRes.postEvidence[2].metrics.firstPro, 3);
  assert.equal(hskRes.postEvidence[2].metrics.purchases, null);
  assert.equal(hskRes.postEvidence[2].metrics.refunds, null);
  // Campaign-level totals kept outside post claims
  assert.equal(hskRes.campaignTotals.length, 1);
  assert.equal(hskRes.campaignTotals[0].attributedToSinglePost, false);

  // SHOP attribution separates orders, purchases, refunds, and returnedMinor
  const shopRes = attributeVerifiedOutcomes({
    posts: [shopPost.post],
    records: [shopPost.receipt],
    productAggregates: [uniqueShopAgg],
    shopReadback: true,
  });
  assert.equal(shopRes.postEvidence.length, 1);
  assert.equal(shopRes.postEvidence[0].metrics.orders, 14);
  assert.equal(shopRes.postEvidence[0].metrics.purchases, 6);
  assert.equal(shopRes.postEvidence[0].metrics.refunds, 1);
  assert.equal(shopRes.postEvidence[0].metrics.returnedMinor, 3000);
  assert.equal(shopRes.postEvidence[0].metrics.firstPro, null);
});

test("Task 4.5: bounded single-variable Expert experiment requires equal 7d windows, never auto-applies winners, retires losers, and scopes feedback", () => {
  const n = policy.minimumPostsPerFormat;
  const pairs = Array.from({ length: n * 2 }, (_, i) =>
    makePostAndReceipt(100 + i, {
      views: i < n ? 700 : 1000,
      sharesPer1000Views: 12,
    }),
  );
  const { postEvidence } = attributeVerifiedOutcomes({
    posts: pairs.map((x) => x.post),
    records: pairs.map((x) => x.receipt),
  });

  const exp = registerBoundedExperiment({
    id: "exp-expert-ru-hook-001",
    direction: "professional",
    type: "expert",
    language: "ru",
    platform: "instagram",
    accountId: "6a411e989d9472faae10a430",
    durationBand: "25-29s",
    variable: "hook",
    primaryMetric: "views",
    hypothesis:
      "Scene-first barista opening lifts 7d views vs abstract question opening.",
    controlRef: "Знаешь тысячу слов, а говорить можешь?",
    candidateRef:
      "«Мне, пожалуйста…» Бариста ждёт, а слово «чай» осталось в меню.",
    assignments: pairs.map((x, i) => ({
      sourceHash: x.post.sourceHash,
      arm: i < n ? "A" : "B",
    })),
    registeredAt: "2026-12-05T15:00:00Z",
    budgetCapUsd: 0,
    policy,
  });

  // Positive comparable 7d lift -> owner-review ONLY, never autoApplied
  const win = evaluateBoundedExperiment({
    experiment: exp,
    postEvidence,
    policy,
  });
  assert.equal(win.decision, "owner-review");
  assert.equal(win.ownerDecisionRequired, true);
  assert.equal(win.policyChanged, false);
  assert.equal(win.autoApplied, false);
  assert.equal(win.scopedPlanReturn.language, "ru");
  assert.equal(
    win.scopedPlanReturn.route,
    "instagram:6a411e989d9472faae10a430",
  );

  // Losing candidate (meets minimumViewsPerPost=500, drops views -21.4% and secondary shares) -> retired
  const losingEvidence = postEvidence.map((row, i) =>
    i >= n
      ? {
          ...row,
          metrics: { ...row.metrics, views: 550, sharesPer1000Views: 2 },
        }
      : row,
  );
  const loss = evaluateBoundedExperiment({
    experiment: exp,
    postEvidence: losingEvidence,
    policy,
  });
  assert.equal(loss.decision, "retire-candidate");
  assert.equal(loss.retireForCohort, true);
  assert.equal(loss.policyChanged, false);

  const reblocked = evaluateBoundedExperiment({
    experiment: exp,
    postEvidence,
    policy,
    retiredIdeasByCohort: { [loss.cohortKey]: [exp.idea] },
  });
  assert.equal(reblocked.decision, "blocked-retired-idea");

  // 3-project summary stays <=3 lines and preserves null unobserved values
  const summary = buildThreeProjectSummary({
    kantent: {
      commit: "cc40bc28",
      testsPassed: 1200,
      testsTotal: 1200,
      spendUsd: 0,
    },
    hskAi: { commit: "5b058a1c", redirectsVerified: 24, firstPro: null },
    shop: { commit: "34dcfba0", productRevision: 3, sales: null },
  });
  assert.equal(summary.ownerLines.length, 3);
  assert.equal(summary.projects.kantent.ownerActiveMs, null);
  assert.equal(summary.projects.hskAi.firstPro, null);
  assert.equal(summary.projects.shop.sales, null);
  assert.equal(summary.projects.shop.realOrderCreated, false);
});
