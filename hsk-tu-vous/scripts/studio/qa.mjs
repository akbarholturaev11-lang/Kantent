// The private delivery receipt cannot grant approval, reserve a slot or dispatch a post.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { atomicJson } from "../publication-control.mjs";
import {
  check,
  fileHash,
  hash,
  norm,
  publicFile,
  read,
  root,
} from "./source.mjs";
import { checkChoices, intact, verify } from "./renderer.mjs";
import { soundArgs } from "./sound.mjs";
import { exactTechnicalReview } from "../../cloud/private-executor/owner-review-files.mjs";
import { checkMix } from "../mix-check.mjs";
import { verifyPlatformVideo } from "../render-platform-videos.mjs";

export function pcm(file) {
  const b = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      file,
      "-map",
      "0:a:0",
      "-ar",
      "8000",
      "-ac",
      "1",
      "-f",
      "s16le",
      "-",
    ],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  return new Int16Array(b.buffer, b.byteOffset, b.length / 2);
}
export function correlation(a, b) {
  let ab = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return ab / Math.sqrt(aa * bb);
}
export function verifySrt(text, spoken, durationMs) {
  const ms = (t) => {
    const [h, m, s, z] = t.split(/[:,]/).map(Number);
    return (h * 3600 + m * 60 + s) * 1000 + z;
  };
  const lines = text.trim().split(/\r?\n\r?\n/);
  let end = 0,
    all = "";
  for (const [i, block] of lines.entries()) {
    const [n, time, ...copy] = block.split(/\r?\n/);
    const [a, b] = time.split(" --> ").map(ms);
    check(
      Number(n) === i + 1 && a >= end && b > a && b <= durationMs + 40,
      "caption time mismatch " + n,
    );
    all += copy.join(" ");
    end = b;
  }
  check(norm(all) === norm(spoken), "caption copy mismatch");
  return lines.length;
}

export async function verifyReview(name, { plan, take }) {
  const folder = "review/studio/" + name;
  const job = read(folder + "/job.json");
  check(
    job.stage === "private-review" &&
      job.approval === null &&
      job.published === false &&
      job.remaining === 0,
    "unfinished or protected job",
  );
  const dir = path.join(root, folder, job.revision.slice(0, 16));
  const file = path.join(dir, "video.mp4");
  check(
    file === job.master &&
      intact(file, job.revision) &&
      job.sha256 === fileHash(file),
    "stale master",
  );
  check(
    hash(read(folder + "/" + job.revision.slice(0, 16) + "/direction.json")) ===
      hash(plan) && job.sourceAudio === plan.audioSha256,
    "new direction or voice",
  );
  check(
    job.offerRevision === (take.offer ? hash(take.offer) : null),
    "offer changed",
  );
  const video = verify(file, plan.frames, plan.fps, true);
  await verifyPlatformVideo(file, plan.frames);
  const mix = checkMix(
    file,
    read("content/visual-system.json").proMotion.sound.maxTruePeakDbtp,
  );
  check(mix.ok, "peak");
  const decoded = await exactTechnicalReview(
    dir,
    { revision: job.revision },
    { video: { path: "video.mp4", sha256: job.sha256, bytes: video.bytes } },
  );
  const voice = publicFile(take.audioSrc),
    reference = pcm(voice);
  let output = pcm(file),
    foley = null;
  if (plan.sound) {
    // Take the known effects out again, so the voice meets the same limit.
    const effects = path.join(dir, "effects.wav");
    execFileSync("ffmpeg", [
      ...["-v", "error", "-y"],
      ...soundArgs(voice, plan.sound, plan.frames, plan.fps, { voice: false }),
      effects,
    ]);
    const added = pcm(effects),
      gain = 10 ** (job.mix.gainDb / 20);
    const level = (x) =>
      10 * Math.log10(x.reduce((n, v) => n + v * v, 0) / x.length + 1e-9);
    foley = { belowVoiceDb: level(reference) - level(added) };
    check(foley.belowVoiceDb >= 12, "effects compete with the narration");
    output = Float64Array.from(output, (v, i) => v / gain - (added[i] ?? 0));
  }
  const similarity = correlation(reference, output);
  check(similarity > 0.99, "narration mismatch at zero lag");
  const captions = verifySrt(
    fs.readFileSync(dir + "/captions.srt", "utf8"),
    take.narration,
    video.videoSeconds * 1000,
  );
  const shots = plan.track.map((s) => {
    const receipt = job.shots.find((r) => r.id === s.id);
    check(
      receipt &&
        intact(
          path.join(root, folder, "clips", receipt.key + ".mp4"),
          receipt.key,
        ),
      "lost clip " + s.id,
    );
    const choices = s.choices.map((angle) =>
      fileHash(path.join(dir, s.id + "-" + angle + ".jpg")),
    );
    checkChoices(choices, s.id);
    return {
      id: s.id,
      action: s.action,
      frames: s.to - s.from,
      angle: s.angle,
      choices,
      review: s.review,
    };
  });
  const files = Object.fromEntries(
    [
      "video.mp4",
      "cover.jpg",
      "story.jpg",
      "contact.jpg",
      "captions.srt",
      "direction.json",
      "inputs.json",
    ].map((f) => [f, fileHash(path.join(dir, f))]),
  );
  const receipt = {
    name,
    direction: plan.direction,
    language: plan.language,
    revision: job.revision,
    scriptHash: plan.scriptHash,
    sourceAudio: plan.audioSha256,
    source: plan.canonicalSource,
    files,
    video,
    mix: job.mix,
    captions,
    similarity,
    foley,
    shots,
    decoded,
    elapsedMs: job.elapsedMs,
    outsideDurationTarget: job.outsideDurationTarget,
    approval: null,
    dispatchAuthorized: false,
  };
  atomicJson(path.join(dir, "verification.json"), receipt);
  return {
    name,
    verified: decoded.technicalVerdict,
    shots: shots.length,
    keys: shots.reduce((n, s) => n + s.choices.length, 0),
    similarity,
    captions,
    dispatchAuthorized: false,
  };
}
