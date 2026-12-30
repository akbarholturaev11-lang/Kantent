// End-to-end CI with synthetic bars. No manuscript, provider or remote storage.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { root, sha } from "./base.mjs";
import { faceReviewKey } from "./face-privacy.mjs";

const ff = (...args) =>
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", ...args, "-"]);
fs.mkdirSync(path.join(root, "review"), { recursive: true });
const dir = fs.mkdtempSync(path.join(root, "review/serial-ci-"));
const file = (name) => path.join(dir, name);
try {
  const source = ff(
    "-f",
    "lavfi",
    "-i",
    "nullsrc=size=270x480,geq=lum='if(mod(floor(X/5),2),235,16)':cb=128:cr=128",
    "-frames:v",
    "1",
    "-c:v",
    "png",
    "-f",
    "image2pipe",
  );
  fs.writeFileSync(file("bars.png"), source);
  const pcm = ff(
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=500:sample_rate=48000:duration=1",
    "-f",
    "s16le",
  );
  fs.writeFileSync(file("mix.pcm"), pcm);
  const bars = {
    file: "bars.png",
    sourceSha256: sha(source),
    crop: [0, 0, 270, 480],
    faces: [[0.25, 0.35, 0.75, 0.65]],
  };
  const edit = {
    publication: false,
    direction: "professional",
    fps: 30,
    frames: 30,
    audio: sha(pcm),
    assets: { bars: { ...bars, reviewHash: faceReviewKey(bars) } },
    shots: [
      { id: "opening", startFrame: 0, asset: "bars" },
      { id: "detail", startFrame: 15, asset: "bars" },
    ],
    captions: [{ from: 0, to: 30, text: "Sinov" }],
  };
  fs.writeFileSync(file("edit.json"), JSON.stringify(edit));
  execFileSync(
    process.execPath,
    ["scripts/studio/professional-serial.mjs", dir],
    { cwd: root, stdio: "inherit" },
  );
  const receipt = JSON.parse(fs.readFileSync(file("receipt.json")));
  assert.equal(receipt.composition, "StoryReview");
  assert.equal(receipt.direction, "professional");
  assert.equal(receipt.publication, false);
  assert.equal(receipt.frames, 30);
  function checkFrame(input, t) {
    // Horizontal strip in the middle, clear on the left and masked centrally.
    const line = ff(
      "-ss",
      String(t),
      "-i",
      file(input),
      "-vf",
      "crop=1080:2:0:960,format=gray",
      "-frames:v",
      "1",
      "-f",
      "rawvideo",
    );
    assert.equal(line.length, 2160);
    function range(x) {
      const pixels = line.subarray(x, x + 120);
      return Math.max(...pixels) - Math.min(...pixels);
    }
    assert.ok(range(45) > 120);
    assert.ok(range(470) < 15);
  }
  for (const [name, key] of [
    ["professional.mp4", "master"],
    ["cover.png", "cover"],
  ])
    assert.equal(sha(fs.readFileSync(file(name))), receipt[key]);
  checkFrame("cover.png", 0);
  for (const t of [0, 0.46, 0.5, 0.95]) checkFrame("professional.mp4", t);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
