// Gives the normal episode render its staged story (visual-system.json#studioStage,
// owner-approved 2026-12-29). Only the owner changes the switch or its date.
import fs from "node:fs";
import path from "node:path";
import { atomicJson } from "../publication-control.mjs";
import { check, hash, read, root as here } from "./base.mjs";
import { draftStory, readings } from "./draft.mjs";
import { direct } from "./stage-plan.mjs";

export const STUDIO_STAGE = "studio-story-required";
const policyOf = (root) =>
  JSON.parse(fs.readFileSync(path.join(root, "content/visual-system.json")))
    .studioStage ?? {};
export const contentTypeOf = (episode) =>
  episode.kind === "expert" || episode.id?.startsWith("expert-")
    ? "expert"
    : episode.kind === "advertisement" ||
        episode.contentType === "advertisement"
      ? "advertisement"
      : episode.creativeFormatId === "micro-series" ||
          episode.endingPolicy === "no-cta" ||
          episode.contentType === "series-part"
        ? "series-part"
        : "lesson";
/** The look is on for this language and date. Undated expert items follow their story. */
export function studioStageActive(episode, policy = policyOf(here)) {
  const on =
    policy.enabled === true &&
    /^\d{4}-\d{2}-\d{2}$/.test(policy.effectiveFromDate ?? "") &&
    (policy.languages ?? []).includes(languageOf(episode));
  if (!on) return false;
  const date = /^\d{4}-\d{2}-\d{2}/.exec(episode.date ?? "")?.[0];
  return date
    ? date >= policy.effectiveFromDate
    : contentTypeOf(episode) === "expert";
}
/** These types stop without a story. The others use one as soon as it is written. */
export const storyRequired = (episode, policy = policyOf(here)) =>
  studioStageActive(episode, policy) &&
  (policy.requiredTypes ?? []).includes(contentTypeOf(episode));
export const languageOf = (episode) => episode.languageCode?.slice(0, 2);
export function findStory(
  id,
  language,
  dir = path.join(here, "content/studio"),
) {
  const found = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(`.${language}.json`))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f))))
    .filter(
      (s) =>
        s.set === "stage" &&
        s.id === id &&
        s.language === language &&
        s.production !== false,
    );
  check(found.length < 2, "two staged stories for " + id + "." + language);
  return found[0] ?? null;
}
/** The same story for a platform whose video ends before the call to action. */
export function withoutCta(story) {
  const closing = Object.keys(story.ideas).filter((k) => story.ideas[k].cta);
  check(closing.length, "mark the closing idea with cta: true");
  const first = story.shots.findIndex((s) => closing.includes(s.idea));
  check(
    first > 0 &&
      story.shots.slice(first).every((s) => closing.includes(s.idea)),
    "the call to action has to close the story",
  );
  return {
    ...story,
    ideas: Object.fromEntries(
      Object.entries(story.ideas).filter(([k]) => !closing.includes(k)),
    ),
    shots: story.shots.slice(0, first),
  };
}
function stageError(episode, why) {
  const error = Error(
    `${STUDIO_STAGE}: ${episode.id}.${languageOf(episode)}: ${why}. Check the story and its source before voice or render (content/studio/README.md).`,
  );
  error.stage = STUDIO_STAGE;
  return error;
}

/** Source-only part of the production gate. Run before requesting speech, too. */
export function resolveStageStory(
  episode,
  { force = false, policy = policyOf(here), story } = {},
) {
  if (!force && !studioStageActive(episode, policy)) return null;
  const language = languageOf(episode);
  const authored = story ?? findStory(episode.id, language);
  if (!authored) {
    if (!force && !storyRequired(episode, policy)) {
      return null;
    }
    throw stageError(episode, "no staged story");
  }
  const { contentRoot } = read("content/languages.json").languages[language];
  if (
    authored.canonicalSource !==
    hash(read(contentRoot + "/episodes/" + episode.id + ".json"))
  )
    throw stageError(
      episode,
      "the lesson source changed after the story was written",
    );
  return authored;
}

export function checkStoryBeforeVoice(episode) {
  const story = resolveStageStory(episode);
  if (!story) return;
  const full = episode.scenes.some((s) => s.kind === "cta");
  const hasClosing = Object.values(story.ideas).some((i) => i.cta);
  if (!full && hasClosing) {
    withoutCta(story);
    return;
  }
  if (
    story.scriptHash !== hash(episode.scenes.map((s) => s.narration).join(" "))
  )
    throw stageError(episode, "script changed after the story was written");
}

export function studioStagePlan(episode, frames, options = {}) {
  const authored = resolveStageStory(episode, options);
  if (!authored) return null;
  const narration = episode.scenes.map((s) => s.narration).join(" ");
  const short = !episode.scenes.some((s) => s.kind === "cta");
  const hasClosing = Object.values(authored.ideas).some((i) => i.cta);
  const cut = short && hasClosing ? withoutCta(authored) : authored;
  try {
    return direct(
      short && hasClosing ? { ...cut, scriptHash: hash(narration) } : cut,
      {
        words: episode.captions,
        narration,
        frames,
        audioSrc: episode.audioSrc,
        audioSha256: episode.audioSha256,
        liveEvents: { fps: 30 },
      },
    );
  } catch (error) {
    throw stageError(episode, error.message);
  }
}

/**
 * Runs after the voice is imported and before any frame is drawn. A missing or
 * stale story stops here with a draft the author can finish.
 */
export function studioStoryPreflight(
  episode,
  { policy = policyOf(here), root = here } = {},
) {
  if (!studioStageActive(episode, policy))
    return { required: false, ready: true };
  const frames = episode.scenes.reduce((n, s) => n + s.durationFrames, 0);
  const language = languageOf(episode);
  try {
    const plan = studioStagePlan(episode, frames, { policy });
    return {
      required: storyRequired(episode, policy),
      ready: true,
      staged: Boolean(plan),
    };
  } catch (error) {
    if (error.stage !== STUDIO_STAGE) throw error;
    const draft = draftStory({
      id: episode.id,
      language,
      direction:
        contentTypeOf(episode) === "expert" ? "professional" : "hsk-ai",
      words: episode.captions,
      narration: episode.scenes.map((s) => s.narration).join(" "),
      endMs: (frames * 1000) / 30,
      pinyin: readings(episode),
    });
    const file = path.join(
      root,
      "review/studio/drafts",
      `${episode.id}.${language}.json`,
    );
    fs.mkdirSync(path.dirname(file), { recursive: true });
    atomicJson(file, { reason: error.message, ...draft });
    error.draft = path.relative(root, file);
    error.message += ` Draft: ${error.draft}. Open questions: ${draft.open.slice(0, 5).join("; ")}`;
    throw error;
  }
}
