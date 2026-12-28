/**
 * Safe post-publish media purge for Kantent & HSK AI SHOP (local review/ and Cloudflare R2).
 *
 * Designed so BOTH automated post-publish sweepers AND any authorized agent
 * (via MCP `purge_published_media` or CLI `npm run content:purge-media`) can reclaim
 * heavy `.mp4` and QA still binaries without EVER risking unposted, scheduled,
 * ambiguous, pinned (`S12.04g`), or voice-profile-referenced files.
 *
 * Preserves all immutable metadata, SHA-256 hashes, `status.json`, `approval.json`,
 * `publications.json`, `captions.vtt`, `cue-timeline.json`, and `post.md`.
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LEDGER_REL = "content/feedback/publications.json";
const PURGE_RECEIPT_FILE = "media-purge-receipt.json";
const DISPATCH_FILE_RE = /^codex-local-publication-[a-f0-9]{24}\.json$/;
const PROTECTED_STAGE_RE =
  /pending|approved|scheduled|publishing|processing|partial|failed|queued|draft|blocked/i;
const PURGEABLE_STILL_DIRS = new Set(["stills", "cue-frames", "live-event-stills"]);
const SAFE_AGENT_RE = /^[a-zA-Z0-9._:-]{1,64}$/;

function tryReadJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function collectVoiceProfileProtectedPaths(root) {
  const protectedAbs = new Set();
  const candidates = [
    path.join(root, "content", "voice-profile.json"),
    path.join(root, "content", "expert-voice-profile.json"),
  ];
  const localesDir = path.join(root, "content", "locales");
  if (fs.existsSync(localesDir)) {
    for (const entry of fs.readdirSync(localesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      candidates.push(
        path.join(localesDir, entry.name, "voice-profile.json"),
        path.join(localesDir, entry.name, "expert-voice-profile.json"),
      );
    }
  }
  for (const file of candidates) {
    const profile = tryReadJson(file);
    if (!profile) continue;
    for (const rel of [
      profile.sampleAudio,
      profile.sampleCaptions,
      profile.auditionApproval?.sampleAudio,
    ]) {
      if (typeof rel === "string" && rel.trim()) {
        protectedAbs.add(path.resolve(root, rel));
      }
    }
  }
  return protectedAbs;
}

function isVerifiedPublishedReceipt(entry) {
  if (!entry || typeof entry !== "object") return false;
  const status = String(entry.status ?? "").toLowerCase();
  const postId = String(entry.zernioPostId ?? entry.postId ?? "").trim();
  return status === "published" && postId.length > 0;
}

function publishedTimestampMs(entry) {
  const raw = entry?.publishedAt ?? entry?.verifiedAt ?? entry?.updatedAt ?? null;
  const ms = raw ? Date.parse(raw) : Number.NaN;
  return Number.isFinite(ms) ? ms : null;
}

function collectPackageDirs(root, scope) {
  const reviewRoot = path.join(root, "review");
  if (!fs.existsSync(reviewRoot)) return [];
  const found = [];

  const visit = (dir, kind, depth) => {
    if (depth > 5) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const names = new Set(entries.map((e) => e.name));
    if (names.has("status.json") || names.has("publications.json")) {
      found.push({ dir, kind });
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (
        entry.name.startsWith(".") ||
        entry.name === "_archive" ||
        entry.name === "archive" ||
        entry.name === "gemini-production" ||
        entry.name === "approvals" ||
        PURGEABLE_STILL_DIRS.has(entry.name)
      ) {
        continue;
      }
      const nextKind =
        depth === 0 && entry.name === "shop"
          ? "shop"
          : depth === 0 && entry.name === "promos"
            ? "kantent"
            : kind;
      visit(path.join(dir, entry.name), nextKind, depth + 1);
    }
  };

  visit(reviewRoot, "kantent", 0);
  return found
    .filter((item) => scope === "all" || item.kind === scope)
    .sort((a, b) => a.dir.localeCompare(b.dir));
}

function collectHeavyFiles(dir, protectedAbs) {
  const files = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isFile() && /\.mp4$/i.test(entry.name)) {
      if (!protectedAbs.has(abs)) {
        files.push({ path: abs, kind: "video" });
      }
    } else if (entry.isDirectory() && PURGEABLE_STILL_DIRS.has(entry.name)) {
      const walkStills = (sub) => {
        for (const child of fs.readdirSync(sub, { withFileTypes: true })) {
          const childAbs = path.join(sub, child.name);
          if (child.isDirectory()) walkStills(childAbs);
          else if (child.isFile() && /\.(png|jpe?g|webp)$/i.test(child.name)) {
            if (!protectedAbs.has(childAbs)) {
              files.push({ path: childAbs, kind: "still" });
            }
          }
        }
      };
      walkStills(abs);
    }
  }
  return files;
}

function inspectLocalPackageEligibility({
  root,
  dir,
  kind,
  ledgerRecords,
  protectedAbs,
  nowMs,
  minAgeMs,
}) {
  const relDir = path.relative(root, dir);
  const status = tryReadJson(path.join(dir, "status.json"));
  const publications = tryReadJson(path.join(dir, "publications.json"));

  // Fail closed on pinned media (e.g., S12.04g HSK AI limit-window product video).
  if (status?.retention === "pinned" || status?.pinned === true || status?.s1204gActive === true) {
    return { eligible: false, reason: "pinned-retention", relDir, kind };
  }

  // Never purge un-reconciled local dispatch files.
  let entries = [];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return { eligible: false, reason: "unreadable-dir", relDir, kind };
  }
  for (const name of entries) {
    if (!DISPATCH_FILE_RE.test(name)) continue;
    const dispatch = tryReadJson(path.join(dir, name));
    if (!dispatch || String(dispatch.status ?? "").toLowerCase() !== "published") {
      return { eligible: false, reason: "unreconciled-dispatch", relDir, kind };
    }
  }

  // Must have explicit verified-published status (not scheduled/pending/partial/failed/ambiguous).
  const stage = String(status?.stage ?? "");
  if (stage && stage !== "zernio-published" && stage !== "published" && PROTECTED_STAGE_RE.test(stage)) {
    return { eligible: false, reason: `protected-stage:${stage}`, relDir, kind };
  }

  // Collect all local + tracked verified receipts for this package's contentHash / videoSha256.
  const localRecords = Array.isArray(publications?.records)
    ? publications.records.flatMap((r) => (Array.isArray(r.platforms) ? r.platforms : [r]))
    : [];
  const statusRecords = Array.isArray(status?.publicationRecords) ? status.publicationRecords : [];
  const platformPackages = status?.platformPackages && typeof status.platformPackages === "object"
    ? Object.entries(status.platformPackages)
    : [];

  const expectedHashes = new Set();
  for (const [, pkg] of platformPackages) {
    if (typeof pkg?.videoSha256 === "string" && /^[a-f0-9]{64}$/.test(pkg.videoSha256)) {
      expectedHashes.add(pkg.videoSha256);
    }
  }
  if (typeof status?.videoSha256 === "string" && /^[a-f0-9]{64}$/.test(status.videoSha256)) {
    expectedHashes.add(status.videoSha256);
  }

  const matchingLedger = ledgerRecords.filter(
    (rec) => expectedHashes.size > 0 && expectedHashes.has(rec?.videoSha256),
  );
  const allReceipts = [...localRecords, ...statusRecords, ...matchingLedger];

  if (!allReceipts.length) {
    return { eligible: false, reason: "no-verified-receipt", relDir, kind };
  }
  if (allReceipts.some((r) => !isVerifiedPublishedReceipt(r))) {
    return { eligible: false, reason: "non-published-receipt-present", relDir, kind };
  }

  // If platformPackages enumerates target platforms, require every target platform to be verified published.
  if (platformPackages.length > 0) {
    const publishedPlatforms = new Set(
      allReceipts.map((r) => String(r.platform ?? "").toLowerCase()).filter(Boolean),
    );
    for (const [platformName] of platformPackages) {
      if (!publishedPlatforms.has(platformName.toLowerCase())) {
        return {
          eligible: false,
          reason: `missing-platform-receipt:${platformName}`,
          relDir,
          kind,
        };
      }
    }
  }

  // Enforce grace period (minAgeMs) since latest verified published timestamp.
  if (minAgeMs > 0) {
    const times = allReceipts.map(publishedTimestampMs).filter((t) => t !== null);
    if (!times.length) {
      return { eligible: false, reason: "missing-published-timestamp", relDir, kind };
    }
    const latestMs = Math.max(...times);
    if (nowMs - latestMs < minAgeMs) {
      return { eligible: false, reason: "within-grace-window", relDir, kind };
    }
  }

  const heavyFiles = collectHeavyFiles(dir, protectedAbs);
  if (!heavyFiles.length) {
    return { eligible: false, reason: "already-purged", relDir, kind };
  }

  return {
    eligible: true,
    reason: "verified-published",
    relDir,
    kind,
    heavyFiles,
    videoSha256s: [...expectedHashes].sort(),
    verifiedPostIds: [...new Set(allReceipts.map((r) => String(r.zernioPostId ?? r.postId)))].sort(),
  };
}

/**
 * Purge heavy rendered binaries (`.mp4` + QA stills) from local `review/` packages
 * whose destinations are 100% provider-verified `published`.
 */
export async function purgePublishedLocalMedia({
  root = DEFAULT_ROOT,
  scope = "all",
  dryRun = false,
  minAgeHours = 0,
  agentName = "unknown-agent",
  now = new Date(),
} = {}) {
  if (!["all", "kantent", "shop"].includes(scope)) {
    throw new Error(`Invalid purge scope "${scope}". Expected all, kantent, or shop.`);
  }
  if (!Number.isFinite(minAgeHours) || minAgeHours < 0) {
    throw new Error("minAgeHours must be a non-negative number.");
  }
  const safeAgent = SAFE_AGENT_RE.test(String(agentName ?? ""))
    ? String(agentName)
    : "unknown-agent";
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(String(now));
  if (!Number.isFinite(nowMs)) throw new Error("Invalid now timestamp.");
  const minAgeMs = minAgeHours * 3600 * 1000;

  const ledger = tryReadJson(path.join(root, LEDGER_REL));
  const ledgerRecords = Array.isArray(ledger?.records) ? ledger.records : [];
  const protectedAbs = collectVoiceProfileProtectedPaths(root);
  const dirs = collectPackageDirs(root, scope);

  const purgedPackages = [];
  const skipped = {};
  let deletedCount = 0;
  let freedBytes = 0;

  for (const { dir, kind } of dirs) {
    const check = inspectLocalPackageEligibility({
      root,
      dir,
      kind,
      ledgerRecords,
      protectedAbs,
      nowMs,
      minAgeMs,
    });
    if (!check.eligible) {
      skipped[check.reason] = (skipped[check.reason] ?? 0) + 1;
      continue;
    }

    const deletedFiles = [];
    let pkgFreedBytes = 0;
    for (const file of check.heavyFiles) {
      let size = 0;
      try {
        size = (await fsp.stat(file.path)).size;
      } catch {
        continue;
      }
      if (!dryRun) {
        await fsp.unlink(file.path);
      }
      deletedFiles.push({
        relativePath: path.relative(dir, file.path),
        kind: file.kind,
        bytes: size,
      });
      pkgFreedBytes += size;
      deletedCount += 1;
      freedBytes += size;
    }

    const receipt = {
      schemaVersion: 1,
      dryRun,
      purgedAt: new Date(nowMs).toISOString(),
      purgedByAgent: safeAgent,
      scope: kind,
      videoSha256s: check.videoSha256s,
      verifiedPostIds: check.verifiedPostIds,
      deletedFiles,
      freedBytes: pkgFreedBytes,
    };

    if (!dryRun && deletedFiles.length > 0) {
      const receiptPath = path.join(dir, PURGE_RECEIPT_FILE);
      const existing = tryReadJson(receiptPath);
      const history = Array.isArray(existing?.history) ? existing.history : [];
      history.push(receipt);
      await fsp.writeFile(
        receiptPath,
        JSON.stringify(
          {
            schemaVersion: 1,
            lastPurgedAt: receipt.purgedAt,
            totalFreedBytes: history.reduce((sum, h) => sum + (h.freedBytes ?? 0), 0),
            history,
          },
          null,
          2,
        ) + "\n",
        "utf8",
      );
    }

    purgedPackages.push({
      packageDir: check.relDir,
      kind,
      deletedCount: deletedFiles.length,
      freedBytes: pkgFreedBytes,
      videoSha256s: check.videoSha256s,
    });
  }

  return {
    schemaVersion: 1,
    mode: "local",
    scope,
    dryRun,
    agentName: safeAgent,
    checkedPackages: dirs.length,
    purgedPackageCount: purgedPackages.length,
    deletedCount,
    freedBytes,
    freedMb: Number((freedBytes / (1024 * 1024)).toFixed(2)),
    purgedPackages,
    skippedReasons: skipped,
  };
}

/**
 * Cloud R2 / D1 parity adapter: enforces the exact same fail-closed retention rules
 * before invoking `deleteObject(r2Key)` on Cloudflare R2.
 *
 * Each object record shape:
 * {
 *   r2Key: string,
 *   sha256: string,
 *   bytes: number,
 *   retention: "ephemeral" | "pinned" | "cached",
 *   purgedAt?: string | null,
 *   targetSlots: Array<{ platform: string, status: string, zernioPostId?: string, publishedAt?: string }>
 * }
 */
export async function purgeR2PublishedObjects({
  objects = [],
  deleteObject,
  dryRun = false,
  minAgeHours = 0,
  agentName = "cloud-gc",
  now = new Date(),
} = {}) {
  if (!dryRun && typeof deleteObject !== "function") {
    throw new TypeError("purgeR2PublishedObjects requires a deleteObject(r2Key) function unless dryRun is true.");
  }
  const safeAgent = SAFE_AGENT_RE.test(String(agentName ?? ""))
    ? String(agentName)
    : "cloud-gc";
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(String(now));
  if (!Number.isFinite(nowMs)) throw new Error("Invalid now timestamp.");
  const minAgeMs = minAgeHours * 3600 * 1000;

  const deleted = [];
  const skipped = {};
  let freedBytes = 0;

  for (const obj of objects) {
    if (!obj || typeof obj.r2Key !== "string" || !obj.r2Key.trim()) {
      skipped["invalid-object"] = (skipped["invalid-object"] ?? 0) + 1;
      continue;
    }
    if (obj.purgedAt) {
      skipped["already-purged"] = (skipped["already-purged"] ?? 0) + 1;
      continue;
    }
    if (obj.retention !== "ephemeral") {
      skipped[`protected-retention:${obj.retention ?? "unknown"}`] =
        (skipped[`protected-retention:${obj.retention ?? "unknown"}`] ?? 0) + 1;
      continue;
    }
    if (!Array.isArray(obj.targetSlots) || obj.targetSlots.length === 0) {
      skipped["no-target-slots"] = (skipped["no-target-slots"] ?? 0) + 1;
      continue;
    }
    if (!obj.targetSlots.every(isVerifiedPublishedReceipt)) {
      skipped["unverified-or-pending-slot"] = (skipped["unverified-or-pending-slot"] ?? 0) + 1;
      continue;
    }
    if (minAgeMs > 0) {
      const times = obj.targetSlots.map(publishedTimestampMs).filter((t) => t !== null);
      if (!times.length || nowMs - Math.max(...times) < minAgeMs) {
        skipped["within-grace-window"] = (skipped["within-grace-window"] ?? 0) + 1;
        continue;
      }
    }

    if (!dryRun) {
      await deleteObject(obj.r2Key);
    }
    const bytes = Number.isFinite(obj.bytes) && obj.bytes > 0 ? obj.bytes : 0;
    freedBytes += bytes;
    deleted.push({
      r2Key: obj.r2Key,
      sha256: obj.sha256 ?? null,
      bytes,
      purgedAt: new Date(nowMs).toISOString(),
      purgedByAgent: safeAgent,
    });
  }

  return {
    schemaVersion: 1,
    mode: "r2",
    dryRun,
    agentName: safeAgent,
    checkedObjects: objects.length,
    deletedCount: deleted.length,
    freedBytes,
    freedMb: Number((freedBytes / (1024 * 1024)).toFixed(2)),
    deleted,
    skippedReasons: skipped,
  };
}

function parseCliArgs(argv) {
  const opts = { scope: "all", dryRun: false, minAgeHours: 0, agentName: "cli-agent", json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--scope" && argv[i + 1]) opts.scope = argv[++i];
    else if (arg === "--min-age-hours" && argv[i + 1]) opts.minAgeHours = Number(argv[++i]);
    else if (arg === "--agent" && argv[i + 1]) opts.agentName = argv[++i];
  }
  return opts;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const opts = parseCliArgs(process.argv.slice(2));
  const result = await purgePublishedLocalMedia({
    root: DEFAULT_ROOT,
    scope: opts.scope,
    dryRun: opts.dryRun,
    minAgeHours: opts.minAgeHours,
    agentName: opts.agentName,
  });
  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `[purge-published-media] scope=${result.scope} dryRun=${result.dryRun} checked=${result.checkedPackages} purged=${result.purgedPackageCount} files=${result.deletedCount} freed=${result.freedMb}MB`,
    );
    if (Object.keys(result.skippedReasons).length) {
      console.log("Skipped:", JSON.stringify(result.skippedReasons));
    }
  }
}
