import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { sha, read } from "./base.mjs";
import { faceReviewKey, privacyFilter, privateStill } from "./face-privacy.mjs";
import { HUMAN_FACE_RULE } from "../generate-lesson-art.mjs";
import { VISUAL_CHECKS } from "../review-lesson-art.mjs";

const ff = (args, input) =>
  execFileSync("ffmpeg", ["-v", "error", "-nostdin", ...args, "-"], {
    input,
    maxBuffer: 4 * 1024 ** 2,
  });
const source = ff([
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
]);
function reviewed(faces, changes = {}) {
  const shot = {
    sourceSha256: sha(source),
    crop: [0, 0, 270, 480],
    faces,
    ...changes,
  };
  return { ...shot, reviewHash: faceReviewKey(shot) };
}
test("every visible human face is subject to one visual policy in art generation and QA", () => {
  const { rule, blurGrid, blurSigma } = read(
    "content/visual-system.json",
  ).humanFacePrivacy;
  assert.ok(HUMAN_FACE_RULE.includes(rule));
  assert.ok(VISUAL_CHECKS.some((c) => c.includes(rule)));
  assert.deepEqual(blurGrid, [5, 9]);
  assert.ok(blurSigma >= 24);
});
test("missing, ambiguous, out-of-range or stale face declarations hold the shot", () => {
  const approved = reviewed("none-visible", { reviewedNoFace: true });
  assert.doesNotMatch(privacyFilter(source, approved), /blend/);
  for (const masks of [
    null,
    [],
    undefined,
    "none-visible",
    [[0, 0, 2, 1]],
    [[0, 0.2, 1, 0.2]],
  ])
    assert.throws(() => privacyFilter(source, reviewed(masks)), /face/);
  assert.throws(
    () => privacyFilter(source, { ...approved, crop: [2, 0, 268, 480] }),
    /stale/,
  );
  assert.throws(
    () =>
      privacyFilter(
        source,
        reviewed([[0, 0, 1, 1]], { crop: [2, 0, 270, 480] }),
      ),
    /outside PNG/,
  );
  assert.throws(
    () => privacyFilter(source, { ...approved, reviewHash: null }),
    /stale/,
  );
  assert.throws(
    () => privacyFilter(Buffer.concat([source, Buffer.alloc(1)]), approved),
    /stale/,
  );
  const shot = reviewed([[0.1, 0.1, 0.4, 0.4]]);
  shot.faces[0][0] = 0.15;
  assert.throws(() => privacyFilter(source, shot), /stale/);
});
test("two masks remove high frequency detail from pixels before camera moves and preserve the prop", () => {
  const png = privateStill(
    source,
    reviewed([
      [0.1, 0.1, 0.4, 0.4],
      [0.5, 0.55, 0.9, 0.85],
    ]),
  );
  const pixels = ff(
    ["-i", "pipe:0", "-pix_fmt", "gray", "-f", "rawvideo"],
    png,
  );
  assert.equal(pixels.length, 540 * 960);
  function contrast(x, y) {
    const start = y * 540 + x;
    const p = pixels.subarray(start, start + 100);
    // Compare black and white bars one stripe apart. Broad lighting gradients are expected.
    return Math.max(
      ...Array.from(p.subarray(10), (v, i) => Math.abs(v - p[i])),
    );
  }
  assert.ok(contrast(70, 150) < 10);
  assert.ok(contrast(300, 650) < 10);
  assert.ok(contrast(200, 900) > 180);
});
