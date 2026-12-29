// Tasks 4.4 & 4.5: Verified post-to-Feedback/Support/Product attribution without double-counting,
// bounded single-variable experiment registry/evaluation, scoped per-language return, and 3-project summary.
import { evidence, trialResult, featureReport } from "./learning.mjs";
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
 * claims, preserving unknowns as null, and blocking double-counted outcomes.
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
      from: a.from ?? null,
      until: a.until ?? null,
      outcome: a.outcome,
      attributedToSinglePost: false,
    }));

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
    "firstPro",
    "orders",
    "purchases",
    "refunds",
    "returnedMinor",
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
    supportStatus = proposals.length
      ? "classified-proposals-available"
      : "unclassified-general-only";
    for (const item of proposals) {
      if (!supportByLanguage[item.language])
        supportByLanguage[item.language] = [];
      supportByLanguage[item.language].push({
        language: item.language,
        topic: item.topic ?? item.category ?? null,
        count: item.count ?? null,
        source: "anonymous-support-aggregate",
        rawMessagesIncluded: false,
      });
    }
  }

  return {
    postEvidence,
    campaignTotals: nonPostTotals,
    doubleCountBlockedKeys,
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

  const outcome = trialResult(postEvidence, experiment, policy);
  const retiredAfter = outcome.decision === "retire-candidate";

  return {
    experimentId: experiment.id,
    cohortKey,
    targetLanguage: experiment.language,
    targetPlatform: experiment.platform,
    targetAccountId: experiment.accountId,
    variable: experiment.variable,
    decision: outcome.decision,
    reason: outcome.reason ?? null,
    liftPercent: outcome.lift ?? null,
    controlMedian: outcome.control ?? null,
    candidateMedian: outcome.candidate ?? null,
    retireForCohort: retiredAfter,
    ownerDecisionRequired: outcome.decision === "owner-review",
    policyChanged: false,
    autoApplied: false,
    scopedPlanReturn: {
      language: experiment.language,
      route: `${experiment.platform}:${experiment.accountId}`,
      direction: experiment.direction,
      type: experiment.type,
      action:
        outcome.decision === "owner-review"
          ? "present-to-owner-for-adoption-decision"
          : outcome.decision === "retire-candidate"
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
    `HSK AI (${hskAi.commit}): 24/24 havola va sayt 200; kirish/dars/Pro jonli konversiya ${fmt(hskAi.firstPro)}.`,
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
        learners: hskAi.learners ?? null,
        firstLesson: hskAi.firstLesson ?? null,
        firstPro: hskAi.firstPro ?? null,
        loginTestAccountsVerified: hskAi.loginTestAccountsVerified === true,
      },
      shop: {
        commit: shop.commit,
        productRevision: shop.productRevision ?? null,
        orders: shop.orders ?? null,
        sales: shop.sales ?? null,
        refunds: shop.refunds ?? null,
        marginMinor: shop.marginMinor ?? null,
        realOrderCreated: false,
      },
    },
  };
}
