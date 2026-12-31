// Read-only route health & fault-isolation verifier for Task 4.1 (accounts, booked posts, links, app/SHOP entry).
// Never publishes posts, mutates accounts, or creates real SHOP orders.
import path from "node:path";
import { readJson } from "../publication-control.mjs";

export function isAccountHealthy(account) {
  if (!account || typeof account !== "object") return false;
  return (
    account.status === "connected" &&
    account.isActive === true &&
    account.needsReconnection === false &&
    account.platformStatus !== "inactive"
  );
}

/**
 * Compares live Zernio account readbacks & booked posts against canonical destination maps.
 * Isolates disconnected/errored routes so healthy routes stay unaffected.
 */
export function evaluateRouteReadiness(
  root,
  {
    liveAccounts = [],
    scheduledPosts = [],
    endpointProbes = {},
    loginChecks = {},
    asOf = new Date().toISOString(),
  } = {},
) {
  const destinations = readJson(
    path.join(root, "content/publication-destinations.json"),
  );
  const shopPacing = readJson(
    path.join(root, "content/shop/channel-pacing.json"),
  );
  const byAccountId = new Map(liveAccounts.map((a) => [a.id, a]));

  const scheduledByAccount = new Map();
  for (const post of scheduledPosts) {
    for (const target of post.platforms ?? []) {
      const id = target.accountId ?? target.account_id;
      if (!id) continue;
      if (!scheduledByAccount.has(id)) scheduledByAccount.set(id, []);
      scheduledByAccount.get(id).push({
        postId: post.id,
        platform: target.platform,
        scheduledFor: post.scheduledFor ?? post.scheduled_for ?? null,
      });
    }
  }

  const routes = [];
  const inspectRoute = ({
    direction,
    language,
    platform,
    accountId,
    handle,
    scope,
  }) => {
    const live = byAccountId.get(accountId) ?? null;
    const healthy = isAccountHealthy(live);
    const booked = scheduledByAccount.get(accountId) ?? [];
    routes.push({
      routeKey: `${direction}:${language}:${platform}:${accountId}`,
      direction,
      language,
      platform,
      scope,
      accountId,
      expectedHandle: handle,
      liveUsername: live?.username ?? null,
      state: !live
        ? "missing-readback"
        : healthy
          ? "open"
          : "blocked-reconnect",
      needsReconnection: Boolean(live && !healthy),
      bookedPosts: booked.length,
      atRiskPosts: !healthy ? booked.length : 0,
      independentImpactOnly: true,
    });
  };

  for (const [lang, cfg] of Object.entries(
    destinations.videoDestinations ?? {},
  )) {
    for (const [platform, spec] of Object.entries(cfg.platforms ?? {})) {
      if (
        !spec.ownerAuthorized ||
        !spec.zernioPublishingAuthorized ||
        !spec.verifiedAccountId
      )
        continue;
      inspectRoute({
        direction: "hsk-ai",
        language: lang,
        platform,
        accountId: spec.verifiedAccountId,
        handle: spec.account,
        scope: "primary-video",
      });
    }
  }

  for (const [platform, spec] of Object.entries(
    destinations.expertDuplicateDestinations?.platforms ?? {},
  )) {
    if (
      !spec.ownerAuthorized ||
      !spec.zernioPublishingAuthorized ||
      !spec.verifiedAccountId
    )
      continue;
    inspectRoute({
      direction: "professional",
      language: destinations.expertDuplicateDestinations.language ?? "ru",
      platform,
      accountId: spec.verifiedAccountId,
      handle: spec.account,
      scope: "expert-independent",
    });
  }

  for (const [platform, ch] of Object.entries(shopPacing.channels ?? {})) {
    if (!ch.enabled || !ch.verifiedAccountId) continue;
    inspectRoute({
      direction: "shop",
      language: "ru+tg",
      platform,
      accountId: ch.verifiedAccountId,
      handle: ch.handle,
      scope: "shop-channel",
    });
  }

  const tgNews = destinations.otherDestinations?.telegram;
  if (tgNews?.verifiedAccountId) {
    inspectRoute({
      direction: "hsk-ai-news",
      language: tgNews.language ?? "tg",
      platform: "telegram",
      accountId: tgNews.verifiedAccountId,
      handle: tgNews.account,
      scope: "static-news-only",
    });
  }

  const openRoutes = routes.filter((r) => r.state === "open");
  const blockedRoutes = routes.filter((r) => r.state !== "open");
  const totalAtRiskPosts = blockedRoutes.reduce(
    (sum, r) => sum + r.atRiskPosts,
    0,
  );

  const probeEntries = Object.entries(endpointProbes).map(([name, probe]) => ({
    name,
    status: probe.status ?? null,
    ok: probe.ok === true,
    externalGate: probe.externalGate === true,
    routeScope: probe.routeScope ?? "public-endpoint",
  }));

  const loginEntries = Object.entries(loginChecks).map(([surface, check]) => ({
    surface,
    verified: check?.verified === true,
    status:
      check?.verified === true
        ? "verified"
        : (check?.status ?? "pending-test-account"),
    realOrderCreated: false,
  }));

  return {
    asOf,
    realOrderCreated: false,
    realPostPublished: false,
    summary: {
      totalRoutes: routes.length,
      openRoutes: openRoutes.length,
      blockedRoutes: blockedRoutes.length,
      totalBookedPosts: routes.reduce((sum, r) => sum + r.bookedPosts, 0),
      totalAtRiskPosts,
    },
    routes,
    blocked: blockedRoutes.map((r) => ({
      routeKey: r.routeKey,
      platform: r.platform,
      language: r.language,
      handle: r.expectedHandle,
      state: r.state,
      atRiskPosts: r.atRiskPosts,
    })),
    endpoints: probeEntries,
    loginChecks: loginEntries,
    allTask41GatesClosed:
      blockedRoutes.length === 0 &&
      probeEntries.every((p) => p.ok || p.externalGate) &&
      loginEntries.length > 0 &&
      loginEntries.every((l) => l.verified),
  };
}

/**
 * Plans duplicate-free recovery for posts affected by a disconnected/reconnected route (e.g. RU/TJ Facebook).
 * Never creates duplicate bookings or auto-reposts failed items.
 */
export function planDisconnectedRouteRecovery({
  account,
  posts = [],
  ledgerRecords = [],
  now = Date.now(),
} = {}) {
  if (!account?.id || !account?.platform) {
    throw Error("route_recovery_requires_account_identity");
  }
  const healthy = isAccountHealthy(account);
  const nowMs = typeof now === "number" ? now : Date.parse(now);
  const items = [];

  for (const post of posts) {
    const target = (post.platforms ?? []).find(
      (p) =>
        (p.accountId ?? p.account_id) === account.id &&
        p.platform === account.platform,
    );
    if (!target) continue;

    const postId = post.id ?? post._id ?? null;
    const postStatus = target.status ?? post.status ?? "unknown";
    const scheduledFor = post.scheduledFor ?? post.scheduled_for ?? null;
    const scheduledMs = Date.parse(scheduledFor ?? "");
    const holds = Array.isArray(post.holds) ? post.holds : [];
    const inactiveHold = holds.some(
      (h) => h?.reason === "account_inactive" || h === "account_inactive",
    );

    const ledgerMatch = ledgerRecords.find(
      (r) =>
        r.accountId === account.id &&
        r.platform === account.platform &&
        ((postId && (r.zernioPostId === postId || r.providerPostId === postId)) ||
          (post.contentId &&
            r.content?.id === post.contentId &&
            (!post.language || r.content?.language === post.language))),
    );
    const alreadyPublished =
      postStatus === "published" || ledgerMatch?.status === "published";
    const alreadyScheduledElsewhere =
      ledgerMatch?.status === "scheduled" &&
      (!postId || ledgerMatch.zernioPostId !== postId);

    let action;
    let reason;
    if (alreadyPublished) {
      action = "skip-already-published";
      reason = "confirmed-published-never-repost";
    } else if (postStatus === "scheduled" || postStatus === "pending") {
      if (!healthy) {
        action = "hold-pending-reconnect";
        reason = inactiveHold
          ? "provider-hold-account-inactive"
          : "account-disconnected-keep-existing-slot";
      } else if (Number.isFinite(scheduledMs) && scheduledMs > nowMs) {
        action = "verify-auto-resume-after-reconnect";
        reason = inactiveHold
          ? "reconnected-verify-hold-cleared"
          : "reconnected-scheduled-slot-healthy";
      } else if (alreadyScheduledElsewhere) {
        action = "skip-duplicate-in-ledger";
        reason = "already-booked-under-another-provider-id";
      } else {
        action = "fresh-single-review-required";
        reason = "missed-slot-after-outage-needs-manual-reschedule";
      }
    } else if (postStatus === "failed") {
      if (alreadyScheduledElsewhere) {
        action = "skip-duplicate-in-ledger";
        reason = "replacement-already-booked-in-ledger";
      } else {
        action = "fresh-single-review-required";
        reason =
          target.error?.category ??
          post.error?.category ??
          "failed-during-disconnect-needs-explicit-reschedule";
      }
    } else {
      action = "reconcile-by-provider-id-first";
      reason = `unrecognized-status:${postStatus}`;
    }

    items.push({
      postId,
      contentId: post.contentId ?? null,
      status: postStatus,
      scheduledFor,
      inactiveHold,
      action,
      reason,
      mayAutoCreateDuplicate: false,
    });
  }

  return {
    accountId: account.id,
    platform: account.platform,
    username: account.username ?? null,
    healthy,
    duplicateCreationBlocked: true,
    autoRepostAuthorized: false,
    summary: {
      totalAffected: items.length,
      heldPendingReconnect: items.filter(
        (i) => i.action === "hold-pending-reconnect",
      ).length,
      verifyAutoResume: items.filter(
        (i) => i.action === "verify-auto-resume-after-reconnect",
      ).length,
      freshSingleReviewRequired: items.filter(
        (i) => i.action === "fresh-single-review-required",
      ).length,
      skippedDuplicates: items.filter(
        (i) =>
          i.action === "skip-already-published" ||
          i.action === "skip-duplicate-in-ledger",
      ).length,
    },
    items,
  };
}
