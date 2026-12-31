/**
 * Author's tool for the cartoon format (content/studio/README.md).
 *
 *   node scripts/studio/story.mjs draft <episode-id> <ru|tg|uz>   propose scenes from the approved voice
 *   node scripts/studio/story.mjs bind-private <episode-id> <ru|tg|uz>   check new coded input without audio or dispatch
 *   node scripts/studio/story.mjs bind  <episode-id> <ru|tg|uz>   tie a finished story to its source and words
 *   node scripts/studio/story.mjs check <episode-id> <ru|tg|uz>   run every gate the production render runs
 *   node scripts/studio/story.mjs sheet <episode-id> <ru|tg|uz>   draw one picture of the whole story to look at
 */
import fs from "node:fs";
import path from "node:path";
import { atomicJson } from "../publication-control.mjs";
import { check, hash, read, root } from "./base.mjs";
import { draftStory, readings, saveDraft } from "./draft.mjs";
import { contentTypeOf, findStory } from "./production.mjs";
import { direct } from "./stage-plan.mjs";
import { existingTake } from "./take.mjs";

const [action, id, language] = process.argv.slice(2);
check(
  ["draft", "bind", "bind-private", "check", "sheet"].includes(action) &&
    /^[a-z0-9-]+$/.test(id ?? "") &&
    ["ru", "tg", "uz"].includes(language),
  "use draft, bind, bind-private, check or sheet with <episode-id> <ru|tg|uz>",
);
const direction =
  contentTypeOf({ id }) === "expert" ? "professional" : "hsk-ai";
const take =
  action === "bind-private"
    ? null
    : await existingTake(id, language, direction);
if (action === "draft") {
  const { contentRoot } = read("content/languages.json").languages[language];
  const draft = draftStory({
    id,
    language,
    direction,
    words: take.words,
    narration: take.narration,
    canonicalSource: take.canonicalSource,
    endMs: (take.frames * 1000) / 30,
    pinyin: readings(read(contentRoot + "/episodes/" + id + ".json")),
  });
  console.log(path.relative(root, saveDraft(id + "." + language, draft)));
  console.log(
    JSON.stringify({ coverage: draft.coverage, open: draft.open }, null, 1),
  );
} else {
  const story = findStory(id, language);
  check(story, "no story for " + id + "." + language + " in content/studio");
  if (action === "bind" || action === "bind-private") {
    const dir = path.join(root, "content/studio");
    const file = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith("." + language + ".json"))
      .find(
        (f) =>
          hash(JSON.parse(fs.readFileSync(path.join(dir, f)))) === hash(story),
      );
    check(file, "staged source changed");
    if (action === "bind-private") {
      const { bindPrivate } = await import("./cloud/selection.mjs");
      const { contentRoot } = read("content/languages.json").languages[
        language
      ];
      const folder = path.join(
        root,
        "review",
        id,
        language === "ru" ? "" : language,
      );
      check(
        !fs.existsSync(path.join(folder, "cue-timeline.json")),
        "use the existing measured take",
      );
      const [requestId, week, ...rest] = process.argv.slice(5);
      const draft = { ...story };
      delete draft.delivery;
      if (requestId || week) {
        const { weekOf } = await import("./cloud/keys.mjs");
        check(
          !rest.length &&
            /^[a-z0-9][a-z0-9_-]{0,79}$/.test(requestId) &&
            /^\d{4}-\d{2}-\d{2}$/.test(week) &&
            weekOf(week) === week,
          "expected a public-safe desk ID and UTC Monday",
        );
        draft.delivery = { requestId, week };
      }
      const bound = bindPrivate(
        draft,
        read(contentRoot + "/episodes/" + id + ".json"),
      );
      atomicJson(path.join(dir, file), bound);
    } else
      atomicJson(path.join(dir, file), {
        ...story,
        canonicalSource: take.canonicalSource,
        scriptHash: hash(take.narration),
      });
    console.log("bound " + file);
  } else {
    check(
      take.canonicalSource === story.canonicalSource,
      "the lesson source changed, review the story and bind it again",
    );
    const plan = direct(story, take);
    console.log(
      `${id}.${language}: ${plan.track.length} shots, ${plan.frames} frames, every gate passed`,
    );
    if (action === "sheet")
      console.log(
        await (await import("./sheet.mjs")).sheet(id + "." + language, plan),
      );
  }
}
