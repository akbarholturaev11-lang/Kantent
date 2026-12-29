// Input is one locale, type, objective and reading window. Ranks are
// account-relative, higher is always better (including skip rate).
export const control = (reason, matched = 0) => ({
  action: "keep-control",
  reason,
  matched,
  variable: null,
});

export function platformAdvice(scripts, route, policy) {
  const same = (a, b) =>
    a.platform === b.platform && a.accountId === b.accountId;
  const n = policy.signal.minimumVideos;
  const baseline = policy.platformAdaptation.baselineRank;
  const weak = (v) =>
    Number.isFinite(v) && v <= baseline - policy.signal.minimumPoints / 100;
  const healthy = (v) => Number.isFinite(v) && v >= baseline;
  const valid = (x) => x?.eligible !== false && Number.isFinite(x?.goal);
  const latest = scripts
    .flatMap(({ id, routes }) => {
      const mine = routes.filter((r) => same(r, route));
      if (!id || !mine.length) return [];
      return [
        {
          id,
          own: mine[0],
          ambiguous: mine.length !== 1,
          peers: routes.filter(
            (r) => r.platform !== route.platform && r.accountId,
          ),
        },
      ];
    })
    .sort(
      (a, b) =>
        b.own.publishedAt - a.own.publishedAt || a.id.localeCompare(b.id),
    )
    .slice(0, n);
  // Don't search further back for a more convenient set of winners.
  const matched = latest.filter(
    (x) => valid(x.own) && x.peers.some(valid),
  ).length;
  if (
    matched < n ||
    new Set(latest.map((x) => x.id)).size !== n ||
    latest.some((x) => x.ambiguous || !Number.isFinite(x.own.publishedAt))
  )
    return control("insufficient-comparable-scripts", matched);
  if (latest.every((x) => healthy(x.own.goal)))
    return control("goal-met", matched);
  if (!latest.every((x) => weak(x.own.goal)))
    return control("mixed-results", matched);
  const stable = latest[0].peers.filter((p) =>
    latest.every(
      ({ peers }) =>
        peers.filter((r) => same(r, p)).length === 1 &&
        peers.some((r) => same(r, p) && valid(r)),
    ),
  );
  if (
    !stable.some((p) =>
      latest.every((x) => healthy(x.peers.find((r) => same(r, p)).goal)),
    )
  ) {
    if (
      stable.length &&
      latest.every((x) => x.peers.every((r) => valid(r) && weak(r.goal)))
    )
      return {
        ...control("shared-weakness", matched),
        action: "review-story-offer-audience",
      };
    return control("no-consistent-peer", matched);
  }
  const opening = latest.every((x) => weak(x.own.start));
  // Average watch time alone cannot locate a late exit.
  const edit = latest.every((x) => healthy(x.own.start) && weak(x.own.watch));
  if (!opening && !edit)
    return control("inspect-retention-and-destination", matched);
  return {
    action: "propose-trial",
    reason: opening ? "early-exits" : "weak-watch-after-healthy-start",
    matched,
    variable: opening ? "opening" : "pacing",
  };
}
