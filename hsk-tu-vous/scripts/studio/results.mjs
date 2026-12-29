// What published scripts achieved, and what that suggests for the next one.
// Pure functions: the same evidence always gives the same leads.
import { validatePublicationMapping } from "../content-attribution.mjs";
import { deriveMetrics } from "../feedback-analyzer.mjs";
import { hash } from "./base.mjs";
import { TRAITS } from "./traits.mjs";

const HOUR = 36e5;
const LOWER_IS_BETTER = new Set(["skipRatePercent"]);
const METRICS = [
  "views",
  "skipRatePercent",
  "averageWatchRatio",
  "commentsPer1000Views",
  "followsPer1000Views",
  "savesPer1000Views",
  "sharesPer1000Views",
];
const at = (value) => Date.parse(value ?? "");
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const median = (v) => {
  const s = [...v].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
const per1000 = (n, views) => (n == null || !views ? null : (1000 * n) / views);
/** The daily total closest to the reading age. Its hour is unknown, so the middle of the day counts. */
function fromDays(p, reading) {
  const [best] = p.days
    .map((d) => ({
      d,
      age: (at(d.date + "T12:00:00Z") - at(p.publishedAt)) / HOUR,
    }))
    .filter((x) => x.age >= reading.from && x.age <= reading.to)
    .sort(
      (a, b) =>
        Math.abs(a.age - reading.ageHours) - Math.abs(b.age - reading.ageHours),
    );
  if (!best) return null;
  const { views, comments, saves, shares } = best.d;
  return {
    age: best.age,
    metrics: {
      ...Object.fromEntries(METRICS.map((k) => [k, null])),
      views,
      commentsPer1000Views: per1000(comments, views),
      savesPer1000Views: per1000(saves, views),
      sharesPer1000Views: per1000(shares, views),
    },
  };
}
/** One reading per post, all at the same age and known before the cutoff. */
export function readPosts(observations, { reading, asOf, timelines = [] }) {
  const cutoff = +new Date(asOf);
  const best = new Map();
  for (const o of observations) {
    const known = Math.max(at(o.observedAt), at(o.collectedAt ?? o.observedAt));
    const age = (at(o.observedAt) - at(o.publishedAt)) / HOUR;
    if (
      !(known <= cutoff) ||
      o.window !== "lifetime" ||
      !(age >= reading.from && age <= reading.to) ||
      at(o.publishedAt) < cutoff - reading.lookbackDays * 24 * HOUR ||
      ["pending", "unavailable"].includes(o.source?.syncStatus)
    )
      continue;
    const key = [o.platform, o.accountId, o.platformPostId].join("|");
    const row = { key, age, observation: o };
    const seen = best.get(key);
    const closer = (x) => Math.abs(x.age - reading.ageHours);
    if (!seen || closer(row) < closer(seen)) best.set(key, row);
  }
  const daily = new Map();
  for (const p of timelines) {
    const key = [p.platform, p.accountId, p.platformPostId].join("|");
    if (
      best.has(key) ||
      !(at(p.collectedAt) <= cutoff) ||
      at(p.publishedAt) < cutoff - reading.lookbackDays * 24 * HOUR
    )
      continue;
    const found = fromDays(p, reading);
    if (found && at(p.publishedAt) + found.age * HOUR <= cutoff)
      daily.set(key, {
        key,
        ...found,
        account: [p.platform, p.accountId].join("|"),
        platform: p.platform,
        publishedAt: at(p.publishedAt),
      });
  }
  return [...best.values()]
    .map(({ key, age, observation }) => {
      const m = deriveMetrics(observation);
      return {
        key,
        age,
        account: [observation.platform, observation.accountId].join("|"),
        platform: observation.platform,
        publishedAt: at(observation.publishedAt),
        metrics: Object.fromEntries(METRICS.map((k) => [k, m[k] ?? null])),
      };
    })
    .concat([...daily.values()])
    .sort((a, b) => a.publishedAt - b.publishedAt || (a.key < b.key ? -1 : 1));
}
/** Share of the closest posts of the same account that this post beats. */
export function standing(post, metric, posts, rule) {
  const value = post.metrics[metric];
  if (!Number.isFinite(value)) return null;
  const near = posts
    .filter(
      (p) =>
        p.account === post.account &&
        (!p.family ||
          (p.family === post.family && p.language === post.language)) &&
        p.key !== post.key &&
        (!post.contentId || p.contentId !== post.contentId) &&
        Number.isFinite(p.metrics[metric]),
    )
    .sort(
      (a, b) =>
        Math.abs(a.publishedAt - post.publishedAt) -
          Math.abs(b.publishedAt - post.publishedAt) ||
        (a.key < b.key ? -1 : 1),
    )
    .slice(0, rule.count);
  if (
    near.length < rule.minimum ||
    median(near.map((p) => p.metrics.views ?? 0)) < rule.minimumMedianViews
  )
    return null;
  const sign = LOWER_IS_BETTER.has(metric) ? -1 : 1;
  return (
    near.reduce((n, p) => {
      const d = sign * (value - p.metrics[metric]);
      return n + (d > 0 ? 1 : d < 0 ? 0 : 0.5);
    }, 0) / near.length
  );
}
/**
 * One row per script and language. Its platforms are averaged first, because
 * four uploads of one script are still one script.
 */
export function scriptResults({
  observations,
  timelines,
  publications,
  sourceOf,
  traits,
  policy,
  goals,
  asOf,
}) {
  const posts = readPosts(observations, {
    reading: policy.reading,
    asOf,
    timelines,
  });
  const rows = new Map();
  const skipped = { changedSource: 0, waiting: 0, missed: 0, outside: 0 };
  const receipts = new Map();
  for (const r of publications) {
    if (r.status !== "published" || !r.platformPostId) continue;
    const key = [r.platform, r.accountId, r.platformPostId].join("|");
    // Two receipts for one post say nothing certain about either.
    receipts.set(key, receipts.has(key) ? null : r);
  }
  const byKey = new Map(posts.map((p) => [p.key, p]));
  for (const [key, r] of receipts)
    if (r && byKey.has(key)) {
      const post = byKey.get(key);
      post.contentId = r.content.id;
      post.type = r.content.type;
      post.verified =
        !validatePublicationMapping(r).length &&
        r.destinationValid !== false &&
        r.linkReadback?.active !== false;
      post.family = policy.types.includes(r.content.type)
        ? "lesson"
        : r.content.type;
      post.language = r.content.language;
    }
  for (const [key, r] of receipts) {
    if (!r || validatePublicationMapping(r).length) continue;
    const { id, type, language, sourceHash } = r.content;
    if (!policy.types.includes(type)) {
      skipped.outside++;
      continue;
    }
    const post = byKey.get(key);
    if (!post) {
      const age = (+new Date(asOf) - at(r.publishedAt)) / HOUR;
      skipped[age > policy.reading.to ? "missed" : "waiting"]++;
      continue;
    }
    const source = sourceOf(id, language);
    if (!source || hash(source) !== sourceHash) {
      skipped.changedSource++;
      continue;
    }
    const name = language + "|" + id;
    if (!rows.has(name))
      rows.set(name, {
        id,
        language,
        type,
        publishedAt: post.publishedAt,
        traits: traits(source, language),
        first: source.scenes?.[0]?.narration ?? "",
        cartoon: source.date >= policy.cartoonFrom,
        platforms: {},
        routes: [],
      });
    const row = rows.get(name);
    row.publishedAt = Math.min(row.publishedAt, post.publishedAt);
    const score = Object.fromEntries(
      [...METRICS, "goal"].map((k) => [
        k,
        standing(
          post,
          k === "goal" ? (goals[type]?.primaryMetric ?? "views") : k,
          posts,
          policy.neighbours,
        ),
      ]),
    );
    row.platforms[r.platform] = score;
    // Separate posts by account even on the same platform. Count one script
    // once in any one comparison, keeping its first published instance.
    // Keep the historic descriptive scores intact. For paired decisions
    // require mapped peers of this exact type and a declared goal.
    const pool = posts.filter(
      (p) => p.verified && p.type === type && p.language === language,
    );
    const rank = (metric) =>
      metric ? standing(post, metric, pool, policy.neighbours) : null;
    const route = {
      goal: rank(goals[type]?.primaryMetric),
      start: rank("skipRatePercent"),
      watch: rank("averageWatchRatio"),
      eligible:
        post.verified &&
        post.metrics.views >= policy.neighbours.minimumMedianViews,
      platform: r.platform,
      accountId: r.accountId,
      publishedAt: post.publishedAt,
      score,
    };
    const index = row.routes.findIndex(
      (x) => x.platform === route.platform && x.accountId === route.accountId,
    );
    if (index < 0) row.routes.push(route);
    else if (row.routes[index].publishedAt > route.publishedAt)
      row.routes[index] = route;
  }
  const scripts = [...rows.values()]
    .map((row) => ({
      ...row,
      score: Object.fromEntries(
        [...METRICS, "goal"].map((k) => {
          const v = Object.values(row.platforms)
            .map((p) => p[k])
            .filter(Number.isFinite);
          return [k, v.length ? mean(v) : null];
        }),
      ),
    }))
    .filter((r) => r.traits)
    .sort((a, b) => a.publishedAt - b.publishedAt || (a.id < b.id ? -1 : 1));
  return { scripts, posts: posts.length, skipped };
}
/** Published scripts whose posts were never read near the comparable age. */
export function missedPosts({
  observations,
  timelines,
  publications,
  policy,
  now,
}) {
  const done = new Set(
    readPosts(observations, {
      reading: policy.reading,
      asOf: now,
      timelines,
    }).map((p) => p.key),
  );
  const oldest = +new Date(now) - policy.reading.lookbackDays * 24 * HOUR;
  return publications.filter(
    (r) =>
      r.status === "published" &&
      r.platformPostId &&
      policy.types.includes(r.content.type) &&
      at(r.publishedAt) >= oldest &&
      (+new Date(now) - at(r.publishedAt)) / HOUR > policy.reading.to &&
      !done.has([r.platform, r.accountId, r.platformPostId].join("|")),
  );
}
/** Published posts whose only chance of a full reading is now. */
export function readingsDue({ observations, publications, policy, now }) {
  const { from, to } = policy.reading;
  const done = new Set(
    readPosts(observations, { reading: policy.reading, asOf: now }).map(
      (p) => p.key,
    ),
  );
  return publications
    .filter((r) => r.status === "published" && r.platformPostId)
    .map((r) => ({
      id: r.content.id,
      language: r.content.language,
      platform: r.platform,
      accountId: r.accountId,
      platformPostId: r.platformPostId,
      ageHours: (+new Date(now) - at(r.publishedAt)) / HOUR,
    }))
    .filter(
      (r) =>
        r.ageHours >= from &&
        r.ageHours <= to &&
        !done.has([r.platform, r.accountId, r.platformPostId].join("|")),
    )
    .map((r) => ({
      ...r,
      ageHours: Math.round(r.ageHours),
      hoursLeft: Math.floor(to - r.ageHours),
    }))
    .sort((a, b) => a.hoursLeft - b.hoursLeft);
}
/** Repeatable shuffles: the seed comes from the evidence itself. */
function randomFrom(seed) {
  let a = parseInt(seed.slice(0, 8), 16) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Difference in points, compared only between scripts of the same type. */
function difference(rows) {
  let sum = 0,
    weight = 0,
    withIt = 0,
    without = 0;
  for (const type of new Set(rows.map((r) => r.type))) {
    const a = rows.filter((r) => r.type === type && r.has).map((r) => r.value);
    const b = rows.filter((r) => r.type === type && !r.has).map((r) => r.value);
    if (!a.length || !b.length) continue;
    const w = (a.length * b.length) / (a.length + b.length);
    sum += w * (mean(a) - mean(b));
    weight += w;
    withIt += a.length;
    without += b.length;
  }
  return weight ? { points: (100 * sum) / weight, withIt, without } : null;
}
export function weigh(rows, rule, draws = 5000) {
  const real = difference(rows);
  if (!real) return { verdict: "untested", withIt: 0, without: 0 };
  const { points, withIt, without } = real;
  const out = { points: Math.round(points), withIt, without };
  if (Math.min(withIt, without) < rule.minimumVideos)
    return { ...out, verdict: "untested" };
  const next = randomFrom(hash(rows.map((r) => [r.type, r.has, r.value])));
  let extreme = 0;
  for (let k = 0; k < draws; k++) {
    const shuffled = [];
    for (const type of new Set(rows.map((r) => r.type))) {
      const group = rows.filter((r) => r.type === type);
      const marks = group.map((r) => r.has);
      for (let i = marks.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [marks[i], marks[j]] = [marks[j], marks[i]];
      }
      group.forEach((r, i) => shuffled.push({ ...r, has: marks[i] }));
    }
    if (Math.abs(difference(shuffled).points) >= Math.abs(points) - 1e-9)
      extreme++;
  }
  const chance = (extreme + 1) / (draws + 1);
  // One lucky video must not carry the lead.
  const steady = rows.every((_, i) => {
    const rest = difference(rows.filter((_, k) => k !== i));
    return !rest || Math.sign(rest.points) === Math.sign(points);
  });
  return {
    ...out,
    chance: Number(chance.toFixed(4)),
    steady,
    verdict: "unclear",
  };
}
/**
 * Many questions are asked at once, so one of them soon looks answered by luck.
 * Each chance is multiplied by the number of questions before it is trusted.
 */
export function decide(rows, rule) {
  const asked = new Map();
  for (const r of rows)
    if (r.chance !== undefined) {
      const key = r.trait + "|" + r.metric;
      asked.set(key, (asked.get(key) ?? 0) + 1);
    }
  // Two values of one choice mirror each other and count as one question.
  const questions = [...asked.values()].reduce(
    (n, values) => n + Math.max(1, values - 1),
    0,
  );
  return rows.map(({ steady, ...r }) => {
    if (r.chance === undefined) return r;
    const luck = Number(Math.min(1, r.chance * questions).toFixed(3));
    const clear =
      steady &&
      luck <= rule.maximumChance &&
      Math.abs(r.points) >= rule.minimumPoints;
    return {
      ...r,
      chance: luck,
      verdict: !clear ? "unclear" : r.points > 0 ? "more" : "less",
    };
  });
}
/** How the cartoon look stands against its neighbours. For the owner, not for writers. */
export function lookResult(scripts, language) {
  const own = scripts.filter((s) => s.language === language && s.cartoon);
  const points = (k) => {
    const v = own.map((s) => s.score[k]).filter(Number.isFinite);
    return v.length ? Math.round(100 * (mean(v) - 0.5)) : null;
  };
  return {
    videos: own.length,
    ...Object.fromEntries(
      ["views", "skipRatePercent", "averageWatchRatio", "goal"].map((k) => [
        k,
        points(k),
      ]),
    ),
  };
}
/** Every choice a writer can make, weighed for one language on its own. */
export function leads(scripts, language, policy) {
  const own = scripts.filter((s) => s.language === language);
  const out = [];
  for (const [trait, { judge, ways }] of Object.entries(TRAITS))
    for (const value of Object.keys(ways))
      for (const metric of judge) {
        const rows = own
          .filter(
            (s) => s.traits[trait] != null && Number.isFinite(s.score[metric]),
          )
          .map((s) => ({
            type: s.type,
            has: s.traits[trait] === value,
            value: s.score[metric],
          }));
        out.push({ trait, value, metric, ...weigh(rows, policy.signal) });
      }
  return decide(out, policy.signal);
}
/**
 * A lead that was handed to writers is judged on later videos only. The videos
 * that suggested it cannot confirm it.
 */
export function followUp(weeks, scripts, policy) {
  const given = new Map();
  for (const week of weeks)
    for (const [language, plan] of Object.entries(week.languages))
      for (const lead of [...plan.more, ...plan.less]) {
        const key = [language, lead.trait, lead.value, lead.metric].join("|");
        if (!given.has(key))
          given.set(key, { language, ...lead, since: week.weekStart });
      }
  return [...given.values()].map((lead) => {
    const later = scripts.filter(
      (s) =>
        s.language === lead.language &&
        s.publishedAt >= at(lead.since + "T00:00:00+08:00") &&
        s.traits[lead.trait] === lead.value &&
        Number.isFinite(s.score[lead.metric]),
    );
    const points = later.length
      ? Math.round(100 * (mean(later.map((s) => s.score[lead.metric])) - 0.5))
      : null;
    const kept = lead.verdict === "more" ? points > 0 : points < 0;
    return {
      language: lead.language,
      trait: lead.trait,
      value: lead.value,
      metric: lead.metric,
      verdict: lead.verdict,
      since: lead.since,
      videos: later.length,
      points,
      state:
        later.length < policy.followUp.minimumVideos
          ? "waiting"
          : kept
            ? "held"
            : "dropped",
    };
  });
}
