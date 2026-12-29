import { dateInTimezone } from "../self-improvement-check.mjs";
// A rehearsal with the existing native briefs. Keep it separate from any
// calendar source, fixed week, approval or recording.
import { readJson } from "../publication-control.mjs";
import { join } from "node:path";
import { addCalendarDays } from "../content-schedule.mjs";
import { planScenarioWeek } from "./scenario.mjs";
import { TRAITS, traitsOf } from "./traits.mjs";

export function writingPlan(root, asOf, evidence, policy) {
  const first = addCalendarDays(policy.effectiveFromDate, -1);
  const today = [
    first,
    dateInTimezone(
      asOf,
      readJson(join(root, "content/calendar.json")).timezone,
    ),
  ]
    .sort()
    .at(-1);
  const week = planScenarioWeek({ root, today, now: asOf, evidence, policy });
  const read = (name) => readJson(join(root, "content/studio", name + ".json"));
  const lexicon = read("action-lexicon");
  const choices = read("lesson-rehearsals");
  const drafts = read("briefs")
    .filter((b) => b.type === "lesson")
    .map((b) => {
      const local = week.languages[b.language];
      const test = local?.test;
      const options = choices[b.language];
      const scripts = [
        [b.control, b.body, b.close],
        [options.line, b.body, b.close],
        [b.opening, b.body, b.close],
        [b.control, options.practice, b.close],
      ];
      const match = (lines) =>
        traitsOf(
          { scenes: lines.map((narration) => ({ narration })) },
          b.language,
          lexicon,
        )?.[test.trait] === test.value;
      const index = test ? scripts.findIndex(match) : -1;
      return {
        language: b.language,
        comparableScripts: local?.videos ?? 0,
        assignment: test
          ? { ...test, instruction: TRAITS[test.trait].ways[test.value] }
          : null,
        status: !test
          ? "control"
          : index < 0
            ? "author-needed"
            : index === 0
              ? "already-matches"
              : "rehearsal",
        lines: scripts[Math.max(index, 0)],
      };
    });
  return {
    week: week.weekStart,
    frozen: week.status === "frozen",
    drafts,
    publication: false,
  };
}
