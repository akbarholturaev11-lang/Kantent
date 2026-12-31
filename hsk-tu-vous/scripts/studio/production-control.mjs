import { execFileSync } from "node:child_process";
import { check, hash, root } from "./base.mjs";
import { findStory } from "./production.mjs";
import { summary } from "./learning-sync.mjs";
import {
  decisionFor,
  orderId,
  proposals,
  selectJob,
} from "./cloud/selection.mjs";

const repo = "akbarholturaev11-lang/Kantent";
export function planProduction({ lane, language, week, storyId, trial }, data) {
  orderId(lane, week, language);
  check(!(storyId && trial), "select one source");
  let source = "weekly";
  if (storyId) {
    const story = findStory(storyId, language);
    check(story, "studio-story-required");
    source = "story:" + hash(story);
  } else {
    data ??= summary(root);
    if (trial) source = trial;
  }
  const job = selectJob({ lane, language, week, source }, data);
  return {
    lane,
    language,
    week,
    source,
    id: orderId(lane, week, language, source),
    decision: decisionFor(job, source),
    scriptHash: job.story.scriptHash,
    shots: job.story.shots.length,
    cast: job.story.cast,
    proposals: source === "weekly" ? proposals(data, lane, language) : [],
    offerHold: data?.holds?.[lane] ?? null,
    maximumAdditionalCostMicros: 0,
    publication: false,
    dispatched: false,
  };
}

function dispatch(args) {
  execFileSync("gh", args, { timeout: 30000, stdio: "pipe", cwd: root });
}

export function startProduction(input, send = dispatch, data) {
  check(
    input.action === "start-private-render",
    "explicit render decision required",
  );
  const plan = planProduction(input, data);
  check(plan.decision === input.decision, "plan changed, inspect again");
  const { lane, language, week, source, decision } = plan;
  try {
    send([
      "workflow",
      "run",
      "studio-factory.yml",
      "--repo",
      repo,
      "--ref",
      "main",
      ...Object.entries({ lane, language, week, source, decision }).flatMap(
        ([k, v]) => ["-f", k + "=" + v],
      ),
    ]);
  } catch {
    throw Error(
      "Dispatch uncertain. Check Studio private production runs and the existing receipt for " +
        plan.id +
        " before retrying.",
    );
  }
  return { ...plan, dispatched: true, status: "requested" };
}
