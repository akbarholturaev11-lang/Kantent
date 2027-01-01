import { execFileSync } from "node:child_process";
import { check, hash, root } from "./base.mjs";
import {
  programSelection,
  programVisualReview,
} from "./professional-program.mjs";
import { findStory } from "./production.mjs";
import { summary } from "./learning-sync.mjs";
import {
  decisionFor,
  orderId,
  programOrder,
  proposals,
  selectJob,
} from "./cloud/selection.mjs";

const repo = "akbarholturaev11-lang/Kantent";
export function planProduction(input, data) {
  const { lane, language, week, trial } = input;
  const calendar = programSelection(input);
  const storyId = calendar?.storyId ?? input.storyId;
  orderId(lane, week, language);
  check(!(storyId && trial), "select one source");
  let source = "weekly";
  if (storyId) {
    const story =
      (lane === "professional" && language === "ru"
        ? programOrder(storyId)?.story
        : null) ?? findStory(storyId, language);
    check(story, "studio-story-required");
    source = "story:" + hash(story);
  } else {
    data ??= summary(root);
    if (trial) source = trial;
  }
  const job = selectJob({ lane, language, week, source }, data);
  const visualReview = programVisualReview();
  const repair =
    calendar &&
    visualReview.status === "rejected" &&
    visualReview.repairEpisodeIds?.includes(job.story.id);
  return {
    lane,
    language,
    week,
    source,
    id: orderId(lane, week, language, source),
    decision: decisionFor(job, source),
    scriptHash: job.story.scriptHash,
    ...(job.story.delivery
      ? { deskRequest: job.story.delivery.requestId }
      : {}),
    ...(job.caption
      ? {
          calendar,
          episodeId: job.story.id,
          caption: job.caption,
          endingPolicy: "no-cta",
        }
      : {}),
    ...(repair
      ? { productionPurpose: "owner-requested-visual-repair", visualReview }
      : {}),
    ...(calendar && visualReview.status === "rejected" && !repair
      ? {
          productionHold: "visual-format-rejected",
          visualReview,
        }
      : {}),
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
  const output = execFileSync("gh", args, {
    timeout: 30000,
    stdio: "pipe",
    cwd: root,
    encoding: "utf8",
  });
  const url = output.trim();
  return url.startsWith("https://github.com/" + repo + "/actions/runs/") &&
    /\/runs\/\d+$/.test(url)
    ? url
    : undefined;
}

export function startProduction(input, send = dispatch, data) {
  check(
    input.action === "start-private-render",
    "explicit render decision required",
  );
  const plan = planProduction(input, data);
  check(!plan.productionHold, plan.productionHold);
  check(plan.decision === input.decision, "plan changed, inspect again");
  return dispatchPlan(plan, send, false);
}

export function verifyOnLinux(input, send = dispatch) {
  check(
    input.action === "verify-existing-on-linux" &&
      /^[a-f0-9]{64}$/.test(input.decision),
    "exact saved decision required",
  );
  const { lane, week, language, source = "weekly", decision } = input;
  return dispatchPlan(
    {
      lane,
      week,
      language,
      source,
      decision,
      id: orderId(lane, week, language, source),
      publication: false,
    },
    send,
    true,
  );
}

function dispatchPlan(plan, send, verifyOnly) {
  const { lane, language, week, source, decision } = plan;
  let runUrl;
  try {
    runUrl = send([
      "workflow",
      "run",
      "studio-factory.yml",
      "--repo",
      repo,
      "--ref",
      "main",
      ...(verifyOnly ? ["-f", "verify_existing=true"] : []),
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
  return {
    ...plan,
    dispatched: true,
    status: verifyOnly ? "verification-requested" : "requested",
    ...(typeof runUrl === "string" ? { runUrl } : {}),
  };
}
