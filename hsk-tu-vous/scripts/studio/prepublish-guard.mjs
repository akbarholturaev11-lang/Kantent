// Unified pre-publish re-verification and dry-run failure/reconciliation simulation (Task 4.2).
// Never dispatches live posts, mutates calendars, or expands publishing authority.
import { isAccountHealthy } from "./route-health.mjs";
import { verifyFinalMediaFaceReview } from "./face-review-policy.mjs";
import { evaluateJitPrePublish } from "../shop-factory/jit-publish-guard.mjs";

const SHA_RE = /^[a-f0-9]{64}$/;
const ALLOWED_AUTHORITIES = new Set([
  "exact-owner-preview",
  "weekly-standing-approval",
  "weekly-expert",
]);

/**
 * Classifies a Zernio/provider receipt into its exact lifecycle stage so uploaded media
 * and reserved slots are recorded separately and never counted as confirmed publications
 * or performance-eligible posts (Task 4.2 / studio-release spec).
 */
export function classifyPublicationStage(receipt) {
  if (!receipt || typeof receipt !== "object") {
    return {
      stage: "failed-or-invalid",
      countsAsMediaUpload: false,
      countsAsSlotReserved: false,
      countsAsPublished: false,
      eligibleForPerformance: false,
      requiresReconciliation: false,
    };
  }
  const status = String(receipt.status ?? "");
  const hasPlatformPostId =
    typeof receipt.platformPostId === "string" &&
    receipt.platformPostId.trim().length > 0;
  const hasPublishedAt = Number.isFinite(Date.parse(receipt.publishedAt ?? ""));
  const hasProviderPostId =
    typeof (receipt.zernioPostId ?? receipt.providerPostId) === "string" &&
    String(receipt.zernioPostId ?? receipt.providerPostId).trim().length > 0;
  const hasScheduledFor = Number.isFinite(
    Date.parse(receipt.scheduledFor ?? ""),
  );
  const hasMediaEvidence = Boolean(
    receipt.mediaUrl ||
      receipt.mediaUploadId ||
      receipt.zernioMediaUrl ||
      status === "media-uploaded",
  );

  if (status === "published") {
    if (hasPlatformPostId && hasPublishedAt) {
      return {
        stage: "post-confirmed",
        countsAsMediaUpload: true,
        countsAsSlotReserved: true,
        countsAsPublished: true,
        eligibleForPerformance: true,
        requiresReconciliation: false,
      };
    }
    return {
      stage: "ambiguous-unreconciled",
      countsAsMediaUpload: hasMediaEvidence || hasProviderPostId,
      countsAsSlotReserved: hasProviderPostId,
      countsAsPublished: false,
      eligibleForPerformance: false,
      requiresReconciliation: true,
    };
  }
  if (status === "scheduled" && hasProviderPostId && hasScheduledFor) {
    return {
      stage: "slot-reserved",
      countsAsMediaUpload: true,
      countsAsSlotReserved: true,
      countsAsPublished: false,
      eligibleForPerformance: false,
      requiresReconciliation: false,
    };
  }
  if (
    status === "media-uploaded" ||
    (hasMediaEvidence && !hasProviderPostId && !hasPlatformPostId && status === "")
  ) {
    return {
      stage: "media-uploaded",
      countsAsMediaUpload: true,
      countsAsSlotReserved: false,
      countsAsPublished: false,
      eligibleForPerformance: false,
      requiresReconciliation: false,
    };
  }
  if (
    [
      "post-dispatched-needs-reconciliation",
      "post-created-awaiting-verification",
      "unknown",
      "partial",
      "scheduled",
    ].includes(status)
  ) {
    return {
      stage: "ambiguous-unreconciled",
      countsAsMediaUpload: hasMediaEvidence || hasProviderPostId,
      countsAsSlotReserved: false,
      countsAsPublished: false,
      eligibleForPerformance: false,
      requiresReconciliation: true,
    };
  }
  return {
    stage: "failed-or-invalid",
    countsAsMediaUpload: hasMediaEvidence,
    countsAsSlotReserved: false,
    countsAsPublished: false,
    eligibleForPerformance: false,
    requiresReconciliation: false,
  };
}

export function summarizePublicationStages(receipts = []) {
  const counts = {
    mediaUploaded: 0,
    slotReserved: 0,
    postConfirmed: 0,
    ambiguous: 0,
    failedOrInvalid: 0,
  };
  for (const r of receipts) {
    const c = classifyPublicationStage(r);
    if (c.stage === "media-uploaded") counts.mediaUploaded += 1;
    else if (c.stage === "slot-reserved") counts.slotReserved += 1;
    else if (c.stage === "post-confirmed") counts.postConfirmed += 1;
    else if (c.stage === "ambiguous-unreconciled") counts.ambiguous += 1;
    else counts.failedOrInvalid += 1;
  }
  return {
    totalReceipts: receipts.length,
    ...counts,
    performanceEligibleCount: counts.postConfirmed,
    nonPublishedMediaOrSlotsCount: counts.mediaUploaded + counts.slotReserved,
  };
}

/**
 * Re-verifies exact creative hash, active publish authority, live account, source/offer/media freshness,
 * trackable link, pause flags, and duplicate/ambiguous history right before dispatch.
 */
export function verifyPrePublish({
  target,
  creativePackage,
  approval,
  authorityMode = "exact-owner-preview",
  liveAccount = null,
  sourceBinding = null,
  linkReadback = null,
  ledgerRecords = [],
  pendingAttempts = [],
  globalPaused = false,
  pausedLanguages = [],
  marketingPaused = false,
  shopInputs = null,
  now = Date.now(),
} = {}) {
  const blockers = [];

  if (
    !target?.id ||
    !target?.language ||
    !target?.platform ||
    !target?.accountId
  ) {
    blockers.push("held-target:missing-target-identity");
  }
  if (globalPaused === true)
    blockers.push("held-paused:global-publication-paused");
  if (
    Array.isArray(pausedLanguages) &&
    pausedLanguages.includes(target?.language)
  ) {
    blockers.push(`held-paused:language-paused:${target.language}`);
  }
  if (target?.direction === "shop" && marketingPaused !== false) {
    blockers.push("held-paused:shop-marketing-paused");
  }

  // Authority verification (never expands authority)
  if (!ALLOWED_AUTHORITIES.has(authorityMode)) {
    blockers.push(`held-authority:unsupported-mode:${authorityMode}`);
  }
  if (target?.direction === "shop" && authorityMode !== "exact-owner-preview") {
    blockers.push("held-authority:shop-requires-exact-owner-preview");
  }
  if (target?.secondary === true && authorityMode !== "exact-owner-preview") {
    blockers.push(
      "held-authority:secondary-expert-requires-exact-owner-preview",
    );
  }

  // The final video and cover may differ from the reviewed source stills.
  const privacyCheck = verifyFinalMediaFaceReview({
    videoSha256: creativePackage?.videoSha256,
    coverSha256: creativePackage?.coverSha256,
    faceReview: creativePackage?.faceReview,
    requireMovingTrack:
      creativePackage?.externalFootage === true ||
      creativePackage?.faceReview?.sourceType === "external-moving-video",
  });
  if (!privacyCheck.ok) {
    blockers.push("held-privacy:review-final-video-and-cover");
  }

  // Exact creative hash vs approval match
  if (!creativePackage || !SHA_RE.test(creativePackage.videoSha256 ?? "")) {
    blockers.push("held-creative:missing-verified-video-hash");
  }
  if (!approval || approval.state !== "approved-for-zernio-publishing") {
    blockers.push("held-approval:missing-active-approval");
  } else {
    if (approval.expiresAt && !(Date.parse(approval.expiresAt) > now)) {
      blockers.push("held-approval:approval-expired");
    }
    if (approval.videoSha256 !== creativePackage?.videoSha256) {
      blockers.push("held-hash-drift:video-changed-since-approval");
    }
    if (
      creativePackage?.coverSha256 &&
      approval.coverSha256 !== creativePackage.coverSha256
    ) {
      blockers.push("held-hash-drift:cover-changed-since-approval");
    }
    if (
      creativePackage?.postSha256 &&
      approval.postSha256 !== creativePackage.postSha256
    ) {
      blockers.push("held-hash-drift:post-copy-changed-since-approval");
    }
    if (
      approval.accountId !== target?.accountId ||
      approval.platform !== target?.platform
    ) {
      blockers.push("held-approval:account-or-platform-mismatch");
    }
  }

  // Live account readback
  if (!liveAccount) {
    blockers.push("held-account:missing-live-readback");
  } else if (
    liveAccount.id !== target?.accountId ||
    liveAccount.platform !== target?.platform
  ) {
    blockers.push("held-account:identity-mismatch");
  } else if (!isAccountHealthy(liveAccount)) {
    blockers.push(
      `held-account-disconnected:${liveAccount.username ?? liveAccount.id}`,
    );
  }

  // Source / product / offer / promo / media rights freshness
  if (!sourceBinding || sourceBinding.ok !== true) {
    blockers.push(
      `held-freshness:${(sourceBinding?.errors ?? ["missing-source-binding"]).join(",")}`,
    );
  } else {
    if (
      creativePackage?.videoFactRevision &&
      sourceBinding.videoFactRevision !== creativePackage.videoFactRevision
    ) {
      blockers.push("held-freshness:video-source-revision-drifted");
    }
    if (
      creativePackage?.offerCopyRevision &&
      sourceBinding.offerCopyRevision !== creativePackage.offerCopyRevision
    ) {
      blockers.push("held-freshness:offer-or-copy-revision-drifted");
    }
  }

  // Trackable link verification (when link is expected or present)
  if (target?.requiresTrackedLink || linkReadback !== null) {
    const checkedMs = Date.parse(linkReadback?.checkedAt ?? "");
    const freshCheck =
      Number.isFinite(checkedMs) &&
      now >= checkedMs &&
      now - checkedMs <= 60000;
    const validStatus =
      linkReadback?.status === 200 || linkReadback?.status === 302;
    if (
      !linkReadback ||
      linkReadback.active !== true ||
      !validStatus ||
      !freshCheck ||
      !String(linkReadback.trackedUrl ?? "").startsWith("https://") ||
      (target?.expectedTrackedUrl &&
        linkReadback.trackedUrl !== target.expectedTrackedUrl)
    ) {
      blockers.push("held-link:tracked-link-unverified-or-expired");
    }
  }

  // Delegate SHOP-specific JIT checks when SHOP payload is supplied
  if (target?.direction === "shop" && shopInputs) {
    const jit = evaluateJitPrePublish({
      ...shopInputs,
      liveZernioAccount: liveAccount,
      marketingPaused,
      linkReadback,
      now,
    });
    if (!jit.ok) {
      for (const b of jit.blockers) {
        if (!blockers.includes(b)) blockers.push(b);
      }
    }
  }

  // Duplicate check against verified publication ledger
  const dupMatches = ledgerRecords.filter(
    (r) =>
      r.content?.id === target?.id &&
      r.content?.language === target?.language &&
      r.platform === target?.platform &&
      r.accountId === target?.accountId &&
      ["scheduled", "published"].includes(r.status),
  );
  if (dupMatches.length > 0) {
    blockers.push("held-duplicate:already-in-verified-ledger");
  }

  // Ambiguous / pending attempt check (never retry blindly!)
  const ambiguous = pendingAttempts.filter(
    (a) =>
      a.episodeId === target?.id &&
      a.language === target?.language &&
      a.platform === target?.platform &&
      a.accountId === target?.accountId &&
      [
        "post-dispatched-needs-reconciliation",
        "post-created-awaiting-verification",
        "unknown",
        "partial",
      ].includes(a.status),
  );
  if (ambiguous.length > 0) {
    blockers.push("held-ambiguous:reconcile-existing-provider-id-first");
  }

  return {
    ok: blockers.length === 0,
    decision: blockers.length === 0 ? "ready-for-authorized-publisher" : "held",
    targetKey: `${target?.id ?? "?"}/${target?.language ?? "?"}/${target?.platform ?? "?"}/${target?.accountId ?? "?"}`,
    blockers,
    dispatchAuthorized: false,
  };
}

/**
 * Reconciles an ambiguous publish attempt strictly by original provider post ID (or exact matched readback).
 * Never authorizes blind duplicate reposting when status remains uncertain.
 */
export function reconcileAmbiguousPost({
  attempt,
  providerReadback = null,
} = {}) {
  if (!attempt?.accountId || !attempt?.platform) {
    return {
      status: "unresolved-ambiguous",
      mayAutoRetry: false,
      reason: "invalid-attempt",
    };
  }
  if (!providerReadback) {
    return {
      status: "unresolved-ambiguous",
      mayAutoRetry: false,
      reason: "provider-readback-unavailable",
    };
  }
  const idMatches =
    attempt.providerPostId && providerReadback.id === attempt.providerPostId;
  const externalMatches =
    !attempt.providerPostId &&
    attempt.externalId &&
    providerReadback.externalId === attempt.externalId;

  const targetMatch = (providerReadback.platforms ?? []).find(
    (p) => p.platform === attempt.platform && p.accountId === attempt.accountId,
  );
  if ((!idMatches && !externalMatches) || !targetMatch) {
    return {
      status: "unresolved-ambiguous",
      mayAutoRetry: false,
      reason: "provider-identity-mismatch",
    };
  }
  if (
    providerReadback.status === "published" &&
    targetMatch.status === "published"
  ) {
    return {
      status: "reconciled-published",
      providerPostId: providerReadback.id,
      nativePostId: targetMatch.platformPostId ?? null,
      mayAutoRetry: false,
    };
  }
  if (
    providerReadback.status === "scheduled" &&
    ["pending", "scheduled"].includes(targetMatch.status)
  ) {
    return {
      status: "reconciled-scheduled",
      providerPostId: providerReadback.id,
      scheduledFor: providerReadback.scheduledFor ?? null,
      mayAutoRetry: false,
    };
  }
  if (providerReadback.status === "failed" || targetMatch.status === "failed") {
    return {
      status: "reconciled-failed",
      providerPostId: providerReadback.id,
      mayAutoRetry: false, // Requires explicit fresh review & cause fix before any new attempt.
      errorCategory: targetMatch.error?.category ?? "provider-failed",
    };
  }
  return {
    status: "unresolved-ambiguous",
    providerPostId: providerReadback.id ?? null,
    mayAutoRetry: false,
    reason: `transient-or-partial:${providerReadback.status}`,
  };
}

/**
 * Dry-run (zero-write) multi-target batch rehearsal proving expiry, interruption/resume,
 * partial success isolation, and ambiguous-post reconciliation without creating any live post.
 */
export function dryRunPublishBatch({
  items = [],
  alreadyCompletedKeys = new Set(),
  interruptAfterCount = null,
  simulatedResponses = {},
  providerReadbacks = {},
  now = Date.now(),
} = {}) {
  const results = [];
  const completedKeys = new Set(alreadyCompletedKeys);
  let attemptedThisPass = 0;
  let interrupted = false;

  for (const entry of items) {
    const pre = verifyPrePublish({ ...entry, now });
    if (completedKeys.has(pre.targetKey)) {
      results.push({
        targetKey: pre.targetKey,
        status: "skipped-already-completed",
        dryRun: true,
      });
      continue;
    }
    if (!pre.ok) {
      results.push({
        targetKey: pre.targetKey,
        status: "held",
        blockers: pre.blockers,
        dryRun: true,
      });
      continue;
    }
    if (
      interruptAfterCount !== null &&
      attemptedThisPass >= interruptAfterCount
    ) {
      interrupted = true;
      results.push({
        targetKey: pre.targetKey,
        status: "pending-after-interruption",
        dryRun: true,
      });
      continue;
    }
    attemptedThisPass += 1;
    const sim = simulatedResponses[pre.targetKey] ?? { kind: "ok" };
    if (sim.kind === "ambiguous") {
      const reconciled = reconcileAmbiguousPost({
        attempt: {
          accountId: entry.target.accountId,
          platform: entry.target.platform,
          providerPostId: sim.providerPostId ?? null,
          externalId: sim.externalId ?? null,
        },
        providerReadback: providerReadbacks[pre.targetKey] ?? null,
      });
      if (
        ["reconciled-published", "reconciled-scheduled"].includes(
          reconciled.status,
        )
      ) {
        completedKeys.add(pre.targetKey);
      }
      results.push({
        targetKey: pre.targetKey,
        status: reconciled.status,
        reconciled,
        dryRun: true,
      });
      continue;
    }
    completedKeys.add(pre.targetKey);
    results.push({
      targetKey: pre.targetKey,
      status: "dry-run-admitted",
      dryRun: true,
    });
  }

  return {
    dryRun: true,
    livePostCreated: false,
    interrupted,
    completedKeys: [...completedKeys],
    results,
  };
}
