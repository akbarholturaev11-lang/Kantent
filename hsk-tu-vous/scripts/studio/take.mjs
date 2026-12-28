// Reads an approved, already imported voice take with its measured words.
import { validateCtaEpisode } from "../cta-lab.mjs";
import { assertCueTimelineMatches } from "../cue-timeline.mjs";
import { liveEventRenderProps } from "../live-event-render.mjs";
import {
  check,
  checkWords,
  durationMs,
  fileHash,
  hash,
  publicFile,
  read,
} from "./base.mjs";

export async function existingTake(id, language, direction) {
  check(/^[a-z0-9-]+$/.test(id), "invalid source id");
  const config = read("content/languages.json").languages[language];
  check(config, "unknown language");
  const folder = "review/" + id + (language === "ru" ? "" : "/" + language);
  const episode = read(folder + "/episode.json"),
    cueTimeline = read(folder + "/cue-timeline.json");
  check(
    episode.id === id &&
      episode.languageCode === config.languageCode &&
      (episode.contentType === "expert" || episode.id.startsWith("expert-")) ===
        (direction === "professional"),
    "route mismatch",
  );
  const profile = read(
    config.contentRoot +
      "/" +
      (direction === "professional" ? "expert-" : "") +
      "voice-profile.json",
  );
  check(
    profile.status === "approved" &&
      profile.locale === episode.languageCode &&
      profile.profileId === episode.voiceProfileId &&
      episode.voiceLocale === profile.locale,
    "voice pending",
  );
  const current = read(config.contentRoot + "/episodes/" + id + ".json");
  check(
    current.id === id &&
      current.languageCode === episode.languageCode &&
      current.date === episode.date &&
      current.scenes.length ===
        episode.scenes.filter((s) => s.kind !== "cta").length &&
      current.scenes.every(
        (s, i) =>
          s.id === episode.scenes[i].id &&
          s.narration === episode.scenes[i].narration,
      ) &&
      hash(current.learningFactSources) === hash(episode.learningFactSources),
    "source text or evidence changed",
  );
  if (direction === "professional")
    check(
      !episode.cta && !episode.scenes.some((s) => s.kind === "cta"),
      "expert closing changed",
    );
  else
    check(
      validateCtaEpisode(episode, read(config.contentRoot + "/cta-lab.json"))
        .valid,
      "CTA rules changed",
    );
  assertCueTimelineMatches(episode, cueTimeline);
  const { audioSrc, audioSha256, audioDurationMs, captions: words } = episode;
  check(fileHash(publicFile(audioSrc)) === audioSha256, "voice hash mismatch");
  const narration = episode.scenes.map((s) => s.narration).join(" ");
  checkWords(narration, words, audioDurationMs);
  check(
    Math.abs(durationMs(publicFile(audioSrc)) - audioDurationMs) < 100,
    "voice duration changed",
  );
  const frames = episode.scenes.reduce((n, s) => n + s.durationFrames, 0);
  const { liveEvents } = await liveEventRenderProps({
    episode,
    cueTimeline,
    frames,
    envelope: [],
    staged: false,
  });
  check(
    liveEvents?.audioSha256 === audioSha256,
    "missing compiled live events",
  );
  return {
    audioSrc,
    audioSha256,
    audioDurationMs,
    words,
    narration,
    frames,
    canonicalSource: hash(current),
    liveEvents,
  };
}
