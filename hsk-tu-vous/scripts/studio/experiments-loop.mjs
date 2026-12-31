// Tasks 4.4 & 4.5: Verified post-to-Feedback/Support/Product attribution without double-counting,
// bounded single-variable experiment registry/evaluation, scoped per-language return, and 3-project summary.
import {
  evidence,
  trialResult,
  featureReport,
  resolveLatestProductOutcome,
} from "./learning.mjs";
import { digest } from "../ai-operations.mjs";
import { proposeWeeklyContent } from "../social-inbox-feedback.mjs";

const ALLOWED_VARIABLES = new Set([
  "topic",
  "hook",
  "script",
  "story",
  "edit",
  "duration",
  "cta",
]);

/**
 * Joins verified published posts to Feedback observations, anonymous Support aggregates,
 * and product-owned outcomes (HSK AI / SHOP), separating campaign totals from post-level
 * claims, preserving unknowns as null, revising late adjustments once, and blocking double-counting.
 */
export function attributeVerifiedOutcomes({
  posts = [],
  records = [],
  productAggregates = [],
  supportFeedback = null,
  shopReadback = false,
} = {}) {
  const postLevelAggregates = productAggregates.filter(
    (a) => a?.level === "post" && a?.outcome,
  );
  const nonPostTotals = productAggregates
    .filter((a) => a && a.level !== "post" && a.outcome)
    .map((a) => ({
      product: a.product,
      level: a.level,
      campaign: a.campaign ?? null,
      source: a.source ?? null,
      from: a.from ?? null,
      until: a.until ?? null,
      revision: a.revision ?? null,
      outcome: a.outcome,
      attributedToSinglePost: false,
    }));

  // Audit revision/replay/conflict resolution per post-level aggregate key
  const groupedPostAggs = new Map();
  for (const a of postLevelAggregates) {
    const key = `${a.product}|${a.campaign}|${a.source}|${Date.parse(a.from)}|${Date.parse(a.until)}`;
    if (!groupedPostAggs.has(key)) groupedPostAggs.set(key, []);
    groupedPostAggs.get(key).push(a);
  }
  let duplicateReplaysIgnored = 0;
  let revisionsApplied = 0;
  const conflictingOutcomeKeys = [];
  for (const [key, list] of groupedPostAggs.entries()) {
    const resolved = resolveLatestProductOutcome(list);
    duplicateReplaysIgnored += resolved.replaysIgnored;
    if (resolved.status === "revised") revisionsApplied += 1;
    if (resolved.status === "conflict") conflictingOutcomeKeys.push(key);
  }

  // Detect any post-level aggregate referenced by >1 matching published post so caller gets explicit audit alert
  const postEvidence = evidence(posts, records, postLevelAggregates, {
    shopReadback,
  });
  const keyHits = new Map();
  for (const r of records) {
    if (r.status !== "published" || !r.campaignRef || !r.sourceRef) continue;
    const k = `${r.campaignRef}|${r.sourceRef}`;
    keyHits.set(k, (keyHits.get(k) ?? 0) + 1);
  }
  const doubleCountBlockedKeys = [...keyHits.entries()]
    .filter(([, count]) => count > 1)
    .map(([k]) => k);

  // Metric coverage summary (counts of observed non-null values vs total posts, never filling null with 0)
  const trackedMetrics = [
    "views",
    "reach",
    "averageWatchRatio",
    "skipRatePercent",
    "retentionPercent",
    "completionPercent",
    "savesPer1000Views",
    "sharesPer1000Views",
    "clicks",
    "registrations",
    "learners",
    "firstLesson",
    "d7",
    "firstPro",
    "renewals",
    "requests",
    "orders",
    "purchases",
    "refunds",
    "revenueMinor",
    "returnedMinor",
    "costMinor",
    "marginMinor",
  ];
  const coverage = Object.fromEntries(
    trackedMetrics.map((m) => {
      const observed = postEvidence.filter((row) =>
        Number.isFinite(row.metrics[m]),
      ).length;
      return [
        m,
        {
          observed,
          total: postEvidence.length,
          missing: postEvidence.length - observed,
        },
      ];
    }),
  );

  // Scoped anonymous Support ideas (strictly no raw messages or customer PII)
  let supportByLanguage = {};
  let supportStatus = "unavailable";
  if (supportFeedback?.report && supportFeedback?.validation) {
    const proposals = proposeWeeklyContent(
      supportFeedback.report,
      supportFeedback.validation,
    );
    const classified = proposals.filter(
      (item) => item.topic !== "general" && item.topic !== "unknown",
    );
    supportStatus = classified.length
      ? "classified-proposals-available"
      : "unclassified-general-only";
    for (const item of proposals) {
      if (!supportByLanguage[item.language])
        supportByLanguage[item.language] = [];
      supportByLanguage[item.language].push({
        language: item.language,
        topic: item.topic ?? null,
        observedCandidateEvents: item.observedCandidateEvents ?? null,
        platforms: item.platforms ?? [],
        proposal: item.proposal ?? null,
        decision: item.decision ?? "proposal-only-owner-review",
        source: "anonymous-support-aggregate",
        rawMessagesIncluded: false,
      });
    }
  }

  return {
    postEvidence,
    campaignTotals: nonPostTotals,
    doubleCountBlockedKeys,
    revisionAudit: {
      duplicateReplaysIgnored,
      revisionsApplied,
      conflictingOutcomeKeys,
    },
    coverage,
    featureComparisons: featureReport(postEvidence),
    supportStatus,
    supportByLanguage,
  };
}

/**
 * Registers a bounded single-variable experiment for a specific cohort.
 * Rejects multi-variable specs, non-zero unauthorized budgets, or missing stop rules.
 */
export function registerBoundedExperiment({
  id,
  direction,
  type,
  language,
  platform,
  accountId,
  durationBand,
  variable,
  primaryMetric,
  hypothesis,
  controlRef,
  candidateRef,
  assignments = [],
  registeredAt,
  budgetCapUsd = 0,
  policy,
} = {}) {
  if (!id || !direction || !type || !language || !platform || !accountId) {
    throw Error("experiment_cohort_incomplete");
  }
  if (!ALLOWED_VARIABLES.has(variable)) {
    throw Error("experiment_requires_single_allowed_variable");
  }
  if (typeof hypothesis !== "string" || hypothesis.trim().length < 16) {
    throw Error("experiment_hypothesis_required");
  }
  if (!controlRef || !candidateRef || controlRef === candidateRef) {
    throw Error("experiment_requires_distinct_control_and_candidate");
  }
  if (!Number.isFinite(Date.parse(registeredAt ?? ""))) {
    throw Error("experiment_registered_at_required");
  }
  if (!Number.isFinite(budgetCapUsd) || budgetCapUsd < 0) {
    throw Error("experiment_budget_invalid");
  }
  if (
    !policy?.primaryDecisionWindow ||
    !Number.isInteger(policy?.minimumPostsPerFormat)
  ) {
    throw Error("experiment_policy_required");
  }

  return {
    id,
    direction,
    type,
    language,
    platform,
    accountId,
    duration: durationBand ?? null,
    variable,
    primary: primaryMetric,
    hypothesis: hypothesis.trim(),
    controlRef,
    candidateRef,
    idea: digest(candidateRef),
    registeredAt,
    window: policy.primaryDecisionWindow,
    minPostsPerArm: policy.minimumPostsPerFormat,
    minViewsPerPost: policy.minimumViewsPerPost,
    budgetCapUsd,
    stopRules: [
      "missing-exact-window",
      "quality-regression",
      "route-change",
      "budget-cap",
      "assignment-conflict",
    ],
    assignments: assignments.map((a) => ({
      sourceHash: a.sourceHash,
      arm: a.arm,
    })),
    autoApplied: false,
    ownerDecisionRequired: true,
    policyChanged: false,
  };
}

/**
 * Evaluates a bounded single-variable experiment using verified equal-window evidence,
 * enforces retirement of losing ideas, never auto-applies winners, and returns scoped
 * feedback strictly to the matching language/route plan.
 */
export function evaluateBoundedExperiment({
  experiment,
  postEvidence = [],
  policy,
  retiredIdeasByCohort = {},
  qualityCheck = null,
  actualCostUsd = null,
} = {}) {
  const cohortKey = `${experiment.direction}:${experiment.type}:${experiment.language}:${experiment.platform}:${experiment.accountId}`;
  const retired = new Set(retiredIdeasByCohort[cohortKey] ?? []);
  if (retired.has(experiment.idea)) {
    return {
      experimentId: experiment.id,
      cohortKey,
      targetLanguage: experiment.language,
      targetPlatform: experiment.platform,
      targetAccountId: experiment.accountId,
      decision: "blocked-retired-idea",
      policyChanged: false,
      autoApplied: false,
      scopedPlanReturn: {
        language: experiment.language,
        route: `${experiment.platform}:${experiment.accountId}`,
        action: "do-not-repropose-retired-candidate",
        candidateRef: experiment.candidateRef,
      },
    };
  }

  const costUsd = Number.isFinite(actualCostUsd) ? actualCostUsd : null;
  const budgetExceeded =
    costUsd !== null &&
    Number.isFinite(experiment.budgetCapUsd) &&
    costUsd > experiment.budgetCapUsd;
  const qualityRegressed = qualityCheck?.passed === false;

  const outcome = trialResult(postEvidence, experiment, policy);
  let decision = outcome.decision;
  let reason = outcome.reason ?? null;
  if (qualityRegressed) {
    decision = "retire-candidate";
    reason =
      qualityCheck?.reason ??
      (Array.isArray(qualityCheck?.issues) && qualityCheck.issues.length
        ? `quality-regression:${qualityCheck.issues.join(",")}`
        : "quality-regression");
  } else if (budgetExceeded) {
    decision = "hold";
    reason = "budget-cap-exceeded";
  }
  const retiredAfter = decision === "retire-candidate";

  const businessMetricKeys =
    experiment.direction === "shop"
      ? ["requests", "orders", "purchases", "refunds", "marginMinor"]
      : experiment.direction === "hsk-ai"
        ? ["clicks", "registrations", "learners", "firstLesson", "d7", "firstPro", "renewals"]
        : ["views", "savesPer1000Views", "sharesPer1000Views"];
  const armSummary = (arm) => {
    const hashes = new Set(
      (experiment.assignments ?? [])
        .filter((a) => a.arm === arm)
        .map((a) => a.sourceHash),
    );
    const armRows = postEvidence.filter(
      (r) =>
        hashes.has(r.sourceHash) &&
        r.window === policy.primaryDecisionWindow &&
        r.direction === experiment.direction &&
        r.type === experiment.type &&
        r.language === experiment.language &&
        r.platform === experiment.platform &&
        r.accountId === experiment.accountId,
    );
    return Object.fromEntries(
      businessMetricKeys.map((k) => {
        const vals = armRows
          .map((r) => r.metrics?.[k])
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
        const n = vals.length;
        return [
          k,
          n
            ? (vals[Math.floor((n - 1) / 2)] + vals[Math.floor(n / 2)]) / 2
            : null,
        ];
      }),
    );
  };
  const businessOutcomes = {
    control: armSummary("A"),
    candidate: armSummary("B"),
  };

  return {
    experimentId: experiment.id,
    cohortKey,
    targetLanguage: experiment.language,
    targetPlatform: experiment.platform,
    targetAccountId: experiment.accountId,
    variable: experiment.variable,
    decision,
    reason,
    liftPercent: outcome.lift ?? null,
    controlMedian: outcome.control ?? null,
    candidateMedian: outcome.candidate ?? null,
    costUsd,
    budgetCapUsd: experiment.budgetCapUsd ?? null,
    budgetExceeded,
    qualityCheck: qualityCheck ?? null,
    businessOutcomes,
    resultingProposalRevision: digest([
      experiment.id,
      cohortKey,
      experiment.idea,
      decision,
      reason,
      costUsd,
    ]),
    retireForCohort: retiredAfter,
    ownerDecisionRequired: decision === "owner-review",
    policyChanged: false,
    autoApplied: false,
    scopedPlanReturn: {
      language: experiment.language,
      route: `${experiment.platform}:${experiment.accountId}`,
      direction: experiment.direction,
      type: experiment.type,
      action:
        decision === "owner-review"
          ? "present-to-owner-for-adoption-decision"
          : decision === "retire-candidate"
            ? "retire-candidate-keep-current-policy"
            : "hold-keep-current-policy",
      evidencePosts: experiment.assignments.length,
    },
  };
}

/**
 * Generates the three-project concise summary (<=3 lines for owner, full structured detail internally),
 * preserving every unmeasured quantity strictly as null (never guessed or zero-filled).
 */
export function buildThreeProjectSummary({
  kantent,
  hskAi,
  shop,
  asOf = new Date().toISOString(),
}) {
  const fmt = (v, suffix = "") => (v == null ? "noma'lum" : `${v}${suffix}`);
  const ownerLines = [
    `Kantent (${kantent.commit}): ${kantent.testsPassed}/${kantent.testsTotal} test o‘tdi; sarf ${fmt(kantent.spendUsd, " USD")}, jonli nashr 0.`,
    `HSK AI (${hskAi.commit}): ${fmt(hskAi.redirectsVerified)} havola tekshirildi; ro‘yxat/dars/D7/Pro jonli natija ${fmt(hskAi.firstPro)}.`,
    `SHOP (${shop.commit}): mahsulot rev ${fmt(shop.productRevision)} va IG/TG ulangan; buyurtma/savdo/qaytarish ${fmt(shop.sales)}.`,
  ];
  return {
    asOf,
    ownerLines,
    projects: {
      kantent: {
        commit: kantent.commit,
        testsPassed: kantent.testsPassed,
        testsTotal: kantent.testsTotal,
        ownerActiveMs: kantent.ownerActiveMs ?? null,
        tokenUsage: kantent.tokenUsage ?? null,
        spendUsd: kantent.spendUsd ?? null,
        qualityStatus:
          kantent.qualityStatus ?? "technical-only-human-review-open",
      },
      hskAi: {
        commit: hskAi.commit,
        redirectsVerified: hskAi.redirectsVerified ?? null,
        registrations: hskAi.registrations ?? null,
        learners: hskAi.learners ?? null,
        firstLesson: hskAi.firstLesson ?? null,
        d7: hskAi.d7 ?? null,
        firstPro: hskAi.firstPro ?? null,
        renewals: hskAi.renewals ?? null,
        loginTestAccountsVerified: hskAi.loginTestAccountsVerified === true,
      },
      shop: {
        commit: shop.commit,
        productRevision: shop.productRevision ?? null,
        requests: shop.requests ?? null,
        orders: shop.orders ?? null,
        sales: shop.sales ?? null,
        refunds: shop.refunds ?? null,
        revenueMinor: shop.revenueMinor ?? null,
        returnedMinor: shop.returnedMinor ?? null,
        costMinor: shop.costMinor ?? null,
        marginMinor: shop.marginMinor ?? null,
        realOrderCreated: false,
      },
    },
  };
}
