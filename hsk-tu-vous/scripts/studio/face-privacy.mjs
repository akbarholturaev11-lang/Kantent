// Privacy is baked into a private *copy* before layout, cuts, thumbnails or
// zooms. Never put the source sheet in the browser's static directory.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { check, sha, hash, read } from "./base.mjs";
const STUDIO_DIR = path.dirname(fileURLToPath(import.meta.url));
const AUTO_FACE_PRIVACY_SCRIPT = path.join(STUDIO_DIR, "auto-face-privacy.py");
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

function ellipseAlphaExpr([l, t, r, b]) {
  // Seamless elliptical face-contour mask: full smooth skin-plane blend inside
  // the inner 88% oval with tight feather so hair, beard, ears and background stay crisp.
  const cx = (l + r) / 2;
  const cy = (t + b) / 2;
  const rx = Math.max(0.005, (r - l) / 2);
  const ry = Math.max(0.005, (b - t) / 2);
  const dist = `hypot((X-${cx}*W)/(${rx}*W),(Y-${cy}*H)/(${ry}*H))`;
  return `clip(1-(${dist}-0.88)/0.22,0,1)`;
}

function movingEllipseAlphaExpr(box, startFrame, endFrame) {
  // FFmpeg vf_blend exposes 1-based N (1..frameCount); convert to 0-based frame index (N-1).
  if (Array.isArray(box)) {
    const expr = ellipseAlphaExpr(assertBox(box));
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
  const cx = lerp((s[0] + s[2]) / 2, (e[0] + e[2]) / 2);
  const cy = lerp((s[1] + s[3]) / 2, (e[1] + e[3]) / 2);
  const rx = lerp(Math.max(0.005, (s[2] - s[0]) / 2), Math.max(0.005, (e[2] - e[0]) / 2));
  const ry = lerp(Math.max(0.005, (s[3] - s[1]) / 2), Math.max(0.005, (e[3] - e[1]) / 2));
  const dist = `hypot((X-${cx}*W)/(${rx}*W),(Y-${cy}*H)/(${ry}*H))`;
  return `if(between(N-1,${startFrame},${endFrame}),clip(1-(${dist}-0.88)/0.22,0,1),0)`;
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
  const masks = faces.map((box) => ellipseAlphaExpr(assertBox(box)));
  const alpha = masks.reduce((a, b) => "max(" + a + "," + b + ")");
  return (
    base +
    ",split[original][smooth];[smooth]gblur=sigma=" +
    policy.blurSigma +
    ":steps=3[skin];[original][skin]blend=all_expr='A+(B-A)*min(1," +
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
      expressions.push(movingEllipseAlphaExpr(box, span.startFrame, span.endFrame));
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
    ",split[original][smooth];[smooth]gblur=sigma=" +
    policy.blurSigma +
    ":steps=3[skin];[original][skin]blend=all_expr='A+(B-A)*min(1," +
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

export function resolveFacePrivacyRuntime(env = process.env) {
  const cacheRoot =
    env.KANTENT_FACE_PRIVACY_CACHE?.trim() ||
    path.join(env.HOME || os.homedir(), ".cache", "kantent-face-privacy");
  const pythonBin =
    env.KANTENT_FACE_PRIVACY_PYTHON?.trim() ||
    path.join(cacheRoot, "venv", "bin", "python");
  const modelDir = path.join(cacheRoot, "models");
  const landmarkerModel =
    env.KANTENT_FACE_LANDMARKER_MODEL?.trim() ||
    path.join(modelDir, "face_landmarker.task");
  const yunetModel =
    env.KANTENT_YUNET_MODEL?.trim() ||
    path.join(modelDir, "face_detection_yunet_2023mar.onnx");
  const existsFile = (p) => {
    try {
      return fs.statSync(p).isFile();
    } catch {
      return false;
    }
  };
  const available =
    existsFile(AUTO_FACE_PRIVACY_SCRIPT) &&
    existsFile(pythonBin) &&
    existsFile(landmarkerModel) &&
    existsFile(yunetModel);
  return {
    available,
    cacheRoot,
    pythonBin,
    modelDir,
    landmarkerModel,
    yunetModel,
    scriptPath: AUTO_FACE_PRIVACY_SCRIPT,
  };
}

export function isAutoFacePrivacyAvailable(env = process.env) {
  return resolveFacePrivacyRuntime(env).available;
}

function runAutoFacePrivacy({
  mode,
  sourcePath,
  outputPath,
  reportPath = null,
  maxFaces = 12,
  strictVerify = true,
  env = process.env,
}) {
  const rt = resolveFacePrivacyRuntime(env);
  check(
    rt.available,
    "Automatic faceless-skin runtime missing; run bash scripts/studio/install-face-privacy-runtime.sh",
  );
  const args = [
    rt.scriptPath,
    "--mode",
    mode,
    "--input",
    path.resolve(sourcePath),
    "--output",
    path.resolve(outputPath),
    "--model-dir",
    rt.modelDir,
    "--max-faces",
    String(maxFaces),
    ...(reportPath ? ["--report", path.resolve(reportPath)] : []),
    ...(strictVerify ? [] : ["--no-strict-verify"]),
  ];
  const raw = execFileSync(rt.pythonBin, args, {
    encoding: "utf8",
    env: {
      ...env,
      KANTENT_FACE_LANDMARKER_MODEL: rt.landmarkerModel,
      KANTENT_YUNET_MODEL: rt.yunetModel,
    },
    maxBuffer: 16 * 1024 ** 2,
  });
  const lines = raw.trim().split("\n").filter(Boolean);
  const parsed = JSON.parse(lines.at(-1));
  check(
    parsed.policyVersion === policy.version,
    "auto face privacy policy version mismatch",
  );
  check(
    parsed.ok === true && parsed.postCheckResidualFaces === 0,
    "auto face privacy post-check found residual faces: manual review required",
  );
  return parsed;
}

/**
 * Automatically detects every visible human face (frontal, 3/4, profile, multi-person)
 * in an external image and replaces facial features with a seamless 3D-lit faceless skin
 * plane while preserving crisp hair, ears, and beard. Zero manual coordinates required.
 */
export function autoFacelessStill(sourcePath, outputPath, opts = {}) {
  const report = runAutoFacePrivacy({
    mode: "image",
    sourcePath,
    outputPath,
    ...opts,
  });
  return {
    ...report,
    faceReview: {
      version: policy.version,
      result: report.result,
      sourceType: "external-image",
      coverSha256: report.outputSha256,
      trackReviewHash: report.trackReviewHash,
    },
  };
}

/**
 * Automatically detects, temporally tracks, and converts every human face across every frame
 * of an external moving video into a seamless 3D-lit faceless skin plane, preserves original
 * audio, and self-verifies 0 residual face detections before returning a valid faceReview receipt.
 */
export function autoFacelessVideo(sourcePath, outputPath, opts = {}) {
  const report = runAutoFacePrivacy({
    mode: "video",
    sourcePath,
    outputPath,
    ...opts,
  });
  check(
    report.coveredFrames === report.frameCount && report.frameCount > 0,
    "auto faceless video incomplete frame coverage",
  );
  return {
    ...report,
    faceReview: {
      version: policy.version,
      result: report.result,
      sourceType: "external-moving-video",
      videoSha256: report.outputSha256,
      frameCount: report.frameCount,
      coveredFrames: report.coveredFrames,
      trackReviewHash: report.trackReviewHash,
    },
  };
}
