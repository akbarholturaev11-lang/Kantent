// Scheduled read path. Only exact provider/ledger pairs may enter the learner.
import { normalizeV2Account, V2_ROOT } from "../zernio-v2-publication.mjs";
import { readV2PostMetrics } from "../zernio-v2-analytics.mjs";
import {
  zernioRouteFromMap,
  zernioTargetAccountFromMap,
} from "../zernio-destination-contract.mjs";
import { validateObservation } from "../feedback-analyzer.mjs";
import { reconcileProviderReadbacks } from "../publication-ledger.mjs";
import { normalizeUsername } from "../content-attribution.mjs";
import { postKey } from "./timelines.mjs";

const date = (ms) => new Date(ms).toISOString().slice(0, 10);
const stamp = (x) =>
  Number.isFinite(Date.parse(x)) ? new Date(x).toISOString() : null;
const username = (x) => normalizeUsername(x)?.toLowerCase();
export function accounts(map) {
  return [
    ...Object.entries(map.videoDestinations),
    [map.expertDuplicateDestinations.language, map.expertDuplicateDestinations],
  ].flatMap(([language, group]) =>
    Object.entries(group.platforms)
      .filter(([, d]) => d.ownerAuthorized && d.verifiedAccountId)
      .map(([platform, d]) =>
        zernioTargetAccountFromMap(
          map,
          language,
          platform,
          {},
          d.verifiedAccountId,
        ),
      ),
  );
}

export async function providerGet(path, secret) {
  const res = await fetch(V2_ROOT + path, {
    method: "GET",
    redirect: "error",
    headers: { Authorization: "Bearer " + secret, Accept: "application/json" },
    signal: AbortSignal.timeout(18000),
  });
  if (!res.ok) throw Error("http-" + res.status);
  return res.json();
}
const reason = (e) =>
  /^http-\d{3}$/.test(e.message) ? e.message : "unverified-response";
export function publishedReceipt(post, r, now) {
  if (
    (post?.id ?? post?._id) !== r.zernioPostId ||
    post.status !== "published" ||
    post.platforms?.length !== 1
  )
    return null;
  const [leg] = post.platforms;
  const account = leg.accountId?.id ?? leg.accountId?._id ?? leg.accountId;
  if (
    account !== r.accountId ||
    leg.platform !== r.platform ||
    (leg.status && leg.status !== "published")
  )
    return null;
  const publishedAt = stamp(leg.publishedAt ?? post.publishedAt);
  if (
    !publishedAt ||
    Date.parse(publishedAt) < Date.parse(r.approvedAt) ||
    Date.parse(publishedAt) > +now
  )
    return null;
  const url = leg.platformPostUrl ?? leg.publishedUrl;
  const host =
    r.platform === "threads" ? "threads.(?:net|com)" : r.platform + ".com";
  if (
    !new RegExp("^https://(?:www[.])?" + host.replace(".", "[.]") + "/").test(
      url,
    ) ||
    /[?#]/.test(url.replace(/\?v=[\w-]+$/, ""))
  )
    return null;
  return {
    accountId: account,
    platform: r.platform,
    zernioPostId: r.zernioPostId,
    status: "published",
    publishedAt,
    platformPostUrl: url,
    platformPostId: leg.platformPostId ?? null,
    checkedAt: now.toISOString(),
    providerEndpoint: "GET /v2/posts/{id}",
  };
}
const count = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : null);
export function observation(row, r, now, units = {}, sample = null) {
  if (
    r.status !== "published" ||
    !r.platformPostId ||
    !row ||
    row.syncStatus !== "synced" ||
    row.accountId !== r.accountId ||
    row.platform !== r.platform ||
    row.platformPostId !== r.platformPostId ||
    (row.postId && r.zernioPostId && row.postId !== r.zernioPostId) ||
    row.isAd === true ||
    row.isOwner === false
  )
    return null;
  const observedAt = stamp(sample ? sample.syncedAt : row.lastSyncedAt);
  if (
    !observedAt ||
    Date.parse(observedAt) > +now ||
    Date.parse(observedAt) < Date.parse(r.publishedAt)
  )
    return null;
  const m = sample ?? row.metrics;
  function to(value, unit, type) {
    if (!Number.isFinite(value) || value < 0) return null;
    if (type === "ms")
      return unit === "seconds"
        ? value * 1000
        : unit === "milliseconds"
          ? value
          : null;
    const pct =
      unit === "ratio" ? value * 100 : unit === "percent" ? value : null;
    return pct <= 100 ? pct : null;
  }
  if (count(m?.views) == null) return null;
  const o = {
    platform: r.platform,
    accountId: r.accountId,
    accountUsername: r.accountUsername,
    platformPostId: r.platformPostId,
    zernioPostId: r.zernioPostId,
    postUrl: r.platformPostUrl ?? null,
    publishedAt: r.publishedAt,
    observedAt,
    collectedAt: now.toISOString(),
    window: "lifetime",
    mediaType: "video",
    content: r.content,
    metrics: {
      views: m.views,
      likes: count(m.likes),
      comments: count(m.comments),
      shares: count(m.shares),
      saves: count(m.saves),
      reach: count(m.reach),
      clicks: count(m.clicks),
      follows: count(m.follows),
      avgWatchMs: sample
        ? to(m.watchSeconds, "seconds", "ms")
        : to(m.averageWatchTime, units.averageWatchTime, "ms"),
      skipRatePercent: to(m.skipRate, units.skipRate, "pct"),
      completionPercent: to(m.completionRate, units.completionRate, "pct"),
      durationSeconds:
        Number.isFinite(row.post?.videoDurationSeconds) &&
        row.post.videoDurationSeconds > 0
          ? row.post.videoDurationSeconds
          : null,
    },
    source: {
      provider: "Zernio",
      endpoint: sample
        ? "GET /v2/metrics/posts include=samples"
        : "GET /v2/metrics/posts",
      accountId: r.accountId,
      syncedAt: observedAt,
      syncStatus: row.syncStatus,
      providerAnalyticsPublishedAt: stamp(row.publishedAt),
      windowEvidence: null,
    },
  };
  return validateObservation(o).length ? null : o;
}

export async function collectAccount({
  map,
  target,
  registry,
  existing,
  now,
  days,
  reading,
  request = providerGet,
  env = process.env,
}) {
  const { language, platform, accountId, expectedUsername } = target;
  const start = +now - days * 864e5;
  const own = (r) =>
    r.content.language === language &&
    r.accountId === accountId &&
    r.platform === platform;
  // Published receipts retain the historical handle. The live account has
  // already been verified against today's handle. A rename must not hide
  // a receipt from coverage or allow a cross-account match.
  const renamed = (r) =>
    username(r.accountUsername) !== username(expectedUsername);
  const identityMatches = (r, row) =>
    !renamed(r) || (!!r.zernioPostId && r.zernioPostId === row.postId);
  const pending = (r) =>
    own(r) &&
    r.status !== "published" &&
    r.zernioPostId &&
    Date.parse(r.scheduledFor) <= +now;
  const cohort = (r) =>
    own(r) &&
    r.status === "published" &&
    Date.parse(r.publishedAt) >= start &&
    Date.parse(r.publishedAt) <= +now;
  const health = {
    language,
    platform,
    accountId,
    state: "credential-unavailable",
    matched: 0,
    previousHandle: 0,
    inserted: 0,
    duplicates: 0,
    updated: 0,
    metrics: {},
    segments: {},
    unmatched: 0,
    unusable: 0,
    pending: registry.records.filter(pending).length,
    expected: registry.records.filter(cohort).length,
    lastSync: null,
  };
  const observations = [];
  const finish = () => {
    for (const r of registry.records.filter((r) => cohort(r) || pending(r))) {
      const seg = (health.segments[r.content.type] ??= {
        expected: 0,
        measured: 0,
        pending: 0,
        missing: 0,
      });
      seg.expected++;
      if (renamed(r)) health.previousHandle++;
      if (pending(r)) seg.pending++;
      else if (seen.has(postKey(r))) seg.measured++;
      else seg.missing++;
    }
    health.expected = registry.records.filter(cohort).length;
    return { health, observations, connected };
  };
  const seen = new Set();
  let connected = false;
  try {
    const { secret } = zernioRouteFromMap(
      map,
      language,
      env,
      platform,
      accountId,
    );
    const get = (p) => request(p, secret);
    health.state = "account-unverified";
    normalizeV2Account(await get("/accounts/" + accountId), target);
    connected = true;
    for (const r of registry.records.filter(pending)) {
      try {
        const checked = publishedReceipt(
          await get("/posts/" + encodeURIComponent(r.zernioPostId)),
          r,
          now,
        );
        if (!checked) continue;
        const result = reconcileProviderReadbacks(registry, [checked]);
        registry.records = result.registry.records;
        health.updated += result.updated.length;
        health.pending--;
      } catch (e) {
        if (e.message === "http-429") throw e;
        health.readbackErrors = (health.readbackErrors ?? 0) + 1;
      }
    }
    const receipts = registry.records.filter(cohort);
    health.expected = receipts.length;
    health.state = "metrics-incomplete";
    const catalog = (
      await get("/metrics/catalog?entity=posts&platform=" + platform)
    ).data?.find((x) => x.entity === "posts");
    if (!catalog) throw Error("catalog");
    const units = Object.fromEntries(
      catalog.metrics.map((m) => [m.name, m.unit]),
    );
    const includes = new Set(catalog.includes.map((x) => x.name));
    const scoped = (path) =>
      get(path + (includes.has("post") ? "&include=post" : ""));
    const rows = await readV2PostMetrics(scoped, {
      accountId,
      platform,
      fromDate: date(start),
      toDate: date(+now),
    });
    // Zernio exposes the historical sample list only for explicit IDs.
    // Don't lose a valid current reading when optional history is unavailable.
    const history = new Map();
    const overdue = registry.records.filter(
      (r) =>
        own(r) &&
        r.status === "published" &&
        r.platformPostId &&
        Date.parse(r.publishedAt) >= +now - reading.lookbackDays * 864e5 &&
        +now - Date.parse(r.publishedAt) > reading.to * 36e5 &&
        !existing.some(
          (x) =>
            postKey(x) === postKey(r) &&
            x.window === "lifetime" &&
            Date.parse(x.observedAt) - Date.parse(r.publishedAt) >=
              reading.from * 36e5 &&
            Date.parse(x.observedAt) - Date.parse(r.publishedAt) <=
              reading.to * 36e5,
        ),
    );
    health.history = includes.has("samples");
    if (health.history && overdue.length) {
      const ids = overdue.map((r) => r.zernioPostId).filter(Boolean);
      for (let offset = 0; offset < ids.length; offset += 8)
        try {
          const response = await get(
            "/metrics/posts?" +
              new URLSearchParams({
                postId: ids.slice(offset, offset + 8).join(","),
                include: includes.has("post") ? "samples,post" : "samples",
              }),
          );
          if (
            response.meta?.stale !== false ||
            response.meta?.entity !== "posts" ||
            !Array.isArray(response.data)
          )
            throw Error("incomplete");
          for (const row of response.data) {
            if (
              row.accountId === accountId &&
              row.platform === platform &&
              ids.includes(row.postId) &&
              row.syncStatus === "synced" &&
              Array.isArray(row.samples)
            )
              history.set(row.postId, row);
          }
        } catch (e) {
          health.historyError = reason(e);
          if (health.historyError === "http-429") break;
        }
    }
    for (const r of overdue) {
      const row = history.get(r.zernioPostId);
      if (!row || !identityMatches(r, row)) continue;
      const sample = row.samples
        .map((x) => observation(row, r, now, units, x))
        .filter((x) => {
          if (!x) return false;
          const hours =
            (Date.parse(x.observedAt) - Date.parse(r.publishedAt)) / 36e5;
          return hours >= reading.from && hours <= reading.to;
        })
        .sort(
          (a, b) =>
            Math.abs(
              Date.parse(a.observedAt) -
                Date.parse(r.publishedAt) -
                reading.ageHours * 36e5,
            ) -
            Math.abs(
              Date.parse(b.observedAt) -
                Date.parse(r.publishedAt) -
                reading.ageHours * 36e5,
            ),
        )[0];
      if (sample) observations.push(sample);
    }
    health.recovered = observations.length;
    const matched = seen;
    for (const row of rows) {
      const pairs = receipts.filter(
        (r) => r.platformPostId && r.platformPostId === row.platformPostId,
      );
      if (pairs.length !== 1) {
        health.unmatched++;
        continue;
      }
      const [receipt] = pairs;
      const o = identityMatches(receipt, row)
        ? observation(row, receipt, now, units)
        : null;
      if (!o || matched.has(postKey(o))) {
        health.unusable++;
        continue;
      }
      matched.add(postKey(o));
      health.matched++;
      for (const [key, value] of Object.entries(o.metrics))
        health.metrics[key] =
          (health.metrics[key] ?? 0) + Number(Number.isFinite(value));
      if (!health.lastSync || health.lastSync < o.observedAt)
        health.lastSync = o.observedAt;
      const prior = existing.filter(
        (x) => x.window === "lifetime" && postKey(x) === postKey(o),
      );
      if (
        observations.some(
          (x) => postKey(x) === postKey(o) && x.observedAt === o.observedAt,
        )
      ) {
        health.duplicates++;
        continue;
      }
      if (
        prior.some(
          (x) =>
            Date.parse(x.source?.syncedAt ?? x.observedAt) >=
            Date.parse(o.observedAt),
        )
      ) {
        health.duplicates++;
        continue;
      }
      observations.push(o);
      health.inserted++;
    }
    health.state =
      health.expected === health.matched && !health.pending ? "ok" : "partial";
    health.checkedAt = now.toISOString();
  } catch (e) {
    if (reason(e) !== "unverified-response") health.state = reason(e);
  }
  return finish();
}
