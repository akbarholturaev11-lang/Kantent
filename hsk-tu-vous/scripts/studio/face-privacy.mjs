// Privacy is baked into a private *copy* before layout, cuts, thumbnails or
// zooms. Never put the source sheet in the browser's static directory.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { check, sha, hash, read } from "./base.mjs";
export {
  HUMAN_FACE_POLICY,
  verifyFinalMediaFaceReview,
  assertFinalMediaFaceReview,
} from "./face-review-policy.mjs";
const policy = read("content/visual-system.json").humanFacePrivacy;

// A change to framing also moves the mask. Review them as one unit.
export function faceReviewKey({ sourceSha256, crop, faces, reviewedNoFace }) {
  return hash([policy, sourceSha256, crop, faces, reviewedNoFace === true]);
}

function assertBox(box) {
  check(
    Array.isArray(box) &&
      box.length === 4 &&
      box.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) &&
      box[2] > box[0] &&
      box[3] > box[1],
    "invalid face mask",
  );
  return box;
}

function boxAlphaExpr([l, t, r, b]) {
  // Full removal of fine detail in the box, feather only OUTSIDE it.
  return (
    "max(0,1-max(max(" +
    l +
    "*W-X,X-" +
    r +
    "*W),max(" +
    t +
    "*H-Y,Y-" +
    b +
    "*H))/38)"
  );
}

function movingBoxAlphaExpr(box, startFrame, endFrame) {
  // FFmpeg vf_blend exposes 1-based N (1..frameCount); convert to 0-based frame index (N-1).
  if (Array.isArray(box)) {
    const expr = boxAlphaExpr(assertBox(box));
    return `if(between(N-1,${startFrame},${endFrame}),${expr},0)`;
  }
  check(
    box && typeof box === "object" && !Array.isArray(box),
    "invalid moving face track box",
  );
  const s = assertBox(box.start);
  const e = assertBox(box.end);
  const span = Math.max(1, endFrame - startFrame);
  const lerp = (a, b) =>
    a === b
      ? String(a)
      : `(${a}+(${b - a})*(((N-1)-${startFrame})/${span}))`;
  const l = lerp(s[0], e[0]);
  const t = lerp(s[1], e[1]);
  const r = lerp(s[2], e[2]);
  const b = lerp(s[3], e[3]);
  return (
    `if(between(N-1,${startFrame},${endFrame}),` +
    `max(0,1-max(max(${l}*W-X,X-${r}*W),max(${t}*H-Y,Y-${b}*H))/38),0)`
  );
}

export function privacyFilter(source, shot) {
  check(shot?.sourceSha256 === sha(source), "face review missing or stale");
  const { crop, faces } = shot;
  check(
    Array.isArray(crop) &&
      crop.length === 4 &&
      crop.every((x) => Number.isInteger(x) && x >= 0) &&
      crop[2] > 0 &&
      crop[3] > 0,
    "invalid crop",
  );
  const [x, y, w, h] = crop;
  check(
    source.length >= 24 &&
      source.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
      x + w <= source.readUInt32BE(16) &&
      y + h <= source.readUInt32BE(20),
    "crop outside PNG",
  );
  check(shot.reviewHash === faceReviewKey(shot), "stale face crop or masks");
  const base =
    "format=gbrp,crop=" +
    [w, h, x, y].join(":") +
    ",scale=540:960:flags=lanczos";
  // 'clear' requires a human check for hidden/cropped faces including
  // background people. No missing field or empty mask defaults to clear.
  if (faces === "none-visible" && shot.reviewedNoFace === true) return base;
  check(
    !shot.reviewedNoFace && Array.isArray(faces) && faces.length > 0,
    "human faces require masks",
  );
  const masks = faces.map((box) => {
    check(
      Array.isArray(box) &&
        box.length === 4 &&
        box.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) &&
        box[2] > box[0] &&
        box[3] > box[1],
      "invalid face mask",
    );
    const [l, t, r, b] = box;
    // Full removal of fine detail in the box, feather only OUTSIDE it.
    return (
      "max(0,1-max(max(" +
      l +
      "*W-X,X-" +
      r +
      "*W),max(" +
      t +
      "*H-Y,Y-" +
      b +
      "*H))/38)"
    );
  });
  const alpha = masks.reduce((a, b) => "max(" + a + "," + b + ")");
  return (
    base +
    ",split[original][low];[low]scale=" +
    policy.blurGrid.join(":") +
    ":flags=area,scale=540:960:flags=bicubic,gblur=sigma=" +
    policy.blurSigma +
    "[blur];[original][blur]blend=all_expr='A+(B-A)*min(1," +
    alpha +
    ")'"
  );
}

export function privateStill(source, shot) {
  const filter = privacyFilter(source, shot);
  return execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-xerror",
      "-noautorotate",
      "-i",
      "pipe:0",
      "-filter_complex",
      filter,
      "-frames:v",
      "1",
      "-c:v",
      "png",
      "-f",
      "image2pipe",
      "-",
    ],
    { input: source, maxBuffer: 8 * 1024 ** 2 },
  );
}

// Moving external footage: every frame [0..frameCount-1] must be covered by
// either tracked face boxes or an explicit human-reviewed face-free span.
export function videoFaceTrackKey({
  sourceSha256,
  frameCount,
  width,
  height,
  crop,
  frameTracks,
  reviewedNoFace,
}) {
  return hash([
    policy,
    "moving-video-v1",
    sourceSha256,
    frameCount,
    width,
    height,
    crop,
    frameTracks,
    reviewedNoFace === true,
  ]);
}

export function validateVideoFaceTrack(meta, track) {
  check(
    meta &&
      typeof meta.sourceSha256 === "string" &&
      /^[a-f0-9]{64}$/.test(meta.sourceSha256) &&
      Number.isInteger(meta.frameCount) &&
      meta.frameCount > 0 &&
      Number.isInteger(meta.width) &&
      meta.width > 0 &&
      Number.isInteger(meta.height) &&
      meta.height > 0,
    "invalid source video metadata",
  );
  check(
    track?.sourceSha256 === meta.sourceSha256 &&
      track?.frameCount === meta.frameCount &&
      track?.width === meta.width &&
      track?.height === meta.height,
    "video face track missing or stale",
  );
  const { crop, frameTracks } = track;
  check(
    Array.isArray(crop) &&
      crop.length === 4 &&
      crop.every((x) => Number.isInteger(x) && x >= 0) &&
      crop[2] > 0 &&
      crop[3] > 0 &&
      crop[0] + crop[2] <= meta.width &&
      crop[1] + crop[3] <= meta.height,
    "crop outside source video",
  );
  check(
    track.reviewHash === videoFaceTrackKey(track),
    "stale video face crop or tracks",
  );
  if (frameTracks === "none-visible" && track.reviewedNoFace === true) {
    return { mode: "none-visible", coveredFrames: meta.frameCount, expressions: [] };
  }
  check(
    !track.reviewedNoFace &&
      Array.isArray(frameTracks) &&
      frameTracks.length > 0,
    "moving video requires full frame-by-frame face tracks",
  );
  const covered = new Uint8Array(meta.frameCount);
  const expressions = [];
  for (const span of frameTracks) {
    check(
      span &&
        typeof span === "object" &&
        Number.isInteger(span.startFrame) &&
        Number.isInteger(span.endFrame) &&
        span.startFrame >= 0 &&
        span.endFrame >= span.startFrame &&
        span.endFrame < meta.frameCount,
      "invalid frame track span",
    );
    if (span.faces === "none-visible" && span.reviewedNoFace === true) {
      for (let f = span.startFrame; f <= span.endFrame; f++) covered[f] = 1;
      continue;
    }
    check(
      !span.reviewedNoFace &&
        Array.isArray(span.faces) &&
        span.faces.length > 0,
      "human faces require tracked masks on every appearance",
    );
    for (const box of span.faces) {
      expressions.push(movingBoxAlphaExpr(box, span.startFrame, span.endFrame));
    }
    for (let f = span.startFrame; f <= span.endFrame; f++) covered[f] = 1;
  }
  for (let f = 0; f < meta.frameCount; f++) {
    check(covered[f] === 1, "uncovered frame in moving video at frame " + f);
  }
  return { mode: "blur-verified", coveredFrames: meta.frameCount, expressions };
}

export function videoPrivacyFilter(meta, track) {
  const checked = validateVideoFaceTrack(meta, track);
  const [x, y, w, h] = track.crop;
  const base =
    "format=gbrp,crop=" +
    [w, h, x, y].join(":") +
    ",scale=540:960:flags=lanczos";
  if (checked.expressions.length === 0) return base + ",format=yuv420p";
  const alpha = checked.expressions.reduce((a, b) => "max(" + a + "," + b + ")");
  return (
    base +
    ",split[original][low];[low]scale=" +
    policy.blurGrid.join(":") +
    ":flags=area,scale=540:960:flags=bicubic,gblur=sigma=" +
    policy.blurSigma +
    "[blur];[original][blur]blend=all_expr='A+(B-A)*min(1," +
    alpha +
    ")',format=yuv420p"
  );
}

export function probeVideoMeta(videoPath) {
  const raw = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-count_frames",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height,nb_read_frames",
      "-of",
      "json",
      videoPath,
    ],
    { encoding: "utf8", maxBuffer: 2 * 1024 ** 2 },
  );
  const parsed = JSON.parse(raw);
  const stream = parsed?.streams?.[0];
  check(stream, "missing video stream");
  const frameCount = Number(stream.nb_read_frames);
  const width = Number(stream.width);
  const height = Number(stream.height);
  const bytes = fs.readFileSync(videoPath);
  return {
    sourceSha256: sha(bytes),
    frameCount,
    width,
    height,
  };
}

export function privateMovingVideo(sourcePath, outputPath, track) {
  const meta = probeVideoMeta(sourcePath);
  const filter = videoPrivacyFilter(meta, track);
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-v",
      "error",
      "-xerror",
      "-noautorotate",
      "-i",
      sourcePath,
      "-filter_complex",
      filter,
      "-map",
      "0:a?",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-c:a",
      "copy",
      outputPath,
    ],
    { maxBuffer: 8 * 1024 ** 2 },
  );
  const outMeta = probeVideoMeta(outputPath);
  check(
    outMeta.frameCount === meta.frameCount,
    "blurred video frame count mismatch",
  );
  return {
    sourceSha256: meta.sourceSha256,
    outputSha256: outMeta.sourceSha256,
    frameCount: meta.frameCount,
    coveredFrames: meta.frameCount,
    trackReviewHash: track.reviewHash,
    policyVersion: policy.version,
  };
}
