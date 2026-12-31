// Studio MCP integration bridge for Task 3.4 & recovery fencing for Task 3.5.
// Read-only / lease-fenced orchestration wrapper: never modifies creative scripts, approved voice, or director/renderer.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { optionalJson, readJson } from "../publication-control.mjs";
import { voiceRuntime } from "../voice-runtime.mjs";
import {
  current as readControlState,
  claim,
  checkpoint,
  digest,
} from "../ai-operations.mjs";
import { productResult } from "../ai-outcomes.mjs";
import { readSupportFeedback } from "../ai-support-readback.mjs";

const STORY_RE = /^[a-z0-9-]+\.(ru|tg|uz)$/;
const SHA_RE = /^[a-f0-9]{64}$/;
const SAFE_SEG_RE = /^[a-zA-Z0-9._-]+$/;
const STUDIO_ROLES = new Set([
  "research",
  "writer",
  "director",
  "render",
  "qa",
  "media",
  "outcomes",
]);
const STAGE_STATES = new Set(["working", "blocked", "approval-pending"]);

const fileSha256 = (absPath) =>
  createHash("sha256").update(fs.readFileSync(absPath)).digest("hex");

function binaryPresent(cmd) {
  try {
    execFileSync(cmd, ["-version"], { stdio: "ignore", timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Enforces strict foreign-file rejection:
 * - Path must stay strictly inside an allowed subdirectory (no traversal, no symlink escape, no dotfiles).
 * - File must be a regular file and match expectedSha256 when provided.
 */
export function assertSafeStudioArtifact(
  root,
  relPath,
  { allowedPrefixes = ["review/studio/"], expectedSha256 = null } = {},
) {
  if (
    typeof relPath !== "string" ||
    !relPath.trim() ||
    relPath.includes("\0")
  ) {
    throw Error("foreign_file_rejected:invalid-path");
  }
  const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (
    relPath.startsWith("/") ||
    normalized
      .split("/")
      .some(
        (seg) =>
          !seg ||
          seg === "." ||
          seg === ".." ||
          !SAFE_SEG_RE.test(seg) ||
          seg.startsWith("."),
      )
  ) {
    throw Error("foreign_file_rejected:unsafe-segment");
  }
  if (!allowedPrefixes.some((p) => normalized.startsWith(p))) {
    throw Error("foreign_file_rejected:outside-allowed-prefix");
  }
  const resolvedRoot = fs.realpathSync(root);
  const abs = path.resolve(resolvedRoot, normalized);
  if (!fs.existsSync(abs)) {
    throw Error("foreign_file_rejected:missing-file");
  }
  const real = fs.realpathSync(abs);
  const allowedRoots = allowedPrefixes.map((p) =>
    path.resolve(resolvedRoot, p),
  );
  const insideAllowed = allowedRoots.some(
    (prefixRoot) =>
      real === prefixRoot || real.startsWith(prefixRoot + path.sep),
  );
  if (!insideAllowed) {
    throw Error("foreign_file_rejected:symlink-escape");
  }
  const stat = fs.statSync(real);
  if (!stat.isFile()) {
    throw Error("foreign_file_rejected:not-regular-file");
  }
  const actualSha = fileSha256(real);
  if (expectedSha256 !== null) {
    if (!SHA_RE.test(expectedSha256) || actualSha !== expectedSha256) {
      throw Error("foreign_file_rejected:hash-mismatch");
    }
  }
  return {
    path: normalized,
    realPath: real,
    bytes: stat.size,
    sha256: actualSha,
  };
}

/**
 * Returns explicit per-operation status ("working" | "blocked" | "approval-pending")
 * for all studio stages without mutating files or calling paid APIs.
 */
export function inspectStudioCapabilities(
  root,
  {
    voiceProbe = voiceRuntime,
    binaryProbe = binaryPresent,
    remoteBillingFree = false,
    remoteExecutionEnabled = false,
    now = new Date(),
  } = {},
) {
  const hasFile = (rel) => fs.existsSync(path.join(root, rel));
  const sourcesReady =
    hasFile("content/creative-formats.json") &&
    hasFile("content/languages.json") &&
    hasFile("content/publication-destinations.json");

  const capturePath = "public/promo-captures/uz/hsk-dictionary-20261213.png";
  let captureVerified = false;
  let captureSha256 = null;
  if (hasFile(capturePath)) {
    try {
      const checked = assertSafeStudioArtifact(root, capturePath, {
        allowedPrefixes: ["public/promo-captures/"],
      });
      captureVerified = checked.bytes > 0;
      captureSha256 = checked.sha256;
    } catch {
      captureVerified = false;
    }
  }

  let whisper = { executable: null, model: null };
  try {
    whisper = voiceProbe() ?? whisper;
  } catch {
    whisper = { executable: null, model: null };
  }
  const whisperReady = Boolean(whisper?.executable && whisper?.model);

  const ruVoice = optionalJson(path.join(root, "content/voice-profile.json"));
  const tgVoice = optionalJson(
    path.join(root, "content/locales/tg/voice-profile.json"),
  );
  const uzVoice = optionalJson(
    path.join(root, "content/locales/uz/voice-profile.json"),
  );
  const shopTg = optionalJson(
    path.join(root, "content/shop/channel-pacing.json"),
  )?.voiceProfiles?.tg;
  const tgExpertVoice = optionalJson(
    path.join(root, "content/locales/tg/expert-voice-profile.json"),
  );

  const ffmpegReady = binaryProbe("ffmpeg") && binaryProbe("ffprobe");
  const studioModulesReady =
    hasFile("scripts/studio/source.mjs") &&
    hasFile("scripts/studio/director.mjs") &&
    hasFile("scripts/studio/renderer.mjs") &&
    hasFile("scripts/studio/qa.mjs");
  const githubFactoryReady =
    hasFile("scripts/studio/cloud/desk-orders.mjs") &&
    hasFile("scripts/studio/production-control.mjs");

  const stages = {
    source_freshness: {
      state: sourcesReady ? "working" : "blocked",
      reason: sourcesReady
        ? "canonical-sources-present"
        : "missing-canonical-config",
    },
    real_screen_capture: {
      state: captureVerified ? "working" : "blocked",
      reason: captureVerified
        ? "verified-local-capture"
        : "missing-verified-capture",
      captureSha256,
    },
    whisper_stt: {
      state: whisperReady ? "working" : "blocked",
      reason: whisperReady
        ? "local-whisper-verified"
        : "whisper-binary-or-model-missing",
    },
    voice_profiles: {
      state:
        ruVoice?.status === "approved" &&
        tgVoice?.status === "approved" &&
        uzVoice?.status === "approved"
          ? tgExpertVoice?.status === "approved"
            ? "working"
            : "approval-pending"
          : "approval-pending",
      reason:
        ruVoice?.status !== "approved" ||
        tgVoice?.status !== "approved" ||
        uzVoice?.status !== "approved"
          ? "primary-voice-profile-pending"
          : tgExpertVoice?.status === "approved"
            ? "all-active-profiles-approved"
            : tgExpertVoice?.status === "pending-owner-approval"
              ? "tg-expert-audition-pending-owner-approval"
              : "tg-expert-production-profile-unselected",
      byLocale: {
        ru: ruVoice?.status ?? "missing",
        tg: tgVoice?.status ?? "missing",
        uz: uzVoice?.status ?? "missing",
        tgExpert: tgExpertVoice?.status ?? "missing",
        shopTgVoiced: shopTg?.status ?? "missing",
        tgExpertPrivateReview:
          shopTg?.voiceName === "Puck" && shopTg.status === "approved"
            ? "Puck"
            : "missing",
      },
    },
    studio_montage_and_qa: {
      state: studioModulesReady && ffmpegReady ? "working" : "blocked",
      reason:
        studioModulesReady && ffmpegReady
          ? "studio-pipeline-and-ffmpeg-ready"
          : "missing-studio-or-ffmpeg",
    },
    github_private_factory: {
      state: githubFactoryReady ? "working" : "blocked",
      reason: githubFactoryReady
        ? "github-actions-r2-factory-wired"
        : "missing-factory-modules",
    },
    remote_runner_execution: {
      state:
        remoteExecutionEnabled && remoteBillingFree
          ? "working"
          : "approval-pending",
      reason: !remoteBillingFree
        ? "railway-free-credits-exhausted-approval-required"
        : !remoteExecutionEnabled
          ? "kantent-cloud-execution-disabled"
          : "remote-runner-enabled",
    },
    publication_dispatch: {
      state: "approval-pending",
      reason: "exact-owner-preview-or-standing-qa-approval-required",
    },
  };

  return {
    asOf: now.toISOString(),
    stages,
    publicationAuthorized: false,
    remoteDispatched: false,
  };
}

/**
 * Inspects a private studio review package (job.json + verification.json + referenced artifacts),
 * rejecting foreign files, hash drift, stale revisions, and stale worker leases.
 */
export function inspectStudioPackage(
  root,
  { story, expectedRevision = null, expectedLease = null } = {},
) {
  if (!STORY_RE.test(story ?? "")) {
    throw Error("foreign_file_rejected:invalid-story-name");
  }
  const jobRel = `review/studio/${story}/job.json`;
  assertSafeStudioArtifact(root, jobRel, {
    allowedPrefixes: [`review/studio/${story}/`],
  });
  const job = readJson(path.join(root, jobRel));

  if (!SHA_RE.test(job?.revision ?? "") || !SHA_RE.test(job?.sha256 ?? "")) {
    throw Error("invalid_studio_job_receipt");
  }
  if (expectedRevision !== null && job.revision !== expectedRevision) {
    throw Error("stale_revision_rejected");
  }

  // Lease fencing against durable ai-operations state when expectedLease is supplied.
  if (expectedLease) {
    const state = readControlState(root);
    const active = state.jobs?.[expectedLease.key];
    if (
      !active ||
      active.generation !== expectedLease.generation ||
      active.status !== "running" ||
      active.until <= (expectedLease.now ?? Date.now())
    ) {
      throw Error("stale_worker_rejected");
    }
  }

  const revPrefix = `review/studio/${story}/${job.revision.slice(0, 16)}/`;
  const verifyRel = revPrefix + "verification.json";
  assertSafeStudioArtifact(root, verifyRel, { allowedPrefixes: [revPrefix] });
  const verification = readJson(path.join(root, verifyRel));

  if (
    verification.revision !== job.revision ||
    verification.sourceAudio !== job.sourceAudio
  ) {
    throw Error("stale_verification_receipt");
  }

  const required = [
    "video.mp4", "cover.jpg", "story.jpg", "contact.jpg", "captions.srt",
    "direction.json", "inputs.json",
  ];
  if (
    job.stage !== "private-review" || job.published !== false ||
    (job.name != null && job.name !== story) || verification.name !== story ||
    verification.language !== story.split(".")[1] ||
    !["hsk-ai", "professional", "shop"].includes(verification.direction) ||
    !SHA_RE.test(job.sourceAudio) ||
    verification.decoded?.technicalVerdict !== "PASS" ||
    verification.decoded.fullDecode !== true ||
    verification.decoded.revision !== job.revision ||
    verification.dispatchAuthorized !== false ||
    verification.files?.["video.mp4"] !== job.sha256 ||
    Object.keys(verification.files).length !== required.length ||
    required.some((name) => !SHA_RE.test(verification.files[name]))
  ) throw Error("incomplete_or_mismatched_review");
  const verifiedFiles = {};
  for (const [name, expectedHash] of Object.entries(verification.files ?? {})) {
    const checked = assertSafeStudioArtifact(root, revPrefix + name, {
      allowedPrefixes: [revPrefix],
      expectedSha256: expectedHash,
    });
    verifiedFiles[name] = { bytes: checked.bytes, sha256: checked.sha256 };
  }

  return {
    story,
    direction: verification.direction,
    language: verification.language,
    revision: job.revision,
    masterSha256: job.sha256,
    sourceAudioSha256: job.sourceAudio,
    technicalVerdict: verification.decoded?.technicalVerdict ?? "UNKNOWN",
    files: verifiedFiles,
    approval: job.approval ?? null,
    dispatchAuthorized: false,
  };
}

/**
 * Coordinates a lease-fenced studio work item across worker interruption and recovery.
 * Rejects stale workers, deduplicates identical requests, and prevents duplicate voice/cost/post.
 */
export async function executeFencedStudioJob(
  root,
  { id, language, input, now, ttl = 60000, runStage, clock = Date.now },
) {
  const lease = await claim(root, { id, language, input, now: now ?? clock(), ttl });
  if (lease.status === "reused") {
    return { status: "reused", result: lease.result, duplicateWork: 0 };
  }
  if (lease.status === "busy" || lease.status === "paused") {
    return { status: lease.status, result: null, duplicateWork: 0 };
  }
  await runStage(lease, async (step, result = null) =>
    checkpoint(root, lease, step, result, clock()),
  );
  const saved = readControlState(root).jobs[lease.key];
  if (saved?.generation !== lease.generation || saved.status !== "done")
    throw Error("missing_final_checkpoint");
  return { status: "completed", lease, result: saved.result, duplicateWork: 0 };
}

/**
 * Validates and builds a structured per-role handoff payload bridging local MCP
 * artifacts to server studio.work (Task 3.4). Preserves custom owner topic/style,
 * routes missing creative parts back to the author, and rejects foreign/stale files.
 */
export function buildRoleHandoffRecord(
  root,
  {
    role,
    holder,
    until = null,
    artifactPath = null,
    allowedPrefixes = ["review/studio/"],
    expectedSha256 = null,
    outputDigest = null,
    costUsd = null,
    error = null,
    nextAction = null,
    stageStatus = "working",
    brief = null,
    missingCreative = [],
    expectedRevision = null,
    actualRevision = null,
    expectedLease = null,
  } = {},
) {
  if (!STUDIO_ROLES.has(role)) throw Error("invalid_handoff_role");
  if (typeof holder !== "string" || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(holder))
    throw Error("invalid_handoff_holder");
  if (until !== null && (!Number.isFinite(until) || until <= 0))
    throw Error("invalid_handoff_deadline");
  if (!STAGE_STATES.has(stageStatus))
    throw Error("invalid_handoff_stage_status");
  if (
    costUsd !== null &&
    (typeof costUsd !== "number" ||
      !Number.isFinite(costUsd) ||
      costUsd < 0 ||
      costUsd > 1000)
  ) {
    throw Error("invalid_handoff_cost");
  }
  if (expectedRevision !== null && expectedRevision !== actualRevision) {
    throw Error("stale_revision_rejected");
  }
  if (expectedLease) {
    const state = readControlState(root);
    const active = state.jobs?.[expectedLease.key];
    if (
      !active ||
      active.generation !== expectedLease.generation ||
      active.status !== "running" ||
      active.until <= (expectedLease.now ?? Date.now())
    ) {
      throw Error("stale_worker_rejected");
    }
  }
  let verifiedArtifact = null;
  let resolvedDigest = outputDigest;
  if (artifactPath !== null) {
    verifiedArtifact = assertSafeStudioArtifact(root, artifactPath, {
      allowedPrefixes,
      expectedSha256,
    });
    if (resolvedDigest !== null && resolvedDigest !== verifiedArtifact.sha256) {
      throw Error("foreign_file_rejected:hash-mismatch");
    }
    resolvedDigest = verifiedArtifact.sha256;
  } else if (resolvedDigest !== null && !SHA_RE.test(resolvedDigest)) {
    throw Error("invalid_handoff_digest");
  }
  if (brief?.lane === "owner") {
    if (!String(brief.topic ?? "").trim() || !String(brief.style ?? "").trim()) {
      throw Error("owner_order_missing_topic_or_style");
    }
  }
  const missing = Array.isArray(missingCreative)
    ? missingCreative.map((x) => String(x).trim()).filter(Boolean)
    : [];
  const returnedToAuthor = missing.length > 0;
  return {
    op: returnedToAuthor ? "return-to-author" : error ? "block" : "finish",
    role,
    targetRole: returnedToAuthor ? "writer" : role,
    holder,
    until,
    outputDigest: resolvedDigest,
    costUsd,
    error:
      error ??
      (returnedToAuthor
        ? "missing-creative:" + missing.join("; ").slice(0, 200)
        : null),
    stageStatus: returnedToAuthor || error ? "blocked" : stageStatus,
    nextAction:
      nextAction ??
      (returnedToAuthor
        ? "author-complete-missing-creative"
        : error
          ? "resolve-blocker-and-retry"
          : "advance-next-role"),
    missingCreative: missing,
    ...(brief
      ? {
          brief: {
            lane: brief.lane,
            topic: brief.topic,
            style: brief.style,
            language: brief.language,
            platform: brief.platform,
          },
        }
      : {}),
    ...(verifiedArtifact ? { artifact: verifiedArtifact } : {}),
    publicationAuthorized: false,
  };
}

/**
 * Builds verified read/recovery adapters compatible with scripts/cloud-lifecycle-registry.mjs
 * without altering the 38 canonical local MCP tool declarations.
 */
export function createStudioLifecycleAdapters(root, { now = new Date() } = {}) {
  const evidenceId = `studio-${digest([root, now.toISOString().slice(0, 10)]).slice(0, 16)}`;
  return {
    get_product_outcomes: {
      validate: async (p) => ["shop", "hsk-ai"].includes(p?.product),
      probe: async () => ({ available: true, evidenceId }),
      read: async ({ payload }) => productResult(root, payload.product, now),
      project: async (res) => res,
    },
    recover_existing_job: {
      validate: async (p) =>
        typeof p?.story === "string" && STORY_RE.test(p.story),
      probe: async () => ({ available: true, evidenceId }),
      enqueue: async ({ ownerId, digest: jobDigest, payload }) => {
        const pkg = inspectStudioPackage(root, {
          story: payload.story,
          expectedRevision: payload.expectedRevision ?? null,
        });
        return {
          state: "completed",
          ownerId,
          digest: jobDigest,
          jobId: `rec_${pkg.revision.slice(0, 16)}`,
        };
      },
    },
    ingest_verified_support_feedback: {
      validate: async (p) => p?.mode === "read-status",
      probe: async () => ({ available: true, evidenceId }),
      enqueue: async ({ ownerId, digest: jobDigest }) => {
        const support = readSupportFeedback(root, now);
        return {
          state: support ? "completed" : "queued",
          ownerId,
          digest: jobDigest,
          jobId: `sup_${jobDigest.slice(0, 16)}`,
        };
      },
    },
  };
}
