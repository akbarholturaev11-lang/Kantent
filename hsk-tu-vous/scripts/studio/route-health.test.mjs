import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateRouteReadiness } from "./route-health.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

const okAcc = (id, platform, username) => ({
  id,
  platform,
  username,
  status: "connected",
  platformStatus: "active",
  isActive: true,
  needsReconnection: false,
});

const badAcc = (id, platform, username) => ({
  id,
  platform,
  username,
  status: "disconnected",
  platformStatus: "active",
  isActive: false,
  needsReconnection: true,
});

test("Task 4.1: live 2026-12-28 account snapshot isolates disconnected FB RU/TJ (18 at-risk posts) while keeping 14/16 healthy routes open", () => {
  const liveAccounts = [
    okAcc("6a411e989d9472faae10a430", "instagram", "hskai.app"),
    okAcc("6ac96e053f8f4ffc10b0655f", "youtube", "hskai-app"),
    okAcc("6ae16327a2845fbdb07e5ccb", "tiktok", "hskai.app"),
    badAcc("6b145428ebb2edc0b5789da6", "facebook", "HSK AI"),
    okAcc("6b0e4c4607c1f06a91c319ed", "threads", "hskai.app"),
    okAcc("6ae0f16205fd6f5357f8503d", "instagram", "hskai.tj"),
    okAcc("6ae160123787e4c71b522d64", "youtube", "hskai-tj"),
    okAcc("6ae16064ecf91092adba7d68", "tiktok", "hskai.tj"),
    badAcc("6ae161de384955d3b3ff194b", "facebook", "Akbarholturaev"),
    okAcc("6b1a511951d03445f9fe0cc4", "instagram", "hskai.uz"),
    okAcc("6b1a4b7460ecbd4e0e077dff", "tiktok", "hskai.uz"),
    okAcc("6b145c28edc5856a8dab2afe", "instagram", "kh.akbarjonn"),
    okAcc("6b145e03f40382cce6b48cc2", "tiktok", "kh.akbarjonn"),
    okAcc("6b1ae4eeacff7e6ba1208662", "instagram", "hskai.shop"),
    okAcc("6b1ae5eccba7f5ef827f89ac", "telegram", "hskaishop"),
    okAcc("6ae1661bf80a20df8f31158e", "telegram", "hskaiapp"),
  ];

  const makePosts = (accountId, platform, count) =>
    Array.from({ length: count }, (_, i) => ({
      id: `${accountId}-${i}`,
      scheduledFor: `2026-12-29T10:00:00Z`,
      platforms: [{ accountId, platform }],
    }));

  const scheduledPosts = [
    ...makePosts("6a411e989d9472faae10a430", "instagram", 12),
    ...makePosts("6ac96e053f8f4ffc10b0655f", "youtube", 12),
    ...makePosts("6ae16327a2845fbdb07e5ccb", "tiktok", 12),
    ...makePosts("6b145428ebb2edc0b5789da6", "facebook", 12),
    ...makePosts("6b0e4c4607c1f06a91c319ed", "threads", 12),
    ...makePosts("6ae0f16205fd6f5357f8503d", "instagram", 6),
    ...makePosts("6ae160123787e4c71b522d64", "youtube", 6),
    ...makePosts("6ae16064ecf91092adba7d68", "tiktok", 6),
    ...makePosts("6ae161de384955d3b3ff194b", "facebook", 6),
    ...makePosts("6b1a511951d03445f9fe0cc4", "instagram", 6),
    ...makePosts("6b1a4b7460ecbd4e0e077dff", "tiktok", 6),
    ...makePosts("6b145c28edc5856a8dab2afe", "instagram", 6),
    ...makePosts("6b145e03f40382cce6b48cc2", "tiktok", 6),
  ];

  const report = evaluateRouteReadiness(ROOT, {
    liveAccounts,
    scheduledPosts,
    endpointProbes: {
      "hskai-24-redirects": { status: 302, ok: true },
      "hskai-download": { status: 200, ok: true },
      "shop-health": { status: 200, ok: true },
      "shop-product-page": { status: 200, ok: true },
      "laklak-external": { status: 403, ok: false, externalGate: true },
    },
    loginChecks: {
      pwa: { verified: false, status: "pending-test-account" },
      telegram: { verified: false, status: "pending-test-account" },
      android: { verified: false, status: "pending-test-account" },
      "shop-checkout": { verified: false, status: "pending-test-account" },
    },
    asOf: "2026-12-28T16:15:00Z",
  });

  assert.equal(report.realOrderCreated, false);
  assert.equal(report.realPostPublished, false);
  assert.equal(report.summary.totalRoutes, 16);
  assert.equal(report.summary.openRoutes, 14);
  assert.equal(report.summary.blockedRoutes, 2);
  assert.equal(report.summary.totalBookedPosts, 108);
  assert.equal(report.summary.totalAtRiskPosts, 18);
  assert.deepEqual(
    report.blocked
      .map((b) => `${b.language}:${b.platform}:${b.atRiskPosts}`)
      .sort(),
    ["ru:facebook:12", "tg:facebook:6"],
  );
  // SHOP Instagram reconnected -> open!
  assert.equal(
    report.routes.find((r) => r.accountId === "6b1ae4eeacff7e6ba1208662").state,
    "open",
  );
  // Still false because FB reconnect + test-account login checks remain open.
  assert.equal(report.allTask41GatesClosed, false);
});
