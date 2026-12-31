import visualSystem from "../../content/visual-system.json" with { type: "json" };
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  verifyPrePublish,
  reconcileAmbiguousPost,
  dryRunPublishBatch,
  classifyPublicationStage,
  summarizePublicationStages,
} from "./prepublish-guard.mjs";
import {
  createSchedulerCutoverState,
  assertActiveSchedulerWriter,
  beginSchedulerCutover,
  completeSchedulerCutover,
  rollbackSchedulerCutover,
  rehearseCutoverWithControl,
} from "./scheduler-cutover.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

const NOW = Date.parse("2026-12-28T16:30:00Z");
const H1 = "a".repeat(64);
const H2 = "b".repeat(64);
const H3 = "c".repeat(64);

function readyEntry(overrides = {}) {
  const target = {
    id: "maidan-bill-cafe-20270106",
    direction: "hsk-ai",
    language: "ru",
    platform: "instagram",
    accountId: "6a411e989d9472faae10a430",
    requiresTrackedLink: true,
    expectedTrackedUrl: "https://hskai.app/insta",
    ...(overrides.target ?? {}),
  };
  return {
    target,
    creativePackage: {
      faceReview: {
        version: visualSystem.humanFacePrivacy.version,
        result: "no-visible-human-faces",
        videoSha256: H1,
        coverSha256: H2,
      },
      videoSha256: H1,
      coverSha256: H2,
      postSha256: H3,
      videoFactRevision: H1,
      offerCopyRevision: H2,
      ...(overrides.creativePackage ?? {}),
    },
    approval: {
      state: "approved-for-zernio-publishing",
      videoSha256: H1,
      coverSha256: H2,
      postSha256: H3,
      accountId: target.accountId,
      platform: target.platform,
      expiresAt: "2026-12-30T00:00:00Z",
      ...(overrides.approval ?? {}),
    },
    authorityMode: overrides.authorityMode ?? "exact-owner-preview",
    liveAccount: {
      id: target.accountId,
      platform: target.platform,
      username: "hskai.app",
      status: "connected",
      platformStatus: "active",
      isActive: true,
      needsReconnection: false,
      ...(overrides.liveAccount ?? {}),
    },
    sourceBinding: {
      ok: true,
      videoFactRevision: H1,
      offerCopyRevision: H2,
      errors: [],
      ...(overrides.sourceBinding ?? {}),
    },
    linkReadback: {
      active: true,
      status: 302,
      checkedAt: "2026-12-28T16:29:45Z",
      trackedUrl: "https://hskai.app/insta",
      ...(overrides.linkReadback ?? {}),
    },
    ledgerRecords: overrides.ledgerRecords ?? [],
    pendingAttempts: overrides.pendingAttempts ?? [],
    globalPaused: overrides.globalPaused ?? false,
    pausedLanguages: overrides.pausedLanguages ?? [],
    marketingPaused: overrides.marketingPaused ?? false,
  };
}

test("Task 4.2: pre-publish guard catches hash drift, expired approval/link, disconnected FB, paused language, duplicate, and ambiguous attempt", () => {
  const pass = verifyPrePublish({ ...readyEntry(), now: NOW });
  assert.equal(pass.ok, true);
  assert.equal(pass.dispatchAuthorized, false);

  const hashDrift = verifyPrePublish({
    ...readyEntry({ creativePackage: { videoSha256: "f".repeat(64) } }),
    now: NOW,
  });
  assert.equal(hashDrift.ok, false);
  assert.ok(
    hashDrift.blockers.some((b) => b.startsWith("held-hash-drift:video")),
  );

  const expiredApproval = verifyPrePublish({
    ...readyEntry({ approval: { expiresAt: "2026-12-28T15:00:00Z" } }),
    now: NOW,
  });
  assert.equal(expiredApproval.ok, false);
  assert.ok(
    expiredApproval.blockers.includes("held-approval:approval-expired"),
  );

  const expiredLink = verifyPrePublish({
    ...readyEntry({ linkReadback: { checkedAt: "2026-12-28T16:20:00Z" } }),
    now: NOW,
  });
  assert.equal(expiredLink.ok, false);
  assert.ok(
    expiredLink.blockers.includes(
      "held-link:tracked-link-unverified-or-expired",
    ),
  );

  const disconnectedFb = verifyPrePublish({
    ...readyEntry({
      target: { platform: "facebook", accountId: "6b145428ebb2edc0b5789da6" },
      liveAccount: {
        status: "disconnected",
        isActive: false,
        needsReconnection: true,
        username: "HSK AI",
      },
    }),
    now: NOW,
  });
  assert.equal(disconnectedFb.ok, false);
  assert.ok(
    disconnectedFb.blockers.some((b) =>
      b.startsWith("held-account-disconnected:"),
    ),
  );

  const paused = verifyPrePublish({
    ...readyEntry({ pausedLanguages: ["ru"] }),
    now: NOW,
  });
  assert.equal(paused.ok, false);
  assert.ok(paused.blockers.includes("held-paused:language-paused:ru"));

  const duplicate = verifyPrePublish({
    ...readyEntry({
      ledgerRecords: [
        {
          content: { id: "maidan-bill-cafe-20270106", language: "ru" },
          platform: "instagram",
          accountId: "6a411e989d9472faae10a430",
          status: "scheduled",
        },
      ],
    }),
    now: NOW,
  });
  assert.equal(duplicate.ok, false);
  assert.ok(
    duplicate.blockers.includes("held-duplicate:already-in-verified-ledger"),
  );

  const ambiguous = verifyPrePublish({
    ...readyEntry({
      pendingAttempts: [
        {
          episodeId: "maidan-bill-cafe-20270106",
          language: "ru",
          platform: "instagram",
          accountId: "6a411e989d9472faae10a430",
          status: "post-dispatched-needs-reconciliation",
        },
      ],
    }),
    now: NOW,
  });
  assert.equal(ambiguous.ok, false);
  assert.ok(
    ambiguous.blockers.includes(
      "held-ambiguous:reconcile-existing-provider-id-first",
    ),
  );
});

test("Task 4.2: dry-run batch proves partial success isolation, interruption/resume without duplicate, and ambiguous provider-ID reconciliation", () => {
  const ig = readyEntry();
  const fbDisconnected = readyEntry({
    target: { platform: "facebook", accountId: "6b145428ebb2edc0b5789da6" },
    liveAccount: {
      status: "disconnected",
      isActive: false,
      needsReconnection: true,
      username: "HSK AI",
    },
  });
  const yt = readyEntry({
    target: { platform: "youtube", accountId: "6ac96e053f8f4ffc10b0655f" },
    liveAccount: { username: "hskai-app" },
  });
  const ttAmbiguous = readyEntry({
    target: { platform: "tiktok", accountId: "6ae16327a2845fbdb07e5ccb" },
    liveAccount: { username: "hskai.app" },
  });
  const ttKey = "maidan-bill-cafe-20270106/ru/tiktok/6ae16327a2845fbdb07e5ccb";

  // Pass 1: interrupted after 1 admitted target (IG), FB held independently, YT & TT pending
  const pass1 = dryRunPublishBatch({
    items: [ig, fbDisconnected, yt, ttAmbiguous],
    interruptAfterCount: 1,
    now: NOW,
  });
  assert.equal(pass1.livePostCreated, false);
  assert.equal(pass1.interrupted, true);
  assert.equal(pass1.results[0].status, "dry-run-admitted");
  assert.equal(pass1.results[1].status, "held");
  assert.equal(pass1.results[2].status, "pending-after-interruption");
  assert.equal(pass1.results[3].status, "pending-after-interruption");

  // Pass 2: resume skips IG, keeps FB held, admits YT, reconciles ambiguous TT by original provider ID
  const pass2 = dryRunPublishBatch({
    items: [ig, fbDisconnected, yt, ttAmbiguous],
    alreadyCompletedKeys: new Set(pass1.completedKeys),
    simulatedResponses: {
      [ttKey]: {
        kind: "ambiguous",
        providerPostId: "6b9999999999999999999999",
      },
    },
    providerReadbacks: {
      [ttKey]: {
        id: "6b9999999999999999999999",
        status: "scheduled",
        scheduledFor: "2027-01-06T13:00:00Z",
        platforms: [
          {
            platform: "tiktok",
            accountId: "6ae16327a2845fbdb07e5ccb",
            status: "pending",
          },
        ],
      },
    },
    now: NOW,
  });
  assert.equal(pass2.livePostCreated, false);
  assert.equal(pass2.results[0].status, "skipped-already-completed");
  assert.equal(pass2.results[1].status, "held");
  assert.equal(pass2.results[2].status, "dry-run-admitted");
  assert.equal(pass2.results[3].status, "reconciled-scheduled");
  assert.equal(pass2.results[3].reconciled.mayAutoRetry, false);

  // Unknown provider readback stays unresolved and never allows blind retry
  const unknown = reconcileAmbiguousPost({
    attempt: {
      accountId: "6ae16327a2845fbdb07e5ccb",
      platform: "tiktok",
      providerPostId: "6b9999999999999999999999",
    },
    providerReadback: null,
  });
  assert.equal(unknown.status, "unresolved-ambiguous");
  assert.equal(unknown.mayAutoRetry, false);
});

test("Task 4.3: single-scheduler cutover fences outgoing writer, blocks on unresolved ambiguous post, and safely rolls back", () => {
  const ledgerV1 = [{ id: "post-1", status: "scheduled" }];
  const s0 = createSchedulerCutoverState({
    activeWriter: "local-mac-scheduler",
    ledger: ledgerV1,
    now: NOW,
  });
  assert.equal(s0.liveMigrationExecuted, false);
  assert.equal(
    assertActiveSchedulerWriter(s0, {
      writerId: "local-mac-scheduler",
      writerEpoch: 1,
    }),
    true,
  );

  // Ambiguous unresolved post blocks cutover
  const blocked = beginSchedulerCutover(s0, {
    incomingWriter: "cloud-scheduler",
    ledger: ledgerV1,
    ambiguousAttempts: [
      {
        key: "amb-1",
        accountId: "acc1",
        platform: "instagram",
        providerPostId: "p1",
      },
    ],
    providerReadbacks: {},
    now: NOW + 1000,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "unresolved_ambiguous_posts_block_cutover");

  // Once reconciled, cutover drains & transfers lease to cloud-scheduler
  const draining = beginSchedulerCutover(s0, {
    incomingWriter: "cloud-scheduler",
    ledger: ledgerV1,
    ambiguousAttempts: [
      {
        key: "amb-1",
        accountId: "acc1",
        platform: "instagram",
        providerPostId: "p1",
      },
    ],
    providerReadbacks: {
      "amb-1": {
        id: "p1",
        status: "published",
        platforms: [
          { platform: "instagram", accountId: "acc1", status: "published" },
        ],
      },
    },
    now: NOW + 2000,
  });
  assert.equal(draining.ok, true);
  // Outgoing local writer is now fenced!
  assert.throws(
    () =>
      assertActiveSchedulerWriter(draining.state, {
        writerId: "local-mac-scheduler",
        writerEpoch: 1,
      }),
    /scheduler_cutover_in_progress/,
  );

  const completed = completeSchedulerCutover(draining.state, {
    expectedLedger: ledgerV1,
    now: NOW + 3000,
  });
  assert.equal(completed.ok, true);
  assert.equal(completed.activeWriter, "cloud-scheduler");
  assert.equal(
    assertActiveSchedulerWriter(completed.state, {
      writerId: "cloud-scheduler",
      writerEpoch: completed.writerEpoch,
    }),
    true,
  );
  assert.throws(
    () =>
      assertActiveSchedulerWriter(completed.state, {
        writerId: "local-mac-scheduler",
        writerEpoch: 1,
      }),
    /fenced_stale_writer/,
  );

  // Rollback fences cloud-scheduler, preserves reconciled ambiguous post without recreating, restores local-mac-scheduler
  const ledgerV2 = [...ledgerV1, { id: "post-2", status: "scheduled" }];
  const rolledBack = rollbackSchedulerCutover(completed.state, {
    restoreWriter: "local-mac-scheduler",
    latestVerifiedLedger: ledgerV2,
    ambiguousAttempts: [
      {
        key: "amb-2",
        accountId: "acc1",
        platform: "youtube",
        providerPostId: "p2",
      },
    ],
    providerReadbacks: {},
    now: NOW + 4000,
  });
  assert.equal(rolledBack.ok, true);
  assert.equal(rolledBack.restoredWriter, "local-mac-scheduler");
  assert.equal(rolledBack.ambiguousRecreated, 0);
  assert.equal(rolledBack.unresolvedRequiringManualCheck.length, 1);
  // Fenced cloud-scheduler can no longer write!
  assert.throws(
    () =>
      assertActiveSchedulerWriter(rolledBack.state, {
        writerId: "cloud-scheduler",
        writerEpoch: completed.writerEpoch,
      }),
    /fenced_stale_writer/,
  );
  assert.equal(
    assertActiveSchedulerWriter(rolledBack.state, {
      writerId: "local-mac-scheduler",
      writerEpoch: rolledBack.writerEpoch,
    }),
    true,
  );
});

test("Studio holds missing or stale human face reviews in every direction", () => {
  const proof = readyEntry().creativePackage.faceReview;
  for (const direction of ["professional", "shop", "hsk-ai", "owner"]) {
    for (const faceReview of [
      null,
      { ...proof, result: "unreviewed" },
      { ...proof, version: "old" },
      { ...proof, videoSha256: H3 },
      { ...proof, coverSha256: H3 },
    ]) {
      const result = verifyPrePublish({
        ...readyEntry({
          target: { direction },
          creativePackage: { faceReview },
        }),
        now: NOW,
      });
      assert.ok(
        result.blockers.includes("held-privacy:review-final-video-and-cover"),
      );
    }
  }
  assert.equal(
    verifyPrePublish({
      ...readyEntry({
        creativePackage: { faceReview: { ...proof, result: "blur-verified" } },
      }),
      now: NOW,
    }).ok,
    true,
  );
});

test("Task 4.2: separates Zernio media upload, reserved slot, and confirmed platform post receipts", () => {
  const mediaUploadOnly = {
    status: "media-uploaded",
    mediaUrl: "https://media.zernio.com/tmp/upload-1.mp4",
    content: { id: "maidan-bill-cafe-20270106", language: "ru" },
    platform: "instagram",
    accountId: "6a411e989d9472faae10a430",
  };
  const slotReserved = {
    status: "scheduled",
    zernioPostId: "6b9999999999999999999991",
    scheduledFor: "2027-01-06T13:00:00Z",
    platform: "instagram",
    accountId: "6a411e989d9472faae10a430",
  };
  const postConfirmed = {
    status: "published",
    zernioPostId: "6b9999999999999999999992",
    platformPostId: "ig_18000000001",
    publishedAt: "2027-01-06T13:00:05Z",
    platform: "instagram",
    accountId: "6a411e989d9472faae10a430",
  };
  const publishedWithoutNativeId = {
    status: "published",
    zernioPostId: "6b9999999999999999999993",
    publishedAt: "2027-01-06T13:00:05Z",
  };

  const cUpload = classifyPublicationStage(mediaUploadOnly);
  assert.equal(cUpload.stage, "media-uploaded");
  assert.equal(cUpload.countsAsMediaUpload, true);
  assert.equal(cUpload.countsAsSlotReserved, false);
  assert.equal(cUpload.countsAsPublished, false);
  assert.equal(cUpload.eligibleForPerformance, false);

  const cSlot = classifyPublicationStage(slotReserved);
  assert.equal(cSlot.stage, "slot-reserved");
  assert.equal(cSlot.countsAsSlotReserved, true);
  assert.equal(cSlot.countsAsPublished, false);
  assert.equal(cSlot.eligibleForPerformance, false);

  const cPost = classifyPublicationStage(postConfirmed);
  assert.equal(cPost.stage, "post-confirmed");
  assert.equal(cPost.countsAsPublished, true);
  assert.equal(cPost.eligibleForPerformance, true);

  // Claimed "published" without native platformPostId is downgraded to ambiguous
  const cMissingNative = classifyPublicationStage(publishedWithoutNativeId);
  assert.equal(cMissingNative.stage, "ambiguous-unreconciled");
  assert.equal(cMissingNative.countsAsPublished, false);
  assert.equal(cMissingNative.eligibleForPerformance, false);

  const summary = summarizePublicationStages([
    mediaUploadOnly,
    slotReserved,
    postConfirmed,
    publishedWithoutNativeId,
  ]);
  assert.equal(summary.mediaUploaded, 1);
  assert.equal(summary.slotReserved, 1);
  assert.equal(summary.postConfirmed, 1);
  assert.equal(summary.ambiguous, 1);
  assert.equal(summary.performanceEligibleCount, 1);
  assert.equal(summary.nonPublishedMediaOrSlotsCount, 2);

  // Media upload receipt alone does NOT falsely block pre-publish as an already-booked duplicate
  const notBlockedByMediaUpload = verifyPrePublish({
    ...readyEntry({ ledgerRecords: [mediaUploadOnly] }),
    now: NOW,
  });
  assert.equal(notBlockedByMediaUpload.ok, true);
});

test("Task 4.3: read-only cutover and rollback rehearsal validates against real publications.json and publication-control without mutation", () => {
  const rehearsal = rehearseCutoverWithControl({
    root: ROOT,
    incomingWriter: "cloud-scheduler",
    now: NOW,
  });
  assert.equal(rehearsal.ok, true);
  assert.equal(rehearsal.liveMigrationExecuted, false);
  assert.ok(rehearsal.ledgerRecordsCount > 0);
  assert.match(rehearsal.ledgerDigest, /^[a-f0-9]{64}$/);
  assert.equal(rehearsal.digestUnchangedAfterRollback, true);
  assert.equal(rehearsal.restoredWriter, "local-mac-scheduler");
  assert.equal(rehearsal.ambiguousRecreated, 0);

  // Computed key lookup works when ambiguousAttempt omits explicit .key
  const computedRehearsal = rehearseCutoverWithControl({
    root: ROOT,
    incomingWriter: "cloud-scheduler",
    ambiguousAttempts: [
      {
        accountId: "acc1",
        platform: "instagram",
        providerPostId: "p-computed",
      },
    ],
    providerReadbacks: {
      "instagram:acc1:p-computed": {
        id: "p-computed",
        status: "scheduled",
        scheduledFor: "2027-01-06T13:00:00Z",
        platforms: [
          { platform: "instagram", accountId: "acc1", status: "scheduled" },
        ],
      },
    },
    now: NOW,
  });
  assert.equal(computedRehearsal.ok, true);
  assert.equal(computedRehearsal.ambiguousRecreated, 0);
});
