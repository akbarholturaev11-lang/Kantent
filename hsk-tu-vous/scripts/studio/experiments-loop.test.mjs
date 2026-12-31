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
import { resolveLatestProductOutcome } from "./learning.mjs";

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

  // One unique HSK AI post with learners ONLY (registrations must stay null, never copied from learners!)
  const hskLearnersOnlyPost = makePostAndReceipt(5, {
    contentId: "lesson-2",
    contentType: "lesson",
    campaignRef: "cmp-hsk-2",
    sourceRef: "src-hsk-2",
  });

  const sharedAgg = {
    product: "hsk-ai",
    level: "post",
    revision: 1,
    asOf: "2026-12-14T16:00:00Z",
    campaign: "cmp-shared",
    source: "src-shared",
    from: "2026-12-07T15:00:00Z",
    until: "2026-12-14T15:00:00Z",
    outcome: { learners: 12, firstLesson: 9, firstPro: 2 },
  };
  const uniqueHskAgg = {
    product: "hsk-ai",
    level: "post",
    revision: 1,
    asOf: "2026-12-14T16:00:00Z",
    campaign: "cmp-hsk-1",
    source: "src-hsk-1",
    from: "2026-12-07T15:00:00Z",
    until: "2026-12-14T15:00:00Z",
    outcome: {
      registrations: 20,
      learners: 18,
      firstLesson: 11,
      d7: 7,
      firstPro: 3,
      renewals: 1,
    },
  };
  const learnersOnlyHskAgg = {
    product: "hsk-ai",
    level: "post",
    revision: 1,
    asOf: "2026-12-14T16:00:00Z",
    campaign: "cmp-hsk-2",
    source: "src-hsk-2",
    from: "2026-12-07T15:00:00Z",
    until: "2026-12-14T15:00:00Z",
    outcome: { learners: 15, firstLesson: 8, d7: 4, firstPro: 1, renewals: 0 },
  };
  // SHOP rev 1 sale followed by rev 2 late refund + duplicate replay of rev 2
  const uniqueShopAggRev1 = {
    product: "shop",
    level: "post",
    revision: 1,
    asOf: "2026-12-14T16:00:00Z",
    campaign: "cmp-shop-1",
    source: "src-shop-1",
    from: "2026-12-07T15:00:00Z",
    until: "2026-12-14T15:00:00Z",
    outcome: {
      requests: 14,
      convertedRequests: 9,
      sales: 6,
      refunds: 0,
      revenueMinor: 18000,
      returnedMinor: 0,
      costMinor: 9000,
    },
  };
  const uniqueShopAggRev2LateRefund = {
    ...uniqueShopAggRev1,
    revision: 2,
    asOf: "2026-12-15T16:00:00Z",
    outcome: {
      requests: 14,
      convertedRequests: 9,
      sales: 6,
      refunds: 1,
      revenueMinor: 18000,
      returnedMinor: 3000,
      costMinor: 9000,
    },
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

  // HSK AI attribution (including double-count block + campaign-level isolation + separate learners vs registrations)
  const hskRes = attributeVerifiedOutcomes({
    posts: [dup1.post, dup2.post, hskPost.post, hskLearnersOnlyPost.post],
    records: [
      dup1.receipt,
      dup2.receipt,
      hskPost.receipt,
      hskLearnersOnlyPost.receipt,
    ],
    productAggregates: [
      sharedAgg,
      uniqueHskAgg,
      learnersOnlyHskAgg,
      campaignOnlyAgg,
    ],
  });
  assert.equal(hskRes.postEvidence.length, 4);
  assert.deepEqual(hskRes.doubleCountBlockedKeys, ["cmp-shared|src-shared"]);
  // Shared posts MUST have null learners/firstPro (zero double-counting!)
  assert.equal(hskRes.postEvidence[0].metrics.learners, null);
  assert.equal(hskRes.postEvidence[1].metrics.learners, null);
  // Unique post gets exact verified values including d7 & renewals, while SHOP metrics stay null
  assert.equal(hskRes.postEvidence[2].metrics.registrations, 20);
  assert.equal(hskRes.postEvidence[2].metrics.learners, 18);
  assert.equal(hskRes.postEvidence[2].metrics.firstLesson, 11);
  assert.equal(hskRes.postEvidence[2].metrics.d7, 7);
  assert.equal(hskRes.postEvidence[2].metrics.firstPro, 3);
  assert.equal(hskRes.postEvidence[2].metrics.renewals, 1);
  assert.equal(hskRes.postEvidence[2].metrics.purchases, null);
  assert.equal(hskRes.postEvidence[2].metrics.refunds, null);
  // Learners-only aggregate MUST keep registrations === null (never copy learners!)
  assert.equal(hskRes.postEvidence[3].metrics.learners, 15);
  assert.equal(hskRes.postEvidence[3].metrics.registrations, null);
  assert.equal(hskRes.coverage.registrations.observed, 1);
  assert.equal(hskRes.coverage.learners.observed, 2);
  // Campaign-level totals kept outside post claims
  assert.equal(hskRes.campaignTotals.length, 1);
  assert.equal(hskRes.campaignTotals[0].attributedToSinglePost, false);

  // SHOP attribution separates requests, orders, purchases, refunds, revenue, cost & margin;
  // revises late refund ONCE even when replayed!
  const shopRes = attributeVerifiedOutcomes({
    posts: [shopPost.post],
    records: [shopPost.receipt],
    productAggregates: [
      uniqueShopAggRev1,
      uniqueShopAggRev2LateRefund,
      { ...uniqueShopAggRev2LateRefund },
    ],
    shopReadback: true,
  });
  assert.equal(shopRes.postEvidence.length, 1);
  assert.equal(shopRes.revisionAudit.revisionsApplied, 1);
  assert.equal(shopRes.revisionAudit.duplicateReplaysIgnored, 1);
  assert.deepEqual(shopRes.revisionAudit.conflictingOutcomeKeys, []);
  assert.equal(shopRes.postEvidence[0].metrics.requests, 14);
  assert.equal(shopRes.postEvidence[0].metrics.orders, 9);
  assert.equal(shopRes.postEvidence[0].metrics.purchases, 6);
  assert.equal(shopRes.postEvidence[0].metrics.refunds, 1);
  assert.equal(shopRes.postEvidence[0].metrics.revenueMinor, 18000);
  assert.equal(shopRes.postEvidence[0].metrics.returnedMinor, 3000);
  assert.equal(shopRes.postEvidence[0].metrics.costMinor, 9000);
  assert.equal(shopRes.postEvidence[0].metrics.marginMinor, 6000);
  assert.equal(shopRes.postEvidence[0].metrics.firstPro, null);

  // Conflicting outcomes at the exact same revision fail closed (null, never guessed)
  const conflictRes = attributeVerifiedOutcomes({
    posts: [shopPost.post],
    records: [shopPost.receipt],
    productAggregates: [
      uniqueShopAggRev2LateRefund,
      {
        ...uniqueShopAggRev2LateRefund,
        outcome: { ...uniqueShopAggRev2LateRefund.outcome, refunds: 2 },
      },
    ],
    shopReadback: true,
  });
  assert.equal(conflictRes.postEvidence[0].metrics.refunds, null);
  assert.equal(conflictRes.revisionAudit.conflictingOutcomeKeys.length, 1);

  // Missing costMinor keeps marginMinor strictly null
  const missingCostRes = attributeVerifiedOutcomes({
    posts: [shopPost.post],
    records: [shopPost.receipt],
    productAggregates: [
      {
        ...uniqueShopAggRev2LateRefund,
        outcome: { ...uniqueShopAggRev2LateRefund.outcome, costMinor: null },
      },
    ],
    shopReadback: true,
  });
  assert.equal(missingCostRes.postEvidence[0].metrics.revenueMinor, 18000);
  assert.equal(missingCostRes.postEvidence[0].metrics.costMinor, null);
  assert.equal(missingCostRes.postEvidence[0].metrics.marginMinor, null);
});

test("Task 4.4: maps anonymous Support aggregates by language without raw messages and distinguishes unclassified general-only reports", () => {
  const mkSupport = (topic, candidates) => ({
    report: {
      schemaVersion: 1,
      source: "support-d1-observed-inbox",
      window: {
        start: "2026-12-24T00:00:00.000Z",
        endExclusive: "2026-12-31T00:00:00.000Z",
        basis: "local-received-cohort-UTC",
      },
      coverage: "observed-only-not-provider-complete",
      counts: {
        observed_events: candidates,
        exact_candidates: candidates,
        previously_answered: 0,
        review_or_blocked: 0,
        verified_public: 0,
        verified_dm: 0,
        unresolved_actions: 0,
      },
      groups: [
        {
          platform: "instagram",
          language: "uz",
          channel: "comment",
          topic,
          observed_events: candidates,
          exact_candidates: candidates,
          previously_answered: 0,
          review_or_blocked: 0,
          verified_public: 0,
          verified_dm: 0,
          unresolved_actions: 0,
        },
      ],
      ai: { reservedCalls: 0, reservedNeurons: 0 },
      unknown: {
        totalProviderInbound: null,
        uniquePeople: null,
        manualReplies: null,
        responseLatency: null,
        individualClicks: null,
        reminderOutcomes: null,
        signups: null,
        firstLessons: null,
        proPurchases: null,
      },
      generatedAt: "2026-12-31T01:00:00.000Z",
    },
    validation: {
      authenticated: true,
      expectedEnd: "2026-12-31T00:00:00.000Z",
      now: Date.parse("2026-12-31T02:00:00.000Z"),
    },
  });

  const classified = attributeVerifiedOutcomes({
    supportFeedback: mkSupport("android", 4),
  });
  assert.equal(classified.supportStatus, "classified-proposals-available");
  assert.equal(classified.supportByLanguage.uz.length, 1);
  assert.equal(classified.supportByLanguage.uz[0].topic, "android");
  assert.equal(classified.supportByLanguage.uz[0].observedCandidateEvents, 4);
  assert.deepEqual(classified.supportByLanguage.uz[0].platforms, ["instagram"]);
  assert.match(classified.supportByLanguage.uz[0].proposal, /Android/);
  assert.equal(classified.supportByLanguage.uz[0].rawMessagesIncluded, false);

  const generalOnly = attributeVerifiedOutcomes({
    supportFeedback: mkSupport("general", 5),
  });
  assert.equal(generalOnly.supportStatus, "unclassified-general-only");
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

  // Quality regression forces candidate retirement even if views lifted
  const qualityFail = evaluateBoundedExperiment({
    experiment: exp,
    postEvidence,
    policy,
    qualityCheck: { passed: false, issues: ["caption-clip"] },
    actualCostUsd: 0,
  });
  assert.equal(qualityFail.decision, "retire-candidate");
  assert.equal(qualityFail.reason, "quality-regression:caption-clip");
  assert.equal(qualityFail.retireForCohort, true);
  assert.equal(qualityFail.ownerDecisionRequired, false);

  // Budget cap exceedance holds the candidate without promoting
  const budgetStop = evaluateBoundedExperiment({
    experiment: exp,
    postEvidence,
    policy,
    qualityCheck: { passed: true, issues: [] },
    actualCostUsd: 0.25,
  });
  assert.equal(budgetStop.decision, "hold");
  assert.equal(budgetStop.reason, "budget-cap-exceeded");
  assert.equal(budgetStop.budgetExceeded, true);
  assert.equal(budgetStop.ownerDecisionRequired, false);
  assert.match(budgetStop.resultingProposalRevision, /^[a-f0-9]{64}$/);

  // 3-project summary stays <=3 lines, reflects dynamic redirects, and preserves null unobserved values
  const summary = buildThreeProjectSummary({
    kantent: {
      commit: "cc40bc28",
      testsPassed: 1200,
      testsTotal: 1200,
      spendUsd: 0,
    },
    hskAi: { commit: "5b058a1c", redirectsVerified: 15, firstPro: null },
    shop: { commit: "34dcfba0", productRevision: 3, sales: null },
  });
  assert.equal(summary.ownerLines.length, 3);
  assert.match(summary.ownerLines[1], /15 havola/);
  assert.equal(summary.projects.kantent.ownerActiveMs, null);
  assert.equal(summary.projects.hskAi.firstPro, null);
  assert.equal(summary.projects.hskAi.d7, null);
  assert.equal(summary.projects.shop.sales, null);
  assert.equal(summary.projects.shop.requests, null);
  assert.equal(summary.projects.shop.realOrderCreated, false);
});

test("Task 4.4: resolveLatestProductOutcome deduplicates polling replays at same revision and fails closed on conflicting payloads at the same revision", () => {
  const base = {
    product: "shop",
    level: "post",
    campaign: "cmp-1",
    source: "src-1",
    from: "2026-12-07T15:00:00Z",
    until: "2026-12-14T15:00:00Z",
    revision: 2,
  };
  // Identical (revision, outcome) polled twice at different asOf timestamps -> single replay ignored, NOT a revision or conflict
  const polledTwice = resolveLatestProductOutcome([
    { ...base, asOf: "2026-12-14T16:00:00Z", outcome: { orders: 5, sales: 4 } },
    { ...base, asOf: "2026-12-14T17:00:00Z", outcome: { orders: 5, sales: 4 } },
  ]);
  assert.equal(polledTwice.status, "resolved");
  assert.equal(polledTwice.replaysIgnored, 1);
  assert.equal(polledTwice.revisionsSuperseded, 0);
  assert.equal(polledTwice.matched?.outcome.orders, 5);

  // Two conflicting outcomes claiming the EXACT same revision (even with different asOf) -> fail closed as conflict!
  const sameRevConflict = resolveLatestProductOutcome([
    { ...base, asOf: "2026-12-14T16:00:00Z", outcome: { orders: 5, sales: 4 } },
    { ...base, asOf: "2026-12-14T17:00:00Z", outcome: { orders: 3, sales: 2 } },
  ]);
  assert.equal(sameRevConflict.status, "conflict");
  assert.equal(sameRevConflict.matched, null);
});
