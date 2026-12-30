// Privacy is baked into a private *copy* before layout, cuts, thumbnails or
// zooms. Never put the source sheet in the browser's static directory.
import { execFileSync } from "node:child_process";
import { check, sha, hash, read } from "./base.mjs";
const policy = read("content/visual-system.json").humanFacePrivacy;

// A change to framing also moves the mask. Review them as one unit.
export function faceReviewKey({ sourceSha256, crop, faces, reviewedNoFace }) {
  return hash([policy, sourceSha256, crop, faces, reviewedNoFace === true]);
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
