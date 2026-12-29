import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { purgePublishedLocalMedia, purgeR2PublishedObjects } from "./purge-published-media.mjs";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);
const SHA_C = "c".repeat(64);

function makeTempProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kantent-purge-test-"));
  fs.mkdirSync(path.join(root, "content", "feedback"), { recursive: true });
  fs.mkdirSync(path.join(root, "review"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "content", "feedback", "publications.json"),
    JSON.stringify({ schemaVersion: 1, records: [] }),
  );
  return root;
}

function writePkg(root, relDir, { status, publications, files = {}, dispatchFiles = {} }) {
  const dir = path.join(root, "review", relDir);
  fs.mkdirSync(dir, { recursive: true });
  if (status) fs.writeFileSync(path.join(dir, "status.json"), JSON.stringify(status, null, 2));
  if (publications) {
    fs.writeFileSync(path.join(dir, "publications.json"), JSON.stringify(publications, null, 2));
  }
  for (const [name, content] of Object.entries(files)) {
    const abs = path.join(dir, name);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  for (const [name, content] of Object.entries(dispatchFiles)) {
    fs.writeFileSync(path.join(dir, name), JSON.stringify(content));
  }
  return dir;
}

test("purgePublishedLocalMedia deletes only verified published MP4s/stills and preserves metadata & hashes", async () => {
  const root = makeTempProject();
  const dir = writePkg(root, "shop/pack-1/f01-ru", {
    status: {
      stage: "zernio-published",
      videoSha256: SHA_A,
      platformPackages: {
        instagram: { video: "instagram.mp4", videoSha256: SHA_A },
        telegram: { video: "telegram.mp4", videoSha256: SHA_A },
      },
    },
    publications: {
      schemaVersion: 1,
      records: [
        {
          platforms: [
            { platform: "instagram", status: "published", zernioPostId: "zp_1", publishedAt: "2026-12-27T10:00:00Z" },
            { platform: "telegram", status: "published", zernioPostId: "zp_2", publishedAt: "2026-12-27T10:05:00Z" },
          ],
        },
      ],
    },
    files: {
      "instagram.mp4": Buffer.alloc(4096, 1),
      "telegram.mp4": Buffer.alloc(4096, 2),
      "stills/cue-01.png": Buffer.alloc(1024, 3),
      "post.md": "Caption kept forever",
      "captions.vtt": "WEBVTT\n",
    },
  });

  // Dry run deletes nothing
  const dry = await purgePublishedLocalMedia({
    root,
    scope: "shop",
    dryRun: true,
    agentName: "codex-agent",
    now: new Date("2026-12-28T12:00:00Z"),
  });
  assert.equal(dry.deletedCount, 3);
  assert.equal(fs.existsSync(path.join(dir, "instagram.mp4")), true);

  // Real purge removes MP4 + stills, preserves metadata + writes receipt
  const res = await purgePublishedLocalMedia({
    root,
    scope: "shop",
    dryRun: false,
    agentName: "antigravity-agent",
    now: new Date("2026-12-28T12:00:00Z"),
  });
  assert.equal(res.deletedCount, 3);
  assert.equal(res.freedBytes, 4096 + 4096 + 1024);
  assert.equal(fs.existsSync(path.join(dir, "instagram.mp4")), false);
  assert.equal(fs.existsSync(path.join(dir, "stills/cue-01.png")), false);
  assert.equal(fs.existsSync(path.join(dir, "status.json")), true);
  assert.equal(fs.existsSync(path.join(dir, "publications.json")), true);
  assert.equal(fs.existsSync(path.join(dir, "post.md")), true);
  assert.equal(fs.existsSync(path.join(dir, "captions.vtt")), true);

  const receipt = JSON.parse(fs.readFileSync(path.join(dir, "media-purge-receipt.json"), "utf8"));
  assert.equal(receipt.history.length, 1);
  assert.deepEqual(receipt.history[0].videoSha256s, [SHA_A]);
  assert.equal(receipt.history[0].purgedByAgent, "antigravity-agent");

  // Idempotent on second invocation by another agent
  const second = await purgePublishedLocalMedia({
    root,
    scope: "shop",
    dryRun: false,
    agentName: "claude-agent",
    now: new Date("2026-12-28T13:00:00Z"),
  });
  assert.equal(second.deletedCount, 0);
  assert.equal(second.skippedReasons["already-purged"], 1);
});

test("purgePublishedLocalMedia refuses scheduled, partial, pinned S12.04g, and un-reconciled packages", async () => {
  const root = makeTempProject();

  // 1. Scheduled (not published yet)
  const scheduledDir = writePkg(root, "ep-scheduled", {
    status: { stage: "zernio-scheduled", videoSha256: SHA_A },
    publications: {
      schemaVersion: 1,
      records: [{ platforms: [{ platform: "instagram", status: "scheduled", zernioPostId: "zp_sched" }] }],
    },
    files: { "instagram.mp4": Buffer.alloc(2048, 1) },
  });

  // 2. Partial (instagram published, tiktok still missing)
  const partialDir = writePkg(root, "ep-partial", {
    status: {
      stage: "zernio-published",
      platformPackages: {
        instagram: { video: "instagram.mp4", videoSha256: SHA_B },
        tiktok: { video: "tiktok.mp4", videoSha256: SHA_B },
      },
    },
    publications: {
      schemaVersion: 1,
      records: [{ platforms: [{ platform: "instagram", status: "published", zernioPostId: "zp_ig" }] }],
    },
    files: { "instagram.mp4": Buffer.alloc(2048, 2), "tiktok.mp4": Buffer.alloc(2048, 2) },
  });

  // 3. Pinned S12.04g limit-window video
  const pinnedDir = writePkg(root, "shop/pack-1/f23-limit-window", {
    status: { stage: "published", retention: "pinned", s1204gActive: true, videoSha256: SHA_C },
    publications: {
      schemaVersion: 1,
      records: [{ platforms: [{ platform: "shop-s1204g", status: "published", zernioPostId: "s12_1" }] }],
    },
    files: { "limit-window.mp4": Buffer.alloc(2048, 3) },
  });

  // 4. Un-reconciled local dispatch file
  const ambigDir = writePkg(root, "ep-ambiguous", {
    status: { stage: "zernio-published", videoSha256: SHA_A },
    publications: {
      schemaVersion: 1,
      records: [{ platforms: [{ platform: "instagram", status: "published", zernioPostId: "zp_ok" }] }],
    },
    files: { "instagram.mp4": Buffer.alloc(2048, 4) },
    dispatchFiles: {
      "codex-local-publication-0123456789abcdef01234567.json": { status: "publishing" },
    },
  });

  const res = await purgePublishedLocalMedia({ root, scope: "all", dryRun: false, agentName: "any-agent" });
  assert.equal(res.deletedCount, 0);
  assert.equal(fs.existsSync(path.join(scheduledDir, "instagram.mp4")), true);
  assert.equal(fs.existsSync(path.join(partialDir, "instagram.mp4")), true);
  assert.equal(fs.existsSync(path.join(pinnedDir, "limit-window.mp4")), true);
  assert.equal(fs.existsSync(path.join(ambigDir, "instagram.mp4")), true);
});

test("purgeR2PublishedObjects enforces ephemeral + all-slots-published + grace window invariants", async () => {
  const deletedKeys = [];
  const res = await purgeR2PublishedObjects({
    objects: [
      {
        r2Key: "renders/pack1/f01/master.mp4",
        sha256: SHA_A,
        bytes: 10_000_000,
        retention: "ephemeral",
        targetSlots: [
          { platform: "instagram", status: "published", zernioPostId: "zp_1", publishedAt: "2026-12-27T00:00:00Z" },
          { platform: "telegram", status: "published", zernioPostId: "zp_2", publishedAt: "2026-12-27T01:00:00Z" },
        ],
      },
      {
        r2Key: "s12-04g/prd_1/active.mp4",
        sha256: SHA_B,
        bytes: 8_000_000,
        retention: "pinned",
        targetSlots: [
          { platform: "shop-s1204g", status: "published", zernioPostId: "s12_1", publishedAt: "2026-12-27T00:00:00Z" },
        ],
      },
      {
        r2Key: "renders/pack1/f02/master.mp4",
        sha256: SHA_C,
        bytes: 9_000_000,
        retention: "ephemeral",
        targetSlots: [
          { platform: "instagram", status: "published", zernioPostId: "zp_3", publishedAt: "2026-12-27T00:00:00Z" },
          { platform: "tiktok", status: "scheduled", zernioPostId: "zp_4" },
        ],
      },
      {
        r2Key: "renders/pack1/f03/master.mp4",
        sha256: SHA_A,
        bytes: 5_000_000,
        retention: "ephemeral",
        targetSlots: [
          { platform: "instagram", status: "published", zernioPostId: "zp_5", publishedAt: "2026-12-28T11:30:00Z" },
        ],
      },
    ],
    deleteObject: async (key) => {
      deletedKeys.push(key);
    },
    minAgeHours: 2,
    agentName: "worker-cron",
    now: new Date("2026-12-28T12:00:00Z"),
  });

  assert.deepEqual(deletedKeys, ["renders/pack1/f01/master.mp4"]);
  assert.equal(res.deletedCount, 1);
  assert.equal(res.freedBytes, 10_000_000);
  assert.equal(res.skippedReasons["protected-retention:pinned"], 1);
  assert.equal(res.skippedReasons["unverified-or-pending-slot"], 1);
  assert.equal(res.skippedReasons["within-grace-window"], 1);
});
