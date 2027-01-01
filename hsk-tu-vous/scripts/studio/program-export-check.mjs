import { professionalBrief, programId } from "./professional-program.mjs";
import { check, hash, checkWords } from "./base.mjs";
export function assertProgramExport(episode, { review = false } = {}) {
  check(programId(episode?.id), "coded program required");
  const { episode: source } = professionalBrief(episode.id);
  const identity = episode.studioProduction;

  check(
    episode.kind === "expert" &&
      episode.languageCode === "ru-RU" &&
      episode.endingPolicy === "no-cta" &&
      episode.title === source.title &&
      episode.caption === source.caption &&
      hash(episode.scenes) === hash(source.scenes) &&
      ![
        "cta",
        "ctaExperiment",
        "ctaEnding",
        "motionDesign",
        "expertShots",
      ].some((k) => Object.hasOwn(episode, k)) &&
      identity.canonicalSource === hash(source) &&
      /^[a-f0-9]{64}$/.test(identity.order ?? "") &&
      /^story:[a-f0-9]{64}$/.test(identity.source ?? "") &&
      /^[a-f0-9]{64}$/.test(identity.decision ?? "") &&
      /^[a-f0-9]{64}$/.test(identity.videoSha256 ?? "") &&
      /^[a-f0-9]{64}$/.test(identity.packetSha256 ?? "") &&
      episode.captionSource === "studio-verified-word-timestamps" &&
      Array.isArray(episode.captions) &&
      episode.captions.length &&
      Number.isInteger(episode.durationFrames) &&
      episode.durationFrames > 0,
    "coded Expert export differs from current Studio source",
  );
  checkWords(
    source.scenes.map((s) => s.narration).join(" "),
    episode.captions,
    (episode.durationFrames * 1000) / 30,
  );
  if (review) {
    const qa = episode.studioReview;
    check(
      qa?.order === identity.order &&
        qa.videoSha256 === identity.videoSha256 &&
        qa.packetSha256 === identity.packetSha256 &&
        typeof qa.reviewer === "string" &&
        qa.reviewer.trim() &&
        Number.isFinite(Date.parse(qa.checkedAt)) &&
        [
          "pictureChecked",
          "voiceChecked",
          "languageChecked",
          "claimsChecked",
          "linksChecked",
        ].every((k) => qa[k] === true),
      "coded Expert needs final picture, voice, language, claims and link review",
    );
  }
  return true;
}
