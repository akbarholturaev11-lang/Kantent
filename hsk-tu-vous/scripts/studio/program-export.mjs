// Restore an immutable private Studio master into the existing publication path.
// No TTS, render, approval, provider upload or dispatch.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { root, read, check, hash, sha } from "./base.mjs";
import { planProduction } from "./production-control.mjs";
import { professionalBrief, programId } from "./professional-program.mjs";
import { inspectProduction, verifyMaster } from "./cloud/receipt.mjs";
import { identities } from "./cloud/production-input.mjs";
import { assertFinalMediaFaceReview } from "./face-review-policy.mjs";
import { atomicJson } from "../publication-control.mjs";
import { assertProgramExport } from "./program-export-check.mjs";
import { weekOf } from "./cloud/keys.mjs";
import { shotSections } from "./stage-plan.mjs";
import { captionsToSrt, episodeContentHash } from "../lib.mjs";
import { verifySrt } from "./qa.mjs";

export async function exportProgram(
  { id, date, io, destination = path.join(root, "review", id) },
  deps = {},
) {
  const plan = planProduction({
    lane: "professional",
    language: "ru",
    week: weekOf(date),
    storyId: id,
  });
  check(plan.calendar.scheduledFor.slice(0, 10) === date, "wrong program date");
  const receipt = await (deps.inspect ?? inspectProduction)(io, plan);
  check(
    receipt.status === "technical-review" &&
      receipt.id === plan.id &&
      receipt.scriptHash === plan.scriptHash,
    "Studio master unavailable: " + receipt.status,
  );
  const job = JSON.parse(await io(plan.id + "/script"));
  const { key } = identities(job);
  const packet = await io(key + "/packet");
  const digest = sha(packet),
    raw = await io(digest + "/receipt"),
    video = await io(digest + "/master");
  const render = verifyMaster(packet, raw, video, job);
  check(
    render.sha256 === receipt.sha256 && job.caption === plan.caption,
    "master or caption changed",
  );
  const { plan: timeline } = JSON.parse(packet);
  const words = timeline.track.flatMap((shot) => shot.words);
  const srt = captionsToSrt(
    words,
    read("content/visual-system.json").captions,
    shotSections(timeline.track, timeline.frames, timeline.fps),
  );
  verifySrt(srt, job.narration, (timeline.frames * 1000) / timeline.fps);
  const episode = {
    ...professionalBrief(id).episode,
    studioProduction: {
      canonicalSource: hash(professionalBrief(id).episode),
      week: plan.week,
      order: plan.id,
      source: plan.source,
      decision: plan.decision,
      packetSha256: digest,
      videoSha256: render.sha256,
    },
    captions: words,
    captionSource: "studio-verified-word-timestamps",
    durationFrames: timeline.frames,
  };
  episode.contentIdentity = {
    id,
    type: "expert",
    language: "ru",
    sourceHash: plan.scriptHash,
  };
  assertProgramExport(episode);
  check(
    !fs.existsSync(destination),
    "review already exists, inspect the saved export",
  );
  const parent = path.dirname(destination);
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  const staging = fs.mkdtempSync(path.join(parent, ".program-"));
  try {
    fs.writeFileSync(path.join(staging, "video.mp4"), video);
    const cover = path.join(staging, "cover.jpg");
    (
      deps.cover ??
      ((input, out) =>
        execFileSync(
          "ffmpeg",
          [
            "-v",
            "error",
            "-xerror",
            "-i",
            input,
            "-vf",
            "scale=1080:1920",
            "-frames:v",
            "1",
            "-q:v",
            "2",
            out,
          ],
          { stdio: "pipe" },
        ))
    )(path.join(staging, "video.mp4"), cover);
    const contentHash = episodeContentHash(episode),
      coverSha256 = sha(fs.readFileSync(cover));
    const base = {
      contentHash,
      baseContentHash: contentHash,
      contentVersionId: id + "-" + contentHash.slice(0, 24),
      endingPolicy: "no-cta",
      videoSha256: render.sha256,
      coverSha256,
      captionsSha256: sha(Buffer.from(srt)),
    };
    const packages = {};
    for (const platform of ["instagram", "tiktok"]) {
      const folder =
        platform === "instagram" ? staging : path.join(staging, platform);
      fs.mkdirSync(folder, { recursive: true });
      if (platform !== "instagram") {
        fs.linkSync(
          path.join(staging, "video.mp4"),
          path.join(folder, "video.mp4"),
        );
        fs.linkSync(cover, path.join(folder, "cover.jpg"));
      }
      const caption = episode.caption + "\n\nТема: " + episode.title + "\n";
      const relative = platform === "instagram" ? "" : platform + "/";
      fs.writeFileSync(
        path.join(folder, "episode.json"),
        JSON.stringify(episode, null, 2) + "\n",
      );
      fs.writeFileSync(path.join(folder, "captions.srt"), srt);
      fs.writeFileSync(path.join(folder, "post.md"), caption);
      packages[platform] = {
        ...base,
        platform,
        episode: relative + "episode.json",
        video: relative + "video.mp4",
        cover: relative + "cover.jpg",
        post: relative + "post.md",
        captions: relative + "captions.srt",
        postSha256: sha(Buffer.from(caption)),
      };
    }
    const status = {
      stage: "rendered-pending-owner-approval",
      sourceRevision: {
        localHeadSha: render.sha ?? null,
        sourceTreeClean: render.sha ? true : null,
      },
      publicationAuthorized: false,
      contentHash,
      contentVersionId: base.contentVersionId,
      platformPackages: packages,
    };
    fs.writeFileSync(
      path.join(staging, "status.json"),
      JSON.stringify(status, null, 2) + "\n",
    );
    fs.writeFileSync(path.join(staging, "studio-receipt.json"), raw);
    fs.writeFileSync(
      path.join(staging, "studio-plan.json"),
      JSON.stringify(timeline),
    );
    fs.renameSync(staging, destination);
    return {
      id,
      destination,
      videoSha256: render.sha256,
      publicationAuthorized: false,
      next: "review exact picture and speech, then use existing Expert secondary approval",
    };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

// The reviewer supplies checks against the exact master. This records QA,
// leaving the existing exact-preview approval and publication guards in charge.
export function recordProgramReview({
  id,
  qa,
  destination = path.join(root, "review", id),
}) {
  const episode = JSON.parse(
    fs.readFileSync(path.join(destination, "episode.json")),
  );
  const status = JSON.parse(
    fs.readFileSync(path.join(destination, "status.json")),
  );
  check(
    status.stage === "rendered-pending-owner-approval" &&
      !status.publicationAuthorized &&
      !episode.studioReview,
    "inspect existing review or approval before changing an export",
  );
  assertProgramExport(episode);
  check(
    episode.id === id && status.contentHash === episodeContentHash(episode),
    "saved export changed",
  );
  for (const [platform, p] of Object.entries(status.platformPackages)) {
    check(p.contentHash === status.contentHash, "platform export changed");
    for (const [file, key] of [
      ["video", "videoSha256"],
      ["cover", "coverSha256"],
      ["captions", "captionsSha256"],
      ["post", "postSha256"],
    ])
      check(
        sha(fs.readFileSync(path.join(destination, p[file]))) === p[key],
        "reviewed " + platform + " " + file + " changed",
      );
    assertFinalMediaFaceReview({
      videoSha256: p.videoSha256,
      coverSha256: p.coverSha256,
      faceReview: qa.faceReview,
    });
  }
  const revised = { ...episode, studioReview: qa };
  assertProgramExport(revised, { review: true });
  const contentHash = episodeContentHash(revised),
    contentVersionId = id + "-" + contentHash.slice(0, 24);
  for (const p of Object.values(status.platformPackages)) {
    Object.assign(p, {
      contentHash,
      baseContentHash: contentHash,
      contentVersionId,
      faceReview: qa.faceReview,
    });
    atomicJson(path.join(destination, p.episode), revised);
  }
  atomicJson(path.join(destination, "status.json"), {
    ...status,
    contentHash,
    contentVersionId,
  });
  return { id, contentVersionId, publicationAuthorized: false };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [id, date] = process.argv.slice(2);
  if (process.argv[4] === "--record-review") {
    console.log(
      JSON.stringify(
        recordProgramReview({ id, qa: JSON.parse(fs.readFileSync(date)) }),
      ),
    );
    process.exit(0);
  }
  const { store } = await import("./cloud/factory-store.mjs");
  const file = path.join(root, "review/server/.transfer");
  const grant = fs.existsSync(file)
    ? fs.readFileSync(file, "utf8").trim()
    : undefined;
  if (grant)
    check(/^[a-f0-9]{64}$/.test(grant), "invalid private readback grant");
  console.log(
    JSON.stringify(
      await exportProgram({ id, date, io: store("professional", grant) }),
    ),
  );
}
