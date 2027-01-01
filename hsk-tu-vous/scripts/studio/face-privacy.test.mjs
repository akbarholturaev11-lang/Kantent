import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { sha, read } from "./base.mjs";
import {
  faceReviewKey,
  privacyFilter,
  privateStill,
  videoFaceTrackKey,
  validateVideoFaceTrack,
  videoPrivacyFilter,
  probeVideoMeta,
  privateMovingVideo,
  resolveFacePrivacyRuntime,
  isAutoFacePrivacyAvailable,
  autoFacelessStill,
  autoFacelessVideo,
  verifyFinalMediaFaceReview,
} from "./face-privacy.mjs";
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
  const { rule, visualTreatment, maskShape, blurGrid, blurSigma } = read(
    "content/visual-system.json",
  ).humanFacePrivacy;
  assert.ok(HUMAN_FACE_RULE.includes(rule));
  const native=read("content/visual-system.json").humanFacePrivacy;
  assert.equal(native.generationMode,"native-faceless");
  assert.ok(HUMAN_FACE_RULE.includes(native.generationInstruction));
  assert.ok(VISUAL_CHECKS.some((c) => c.includes(rule)));
  assert.equal(visualTreatment, "seamless-faceless-skin");
  assert.equal(maskShape, "ellipse");
  assert.deepEqual(blurGrid, [5, 9]);
  assert.ok(blurSigma >= 32);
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
  assert.ok(contrast(100, 240) < 10);
  assert.ok(contrast(330, 670) < 10);
  // Bounding-box corner outside the ellipse stays sharp (proves elliptical mask, not boxy rectangle)
  assert.ok(contrast(54, 98) > 150);
  assert.ok(contrast(200, 900) > 180);
});

test("Task 3.14: moving external video tracks and blurs moving faces across every frame, preserves unrelated props, and rejects uncovered gaps or stale hashes", (t) => {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "kantent-moving-face-")),
  );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const srcPath = path.join(dir, "moving-source.mp4");
  const outPath = path.join(dir, "moving-blurred.mp4");
  // 12-frame 270x480 high-contrast vertical stripe test source so any unblurred
  // region retains high horizontal contrast (>160) while tracked blur drops it (<15).
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "nullsrc=size=270x480:rate=30,geq=lum='if(mod(floor(X/5),2),235,16)':cb=128:cr=128",
      "-frames:v",
      "12",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "0",
      "-pix_fmt",
      "yuv420p",
      srcPath,
    ],
    { maxBuffer: 4 * 1024 ** 2 },
  );
  const meta = probeVideoMeta(srcPath);
  assert.equal(meta.frameCount, 12);
  assert.equal(meta.width, 270);
  assert.equal(meta.height, 480);

  const makeTrack = (frameTracks, extra = {}) => {
    const base = {
      ...meta,
      crop: [0, 0, 270, 480],
      frameTracks,
      ...extra,
    };
    return { ...base, reviewHash: videoFaceTrackKey(base) };
  };

  // Uncovered single-frame gap (missing frame 5) fails closed.
  assert.throws(
    () =>
      validateVideoFaceTrack(
        meta,
        makeTrack([
          { startFrame: 0, endFrame: 4, faces: [[0.1, 0.1, 0.4, 0.4]] },
          { startFrame: 6, endFrame: 11, faces: [[0.1, 0.1, 0.4, 0.4]] },
        ]),
      ),
    /uncovered frame in moving video at frame 5/,
  );

  // Unreviewed none-visible or stale hash fails closed.
  assert.throws(
    () => validateVideoFaceTrack(meta, makeTrack("none-visible")),
    /moving video requires full frame-by-frame face tracks/,
  );
  const validNoFace = makeTrack("none-visible", { reviewedNoFace: true });
  assert.doesNotMatch(videoPrivacyFilter(meta, validNoFace), /blend/);
  assert.throws(
    () =>
      validateVideoFaceTrack(meta, {
        ...validNoFace,
        crop: [2, 0, 268, 480],
      }),
    /stale video face crop or tracks/,
  );

  // Linearly moving face mask across frames 0..11: moves from top-left to mid-right.
  const movingTrack = makeTrack([
    {
      startFrame: 0,
      endFrame: 11,
      faces: [
        {
          start: [0.05, 0.05, 0.40, 0.35],
          end: [0.55, 0.45, 0.90, 0.75],
        },
      ],
    },
  ]);
  const rendered = privateMovingVideo(srcPath, outPath, movingTrack);
  assert.equal(rendered.frameCount, 12);
  assert.equal(rendered.coveredFrames, 12);
  assert.equal(rendered.trackReviewHash, movingTrack.reviewHash);

  // Decode every frame to raw grayscale (540x960 per frame) and verify tracking.
  const raw = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      outPath,
      "-pix_fmt",
      "gray",
      "-f",
      "rawvideo",
      "-",
    ],
    { maxBuffer: 16 * 1024 ** 2 },
  );
  const frameBytes = 540 * 960;
  assert.equal(raw.length, frameBytes * 12);
  const contrastAt = (frameIdx, x, y) => {
    const start = frameIdx * frameBytes + y * 540 + x;
    const row = raw.subarray(start, start + 80);
    return Math.max(
      ...Array.from(row.subarray(10), (v, i) => Math.abs(v - row[i])),
    );
  };
  // Frame 0: top-left box blurred (<15), bottom prop stays sharp (>150).
  assert.ok(contrastAt(0, 70, 180) < 15);
  assert.ok(contrastAt(0, 150, 880) > 150);
  // Frame 5: mid-frame interpolated position blurred (<15), corners sharp (>150).
  assert.ok(contrastAt(5, 210, 370) < 15);
  assert.ok(contrastAt(5, 70, 180) > 150);
  assert.ok(contrastAt(5, 350, 560) > 150);
  // Frame 11: mask has moved to mid-right ([297..486, 432..720]); mid-right blurred (<15),
  // top-left is now sharp (>150), bottom prop stays sharp (>150).
  assert.ok(contrastAt(11, 350, 560) < 15);
  assert.ok(contrastAt(11, 70, 180) > 150);
  assert.ok(contrastAt(11, 150, 880) > 150);

  // Final media verifier checks exact output hash, cover hash, and full moving track coverage.
  const coverSha = "c".repeat(64);
  const goodReview = {
    version: rendered.policyVersion,
    result: "faceless-skin-verified",
    sourceType: "external-moving-video",
    videoSha256: rendered.outputSha256,
    coverSha256: coverSha,
    frameCount: rendered.frameCount,
    coveredFrames: rendered.coveredFrames,
    trackReviewHash: rendered.trackReviewHash,
  };
  assert.equal(
    verifyFinalMediaFaceReview({
      videoSha256: rendered.outputSha256,
      coverSha256: coverSha,
      faceReview: goodReview,
      requireMovingTrack: true,
    }).ok,
    true,
  );
  assert.equal(
    verifyFinalMediaFaceReview({
      videoSha256: rendered.outputSha256,
      coverSha256: coverSha,
      faceReview: { ...goodReview, coveredFrames: 11 },
      requireMovingTrack: true,
    }).ok,
    false,
  );
});

test("Task 3.14: automatic faceless-skin runtime resolution fails closed when missing and validates empty-face video when installed", (t) => {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "kantent-auto-face-")),
  );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const missingEnv = {
    ...process.env,
    KANTENT_FACE_PRIVACY_CACHE: path.join(dir, "missing-cache"),
    KANTENT_FACE_PRIVACY_PYTHON: "",
    KANTENT_FACE_LANDMARKER_MODEL: "",
    KANTENT_YUNET_MODEL: "",
  };
  assert.equal(isAutoFacePrivacyAvailable(missingEnv), false);
  const rt = resolveFacePrivacyRuntime(missingEnv);
  assert.equal(rt.available, false);
  assert.throws(
    () =>
      autoFacelessStill(
        path.join(dir, "in.png"),
        path.join(dir, "out.png"),
        { env: missingEnv },
      ),
    /Automatic faceless-skin runtime missing/,
  );

  // When the MediaPipe + YuNet runtime is installed, verify end-to-end autoFacelessStill & autoFacelessVideo
  if (isAutoFacePrivacyAvailable()) {
    const imgIn = path.join(dir, "blank.png");
    const imgOut = path.join(dir, "blank-out.png");
    fs.writeFileSync(imgIn, source);
    const imgRes = autoFacelessStill(imgIn, imgOut);
    assert.equal(imgRes.ok, true);
    assert.equal(imgRes.facesDetected, 0);
    assert.equal(imgRes.postCheckResidualFaces, 0);
    assert.equal(imgRes.result, "no-visible-human-faces");
    assert.equal(imgRes.policyVersion, read("content/visual-system.json").humanFacePrivacy.version);

    const vidIn = path.join(dir, "blank.mp4");
    const vidOut = path.join(dir, "blank-out.mp4");
    execFileSync(
      "ffmpeg",
      [
        "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=#e8c5a0:s=270x480:r=15",
        "-frames:v", "6", "-c:v", "libx264", "-pix_fmt", "yuv420p", vidIn,
      ],
      { maxBuffer: 4 * 1024 ** 2 },
    );
    const vidRes = autoFacelessVideo(vidIn, vidOut);
    assert.equal(vidRes.ok, true);
    assert.equal(vidRes.frameCount, 6);
    assert.equal(vidRes.coveredFrames, 6);
    assert.equal(vidRes.postCheckResidualFaces, 0);
    assert.equal(
      verifyFinalMediaFaceReview({
        videoSha256: vidRes.outputSha256,
        faceReview: vidRes.faceReview,
        requireMovingTrack: true,
      }).ok,
      true,
    );
  }
});
