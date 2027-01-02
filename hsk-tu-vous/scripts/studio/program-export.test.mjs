import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { professionalBrief } from "./professional-program.mjs";
import { planProduction } from "./production-control.mjs";
import { programOrder, selectJob } from "./cloud/selection.mjs";
import { identities } from "./cloud/production-input.mjs";
import { exportProgram, recordProgramReview } from "./program-export.mjs";
import { assertProgramExport } from "./program-export-check.mjs";
import { hash, sha, read } from "./base.mjs";
import { expertExportIdentity } from "../platform-exports.mjs";
import { assertExpertEditorialReady } from "../expert-source.mjs";
import {
  expertDuplicateApprovalFilename,
  assertExpertDispatchApproval,
} from "../expert-publication.mjs";
import { buildBatch } from "../publication-batch.mjs";
import { HUMAN_FACE_POLICY } from "./face-review-policy.mjs";
const id = "expert-serial-028",
  date = "2027-01-31";
const order = planProduction({
  lane: "professional",
  language: "ru",
  week: "2027-01-25",
  storyId: id,
});
function fixture() {
  const job = selectJob(order),
    words = job.narration
      .split(/\s+/u)
      .map((text, i) => ({ text, startMs: i * 100, endMs: (i + 1) * 100 }));
  let index = 0,
    track = job.parts.map((part) => {
      const count = part.split(/\s+/u).length;
      const from = index * 3,
        copy = words.slice(index, index + count);
      index += count;
      return { from, to: index * 3, words: copy };
    });
  const timeline = {
    fps: 30,
    frames: words.length * 3,
    track,
    id,
    direction: "professional",
    language: "ru",
    cast: job.story.cast,
    scriptHash: job.story.scriptHash,
    rendererRevision: job.story.rendererRevision,
  };
  const video = Buffer.from("synthetic video fixture".repeat(600));
  const packet = Buffer.from(JSON.stringify({ plan: timeline }));
  const receipt = {
    input: sha(packet),
    sha256: sha(video),
    audio: hash("synthetic"),
    frames: timeline.frames,
    parts: track.length,
  };
  const db = new Map([
    [order.id + "/script", Buffer.from(JSON.stringify(job))],
    [identities(job).key + "/packet", packet],
    [sha(packet) + "/receipt", Buffer.from(JSON.stringify(receipt))],
    [sha(packet) + "/master", video],
  ]);
  return {
    db,
    packet,
    video,
    inspect: () => ({
      status: "technical-review",
      id: order.id,
      sha256: sha(video),
      scriptHash: job.story.scriptHash,
    }),
  };
}
const cover = (_, out) =>
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=black:s=1080x1920",
    "-frames:v",
    "1",
    "-q:v",
    "3",
    out,
  ]);
test("private master exports once into both existing secondary publication packages and accepts an exact final review", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "program-export-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const destination = path.join(dir, "review", id),
    f = fixture();
  const io = async (k) => f.db.get(k) ?? null;
  const r = await exportProgram(
    { id, date, io, destination },
    { inspect: f.inspect, cover },
  );
  assert.equal(r.publicationAuthorized, false);
  const readEpisode = () =>
    JSON.parse(fs.readFileSync(path.join(destination, "episode.json")));
  const readStatus = () =>
    JSON.parse(fs.readFileSync(path.join(destination, "status.json")));
  const episode = readEpisode(),
    status = readStatus();
  assert.equal(
    expertExportIdentity(episode).contentVersionId,
    status.contentVersionId,
  );
  assert.throws(() => assertExpertEditorialReady(episode), /final picture/);
  assert.equal(
    fs.readFileSync(path.join(destination, "tiktok/video.mp4")).equals(f.video),
    true,
  );
  const qa = {
    order: order.id,
    videoSha256: r.videoSha256,
    packetSha256: sha(f.packet),
    reviewer: "Synthetic test reviewer",
    checkedAt: "2027-01-01T00:00:00Z",
    pictureChecked: true,
    voiceChecked: true,
    languageChecked: true,
    claimsChecked: true,
    linksChecked: true,
    faceReview: {
      version: HUMAN_FACE_POLICY.version,
      result: "no-visible-human-faces",
      videoSha256: r.videoSha256,
      coverSha256: status.platformPackages.instagram.coverSha256,
    },
  };
  assert.throws(
    () =>
      recordProgramReview({
        id,
        destination,
        qa: { ...qa, voiceChecked: false },
      }),
    /final picture/,
  );
  recordProgramReview({ id, destination, qa });
  const current = readStatus();
  assertExpertEditorialReady(readEpisode());
  assert.notEqual(current.contentHash, status.contentHash);
  assert.equal(
    current.platformPackages.tiktok.contentVersionId,
    current.contentVersionId,
  );
  await assert.rejects(
    exportProgram({ id, date, io, destination }, { inspect: f.inspect, cover }),
    /already exists/,
  );
  // Exercise the unchanged secondary publishing batch against synthetic files.
  fs.mkdirSync(path.join(dir, "content"), { recursive: true });
  for (const name of ["languages", "telegram-agent"])
    fs.writeFileSync(
      path.join(dir, "content", name + ".json"),
      JSON.stringify(read("content/" + name + ".json")),
    );
  fs.writeFileSync(
    path.join(dir, "content/publication-destinations.json"),
    JSON.stringify(read("content/publication-destinations.json")),
  );
  fs.mkdirSync(path.join(destination, "approvals"));
  for (const platform of ["instagram", "tiktok"]) {
    const p = current.platformPackages[platform],
      spec = read("content/publication-destinations.json")
        .expertDuplicateDestinations.platforms[platform];
    const target = {
      platform,
      accountId: spec.verifiedAccountId,
      accountName: spec.account,
      caption: episode.caption,
      ...(platform === "instagram"
        ? { instagramSettings: { shareToFeed: true, isAiGenerated: true } }
        : {
            tiktokSettings: {
              privacy_level: "PUBLIC_TO_EVERYONE",
              allow_comment: true,
              allow_duet: false,
              allow_stitch: false,
              content_preview_confirmed: true,
              express_consent_given: true,
              video_made_with_ai: true,
              commercialContentType: "brand_organic",
            },
          }),
    };
    const saved = {
      state: "approved-for-zernio-publishing",
      episodeId: id,
      approvedAt: "2027-01-01T00:00:00Z",
      contentHash: current.contentHash,
      contentVersionId: p.contentVersionId,
      endingPolicy: "no-cta",
      platformPackages: { [platform]: p },
      publicationIntent: {
        mode: "scheduled",
        timezone: "Asia/Shanghai",
        scheduledFor: order.calendar.scheduledFor,
        platforms: [target],
      },
    };
    fs.writeFileSync(
      path.join(
        destination,
        "approvals",
        expertDuplicateApprovalFilename(
          p.contentVersionId,
          platform,
          target.accountId,
        ),
      ),
      JSON.stringify(saved),
    );
  }
  const batch = buildBatch(
    dir,
    "secondary",
    [id + ":ru"],
    new Date("2027-01-01T00:00:00Z"),
  );
  assert.equal(batch.tasks.length, 2);
  assert.equal(batch.errors?.length ?? 0, 0);
});
test("no copy or QA on missing, changed or stale sources", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "program-hold-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = fixture(),
    io = async (k) => f.db.get(k) ?? null,
    destination = path.join(dir, id);
  await assert.rejects(
    exportProgram(
      { id, date, io, destination },
      { inspect: () => ({ status: "waiting" }) },
    ),
    /unavailable/,
  );
  assert.equal(fs.existsSync(destination), false);
  await assert.rejects(
    exportProgram(
      { id, date: "2027-01-30", io, destination },
      { inspect: f.inspect },
    ),
    /wrong program date/,
  );
  const raw = JSON.parse(f.db.get(order.id + "/script"));
  raw.caption += " modified";
  f.db.set(order.id + "/script", Buffer.from(JSON.stringify(raw)));
  await assert.rejects(
    exportProgram({ id, date, io, destination }, { inspect: f.inspect, cover }),
    /caption changed/,
  );
});
