import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluateRouteReadiness,
  planDisconnectedRouteRecovery,
} from "./route-health.mjs";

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

test("Task 4.1: duplicate-free recovery separates held account_inactive posts, reconnected auto-resume slots, historical failed posts, and ledger duplicates", () => {
  const now = Date.parse("2026-12-31T17:10:00Z");
  const tjFbDisconnected = badAcc(
    "6ae161de384955d3b3ff194b",
    "facebook",
    "Akbarholturaev",
  );
  const tjPosts = [
    {
      id: "6b61_held_1",
      contentId: "ep-20270101",
      language: "tg",
      scheduledFor: "2027-01-01T11:00:00Z",
      holds: [{ reason: "account_inactive" }],
      platforms: [{ accountId: tjFbDisconnected.id, platform: "facebook", status: "scheduled" }],
    },
    {
      id: "6b61_held_2",
      contentId: "ep-20270102",
      language: "tg",
      scheduledFor: "2027-01-02T11:00:00Z",
      holds: [{ reason: "account_inactive" }],
      platforms: [{ accountId: tjFbDisconnected.id, platform: "facebook", status: "scheduled" }],
    },
    {
      id: "6b61_failed_old",
      contentId: "ep-20261210",
      language: "tg",
      scheduledFor: "2026-12-10T11:00:00Z",
      platforms: [
        {
          accountId: tjFbDisconnected.id,
          platform: "facebook",
          status: "failed",
          error: { category: "auth_expired" },
        },
      ],
    },
    {
      id: "6b61_failed_already_replaced",
      contentId: "ep-20261211",
      language: "tg",
      scheduledFor: "2026-12-11T11:00:00Z",
      platforms: [
        {
          accountId: tjFbDisconnected.id,
          platform: "facebook",
          status: "failed",
          error: { category: "auth_expired" },
        },
      ],
    },
  ];
  const ledger = [
    {
      accountId: tjFbDisconnected.id,
      platform: "facebook",
      zernioPostId: "6b61_replacement_ok",
      status: "published",
      content: { id: "ep-20261211", language: "tg" },
    },
  ];

  // While disconnected: 2 scheduled posts stay held pending reconnect, 1 old failed needs manual review, 1 already published is skipped
  const whileDown = planDisconnectedRouteRecovery({
    account: tjFbDisconnected,
    posts: tjPosts,
    ledgerRecords: ledger,
    now,
  });
  assert.equal(whileDown.duplicateCreationBlocked, true);
  assert.equal(whileDown.autoRepostAuthorized, false);
  assert.equal(whileDown.summary.heldPendingReconnect, 2);
  assert.equal(whileDown.summary.freshSingleReviewRequired, 1);
  assert.equal(whileDown.summary.skippedDuplicates, 1);

  // After reconnect: the 2 future slots move to verify-auto-resume without creating duplicates
  const tjFbReconnected = okAcc(
    "6ae161de384955d3b3ff194b",
    "facebook",
    "Akbarholturaev",
  );
  const afterReconnect = planDisconnectedRouteRecovery({
    account: tjFbReconnected,
    posts: tjPosts,
    ledgerRecords: ledger,
    now,
  });
  assert.equal(afterReconnect.healthy, true);
  assert.equal(afterReconnect.summary.heldPendingReconnect, 0);
  assert.equal(afterReconnect.summary.verifyAutoResume, 2);
  assert.equal(afterReconnect.summary.freshSingleReviewRequired, 1);
  assert.equal(afterReconnect.summary.skippedDuplicates, 1);
  assert.ok(afterReconnect.items.every((i) => i.mayAutoCreateDuplicate === false));
});
