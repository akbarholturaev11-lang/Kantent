import { standing } from "./results.mjs";
import { control, platformAdvice } from "./platform-adaptation.mjs";
import { read } from "./base.mjs";
import {
  normalizeUsername,
  validatePublicationMapping,
} from "../content-attribution.mjs";
import { digest } from "../ai-operations.mjs";

export const directionOf = (type) =>
  type === "expert" ? "professional" : type === "shop" ? "shop" : "hsk-ai";
const metricNames = [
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
  "firstPro",
  "orders",
  "purchases",
  "refunds",
  "returnedMinor",
  "commentsPer1000Views",
  "followsPer1000Views",
];
export function evidence(
  posts,
  records,
  products = [],
  { shopReadback = false } = {},
) {
  const rows = [];
  const productOutcomeKey = (a) =>
    `${a.product}|${a.campaign}|${a.source}|${Date.parse(a.from)}|${Date.parse(a.until)}`;
  const outcomeUseCount = new Map();
  const resolvedPairs = [];
  for (const p of posts) {
    const matches = records.filter(
      (r) =>
        r.status === "published" &&
        r.platform === p.platform &&
        r.platformPostId === p.postId &&
        normalizeUsername(r.accountUsername) ===
          normalizeUsername(p.accountUsername) &&
        r.accountId === p.accountId &&
        r.content?.id === p.contentId &&
        r.content?.language === p.language &&
        r.content?.sourceHash === p.sourceHash &&
        r.content?.type === p.contentType &&
        (shopReadback
          ? r.content.type === "shop"
          : !validatePublicationMapping(r).length),
    );
    if (matches.length !== 1) continue;
    const [receipt] = matches;
    const productMatches = products.filter(
      (a) =>
        a.product === (p.contentType === "shop" ? "shop" : "hsk-ai") &&
        a.level === "post" &&
        a.source &&
        a.campaign &&
        a.campaign === receipt.campaignRef &&
        a.source === receipt.sourceRef &&
        a.outcome &&
        Date.parse(a.from) === Date.parse(p.publishedAt) &&
        Date.parse(a.until) === Date.parse(p.windowEnd),
    );
    const matchedProduct =
      productMatches.length === 1 ? productMatches[0] : null;
    const matchedKey = matchedProduct
      ? productOutcomeKey(matchedProduct)
      : null;
    if (matchedKey) {
      outcomeUseCount.set(
        matchedKey,
        (outcomeUseCount.get(matchedKey) ?? 0) + 1,
      );
    }
    resolvedPairs.push({ p, receipt, matchedProduct, matchedKey });
  }
  for (const { p, receipt, matchedProduct, matchedKey } of resolvedPairs) {
    const metrics = Object.fromEntries(
      metricNames.map((k) => [k, p[k] ?? null]),
    );
    for (const k of [
      "registrations",
      "learners",
      "firstLesson",
      "firstPro",
      "orders",
      "purchases",
      "refunds",
      "returnedMinor",
    ])
      metrics[k] = null;
    // Strict 1-to-1 uniqueness: never double-count the same product outcome across two posts.
    const uniqueProduct =
      matchedProduct && matchedKey && outcomeUseCount.get(matchedKey) === 1
        ? matchedProduct
        : null;
    if (uniqueProduct?.product === "shop") {
      metrics.orders = uniqueProduct.outcome.requests ?? null;
      metrics.purchases = uniqueProduct.outcome.sales ?? null;
      metrics.refunds = uniqueProduct.outcome.refunds ?? null;
      metrics.returnedMinor = uniqueProduct.outcome.returnedMinor ?? null;
    }
    if (uniqueProduct?.product === "hsk-ai") {
      metrics.registrations =
        uniqueProduct.outcome.registrations ??
        uniqueProduct.outcome.learners ??
        null;
      for (const k of ["learners", "firstLesson", "firstPro"])
        metrics[k] = uniqueProduct.outcome[k] ?? null;
    }
    const {
      hookFormat,
      hookText,
      visualStyle,
      scriptSha256,
      storytellingPattern,
    } = receipt.creative ?? {};
    rows.push({
      direction: directionOf(p.contentType),
      type: p.contentType,
      language: p.language,
      platform: p.platform,
      account: p.accountUsername,
      accountId: p.accountId,
      window: p.window,
      observedAt: p.observedAt,
      publishedAt: p.publishedAt,
      postId: p.postId,
      sourceHash: p.sourceHash,
      primary: p.goalPrimaryMetric,
      destinationValid:
        receipt.destinationValid !== false &&
        receipt.linkReadback?.active !== false,
      metrics,
      features: {
        topic: p.contentId,
        hook: hookFormat ?? hookText ?? null,
        script: scriptSha256 ?? null,
        story: storytellingPattern ?? null,
        edit: visualStyle ?? p.effectStyle ?? null,
        duration: p.durationBand,
        cta: receipt.ctaExperimentId ?? receipt.endingPolicy ?? null,
      },
    });
  }
  return rows;
}
export const scope = (r) => [
  r.direction,
  r.type,
  r.language,
  r.platform,
  r.accountId,
  r.window,
];
// Expert and product posts use their registered fixed window. A SKU and
// format can have several scripts, and one script can have several receipts.
export function fixedWindowAdvice(
  rows,
  route,
  policy,
  rules = read("content/studio/scenario-policy.json"),
) {
  if (
    !route.accountId ||
    !route.primary ||
    route.window === "lifetime" ||
    route.window !== policy.primaryDecisionWindow
  )
    return control("missing-fixed-window-or-goal");
  const posts = rows
    .filter(
      (r) =>
        r.direction === route.direction &&
        r.language === route.language &&
        r.type === route.type &&
        r.window === route.window &&
        r.primary === route.primary &&
        r.features.topic === route.topic &&
        r.accountId &&
        r.postId &&
        r.sourceHash,
    )
    .map((r) => ({
      key: JSON.stringify([r.platform, r.accountId, r.postId]),
      account: JSON.stringify([r.platform, r.accountId]),
      contentId: r.features.script || r.sourceHash,
      publishedAt: Date.parse(r.publishedAt),
      metrics: r.metrics,
      platform: r.platform,
      accountId: r.accountId,
      eligible:
        r.metrics.views >= policy.minimumViewsPerPost &&
        r.destinationValid !== false &&
        !r.incomplete,
    }));
  const groups = new Map();
  const pool = posts.filter(
    (p) => p.eligible && Number.isFinite(p.publishedAt),
  );
  for (const p of posts) {
    const rank = (metric) => standing(p, metric, pool, rules.neighbours);
    if (!groups.has(p.contentId))
      groups.set(p.contentId, { id: p.contentId, routes: [] });
    groups.get(p.contentId).routes.push({
      platform: p.platform,
      accountId: p.accountId,
      publishedAt: p.publishedAt,
      eligible: p.eligible,
      goal: rank(route.primary),
      start: rank("skipRatePercent"),
      watch: rank("averageWatchRatio"),
    });
  }
  return platformAdvice([...groups.values()], route, rules);
}

export function nextDraft(brief, rows, route, policy, advice) {
  const signal =
    rows
      .filter(
        (r) =>
          JSON.stringify(scope(r)) ===
            JSON.stringify(scope({ ...route, ...brief })) &&
          r.features.topic === route.topic &&
          r.primary === route.primary,
      )
      .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0] ??
    null;
  const adaptation =
    advice ?? fixedWindowAdvice(rows, { ...route, ...brief }, policy);
  const tryScene =
    adaptation.action === "propose-trial" &&
    adaptation.variable === "opening" &&
    !!brief.opening &&
    brief.opening !== brief.control;
  const proposed = [
    tryScene ? brief.opening : brief.control,
    brief.body,
    brief.close,
  ];
  return {
    status:
      signal || adaptation.matched ? "proposal-only" : "no-matched-evidence",
    adaptation,
    direction: brief.direction,
    language: brief.language,
    source: signal,
    script: proposed,
    actions: brief.actions,
    variable: adaptation.variable,
    changed: tryScene,
    original: brief.control,
    previousPublishedHook: signal?.features.hook ?? null,
    trial: {
      primary: route.primary ?? null,
      window: policy.primaryDecisionWindow,
      maxPerArm: policy.minimumPostsPerFormat,
      minViews: policy.minimumViewsPerPost,
      stop: [
        "missing-window",
        "quality-regression",
        "route-change",
        "budget-cap",
        "assignment-conflict",
      ],
    },
    approval: null,
    calendarChanged: false,
    decision: "no-automatic-winner",
    revision: digest([signal, brief, route, policy, adaptation]),
  };
}

// A comparison needs a preregistered test, one account and one fixed-age cohort.
// The caller passes the validated and deduplicated publication evidence, never lifetime estimates.
export function trialResult(rows, test, policy) {
  const hold = (reason) => ({ decision: "hold", reason });
  if (
    !["topic", "hook", "script", "story", "edit", "duration", "cta"].includes(
      test.variable,
    ) ||
    !metricNames.includes(test.primary) ||
    test.primary === "skipRatePercent" ||
    !Number.isFinite(Date.parse(test.registeredAt)) ||
    !Array.isArray(test.assignments)
  )
    return hold("incomplete-test");
  const n = policy.minimumPostsPerFormat,
    groups = { A: [], B: [] };
  const seen = new Set();
  for (const { sourceHash, arm } of test.assignments) {
    if (
      !["A", "B"].includes(arm) ||
      seen.has(sourceHash) ||
      groups[arm].length >= n
    )
      return hold("assignment-conflict");
    if (!/^[a-f0-9]{64}$/.test(sourceHash ?? ""))
      return hold("unbound-assignment");
    seen.add(sourceHash);
    const matches = rows.filter(
      (r) =>
        r.sourceHash === sourceHash &&
        r.window === policy.primaryDecisionWindow &&
        r.direction === test.direction &&
        r.type === test.type &&
        r.language === test.language &&
        r.platform === test.platform &&
        r.accountId === test.accountId,
    );
    if (matches.length !== 1) return hold("missing-or-duplicate-window");
    if (matches[0].incomplete) return hold("incomplete-collection");
    const [r] = matches;
    if (
      !(Date.parse(r.publishedAt) > Date.parse(test.registeredAt)) ||
      r.primary !== test.primary ||
      !Number.isFinite(r.metrics.views) ||
      r.metrics.views < policy.minimumViewsPerPost ||
      !Number.isFinite(r.metrics[test.primary]) ||
      policy.secondaryIntentMetrics.some((m) => !Number.isFinite(r.metrics[m]))
    )
      return hold("ineligible-observation");
    if (
      test.variable !== "duration" &&
      (!r.features.duration || r.features.duration !== test.duration)
    )
      return hold("duration-conflict");
    groups[arm].push(r);
  }
  if (groups.A.length !== n || groups.B.length !== n)
    return hold("insufficient-evidence");
  const median = (arm, key) => {
    const values = groups[arm].map((r) => r.metrics[key]).sort((a, b) => a - b);
    return (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2;
  };
  const a = median("A", test.primary),
    b = median("B", test.primary);
  if (!a) return hold("zero-baseline");
  const lift = (100 * (b - a)) / a;
  const drop = policy.secondaryIntentMetrics.some(
    (m) =>
      median("B", m) <
      median("A", m) * (1 - policy.maximumSecondaryIntentDropPercent / 100),
  );
  const decision =
    drop || lift <= -policy.minimumRelativeLiftPercent
      ? "retire-candidate"
      : lift >= policy.minimumRelativeLiftPercent
        ? "owner-review"
        : "inconclusive";
  return {
    decision,
    lift,
    variable: test.variable,
    control: a,
    candidate: b,
    policyChanged: false,
  };
}

// Descriptive comparisons stay within the same route, post age and goal.
// A median does not decide whether a treatment should be rolled out.
export function featureReport(rows) {
  const groups = new Map();
  for (const row of rows)
    for (const [variable, value] of Object.entries(row.features)) {
      if (!value || value === "unknown") continue;
      const cohort = [...scope(row), row.primary, variable, value];
      const id = digest(cohort);
      if (!groups.has(id)) groups.set(id, { cohort, posts: [] });
      groups.get(id).posts.push(row);
    }
  return [...groups.values()].map(({ cohort, posts }) => ({
    cohort,
    sample: posts.length,
    metrics: Object.fromEntries(
      metricNames.map((k) => {
        const values = posts
          .map((r) => r.metrics[k])
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
        const n = values.length;
        return [
          k,
          {
            observed: n,
            median: n
              ? (values[Math.floor(n / 2)] + values[Math.floor((n - 1) / 2)]) /
                2
              : null,
          },
        ];
      }),
    ),
  }));
}
