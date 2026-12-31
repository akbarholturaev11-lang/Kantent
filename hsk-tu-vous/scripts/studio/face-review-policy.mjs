// Pure, zero-I/O canonical final-media face-privacy verifier shared by Studio
// prepublish simulation and live Zernio / Codex publication paths (Task 3.14).
import visualSystem from "../../content/visual-system.json" with { type: "json" };

const SHA_RE = /^[a-f0-9]{64}$/;
export const HUMAN_FACE_POLICY = visualSystem.humanFacePrivacy;

/**
 * Verifies that a separately checked final video (and cover, when present)
 * carries a valid human-face privacy review bound to the exact output hashes.
 * For external moving videos, requires full frame-by-frame track coverage.
 */
export function verifyFinalMediaFaceReview({
  videoSha256,
  coverSha256 = undefined,
  faceReview,
  requireMovingTrack = false,
} = {}) {
  const errors = [];
  if (!SHA_RE.test(videoSha256 ?? "")) {
    errors.push("missing-verified-video-sha256");
  }
  if (
    !faceReview ||
    typeof faceReview !== "object" ||
    Array.isArray(faceReview)
  ) {
    errors.push("missing-face-review");
    return { ok: false, errors };
  }
  if (faceReview.version !== HUMAN_FACE_POLICY.version) {
    errors.push("stale-face-privacy-policy-version");
  }
  if (
    !["no-visible-human-faces", "faceless-skin-verified", "blur-verified"].includes(
      faceReview.result,
    )
  ) {
    errors.push("invalid-face-review-result");
  }
  if (faceReview.videoSha256 !== videoSha256) {
    errors.push("face-review-video-hash-mismatch");
  }
  const coverRequired =
    coverSha256 !== undefined || faceReview.coverSha256 !== undefined;
  if (coverRequired) {
    if (
      !SHA_RE.test(coverSha256 ?? "") ||
      faceReview.coverSha256 !== coverSha256
    ) {
      errors.push("face-review-cover-hash-mismatch");
    }
  }
  const movingRequired =
    requireMovingTrack === true ||
    faceReview.sourceType === "external-moving-video";
  if (movingRequired) {
    if (
      !Number.isInteger(faceReview.frameCount) ||
      faceReview.frameCount < 1 ||
      !Number.isInteger(faceReview.coveredFrames) ||
      faceReview.coveredFrames !== faceReview.frameCount
    ) {
      errors.push("incomplete-moving-video-frame-coverage");
    }
    if (!SHA_RE.test(faceReview.trackReviewHash ?? "")) {
      errors.push("missing-moving-video-track-review-hash");
    }
  }
  return { ok: errors.length === 0, errors };
}

export function assertFinalMediaFaceReview(input) {
  const checked = verifyFinalMediaFaceReview(input);
  if (!checked.ok) {
    throw Error(
      "Final video and cover human-face privacy review failed: " +
        checked.errors.join(", "),
    );
  }
  return input.faceReview;
}
