/**
 * Writer's desk of the cartoon format (content/studio/README.md#scripts).
 *
 *   npm run content:scenario -- brief  <date> <ru|tg|uz>         what to write, what helped, what to try
 *   npm run content:scenario -- sketch <episode-id> <ru|tg|uz>   first storyboard before any voice exists
 *   npm run content:scenario -- check  <episode-id> <ru|tg|uz>   text and story against the stage, before the voice
 *   npm run content:scenario -- learn                            what the published videos show, per language
 *   npm run content:scenario -- freeze [--write]                 directions of the next week, written once
 *   npm run content:scenario -- due                              posts whose comparable reading is needed now
 *   npm run content:scenario -- collect [--write]                daily totals of posts nobody read in time
 *
 * Only `sketch` and the two `--write` forms save a file. Nothing here publishes.
 */
import path from "node:path";
import { dateInTimezone } from "./self-improvement-check.mjs";
import { check, read, root } from "./studio/base.mjs";
import { saveDraft } from "./studio/draft.mjs";
import { findStory } from "./studio/production.mjs";
import { followUp, leads, lookResult } from "./studio/results.mjs";
import {
  freezeScenarioWeek,
  planScenarioWeek,
  readEvidence,
  readScenarioPolicy,
  readWeeks,
  rehearse,
  scenarioBrief,
  scenarioErrors,
  sketch,
  whatIsDue,
  whatWasMissed,
} from "./studio/scenario.mjs";
import { collectTimelines, saveTimelines } from "./studio/timelines.mjs";

const [action, ...rest] = process.argv.slice(2);
const print = (x) => console.log(JSON.stringify(x, null, 2));
const policy = readScenarioPolicy();
const today = dateInTimezone(
  new Date(),
  read("content/calendar.json").timezone,
);
const lesson = () => {
  const [id, language] = rest;
  check(
    /^[a-z0-9-]+$/.test(id ?? "") && policy.languages.includes(language),
    `use ${action} <episode-id> <ru|tg|uz>`,
  );
  const { contentRoot } = read("content/languages.json").languages[language];
  return {
    id,
    language,
    source: read(contentRoot + "/episodes/" + id + ".json"),
  };
};
if (action === "brief") {
  const [date, language] = rest;
  const brief = scenarioBrief({ date, language });
  check(brief, "no cartoon script on this date or in this language");
  print(brief);
} else if (action === "sketch") {
  const { id, language, source } = lesson();
  const draft = sketch(source, language, policy);
  console.log(path.relative(root, saveDraft(id + "." + language, draft)));
  print({ coverage: draft.coverage, open: draft.open });
} else if (action === "check") {
  const { id, language, source } = lesson();
  const item = read("content/calendar.json").items.find((i) => i.id === id);
  check(item, id + " is not in the calendar");
  const story = findStory(id, language);
  const why = scenarioErrors(source, item, language, {
    story,
    policy,
    lexicon: read("content/studio/action-lexicon.json"),
    week: readWeeks(root, policy).find(
      (w) => w.weekStart <= item.date && item.date <= w.weekEnd,
    ),
  });
  if (!story) why.push("Scenario: no staged story in content/studio");
  else
    try {
      const { shots, seconds, close } = rehearse(
        source,
        story,
        language,
        policy,
      );
      console.log(
        `${id}.${language}: ${shots} shots play in about ${seconds} s (estimated voice)`,
      );
      if (close.length)
        console.log(
          "near the hold limits, look again after the voice: " +
            close.join(", "),
        );
    } catch (error) {
      why.push("Scenario: " + error.message);
    }
  for (const line of why) console.error(line);
  process.exitCode = why.length ? 1 : 0;
} else if (action === "learn") {
  const evidence = readEvidence();
  print({
    posts: evidence.posts,
    left: evidence.skipped,
    scripts: evidence.scripts.map(({ id, language, type, traits, score }) => ({
      id,
      language,
      type,
      traits,
      score,
    })),
    leads: Object.fromEntries(
      policy.languages.map((l) => [
        l,
        leads(evidence.scripts, l, policy).filter(
          (r) => r.verdict !== "untested",
        ),
      ]),
    ),
    cartoon: Object.fromEntries(
      policy.languages.map((l) => [l, lookResult(evidence.scripts, l)]),
    ),
    followUp: followUp(readWeeks(root, policy), evidence.scripts, policy),
  });
} else if (action === "freeze") {
  const plan = planScenarioWeek({ today });
  print(
    rest.includes("--write") ? freezeScenarioWeek(root, plan, policy) : plan,
  );
} else if (action === "due") print(whatIsDue());
else if (action === "collect") {
  try {
    process.loadEnvFile(path.join(root, ".env.local"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const { data, left } = await collectTimelines({ missing: whatWasMissed() });
  if (rest.includes("--write") && data.posts.length)
    console.log("saved " + saveTimelines(data));
  print({ found: data.posts.length, left });
} else check(false, "use brief, sketch, check, learn, freeze, due or collect");
