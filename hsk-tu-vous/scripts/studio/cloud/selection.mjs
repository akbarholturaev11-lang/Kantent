// Shared by the MCP preview and Linux preflight. No provider calls or writes.
import {
  programId,
  programIds,
  professionalBrief,
} from "../professional-program.mjs";
import fs from "node:fs";
import path from "node:path";
import { check, hash, norm, read, root } from "../base.mjs";
import { checkStory } from "../storyboard.mjs";
import { cueIndex } from "../stage-plan.mjs";
import { issue, issueId, lanes, weekOf } from "./issue.mjs";
import { locales } from "./keys.mjs";
import { voiceFor } from "./local-voice.mjs";

export function orderId(lane, week, language, source = "weekly") {
  check(
    lanes.includes(lane) &&
      Object.hasOwn(locales, language) &&
      /^\d{4}-\d{2}-\d{2}$/.test(week) &&
      weekOf(week) === week,
    "expected one lane, language and UTC Monday",
  );
  check(/^(weekly|(story|trial):[a-f0-9]{64})$/.test(source), "invalid source");
  const base = issueId(lane, week, language);
  return source === "weekly" ? base : hash([base, source]);
}

// A story edit invalidates readiness even when the spoken text is unchanged.
export function bindPrivate(story, episode) {
  const bound = {
    ...story,
    canonicalSource: hash(episode),
    scriptHash: hash(episode.scenes.map((s) => s.narration).join(" ")),
  };
  delete bound.privateProduction;
  const ready = {
    ...bound,
    privateProduction: { status: "ready", revision: hash(bound) },
  };
  stageOrder(ready, episode, story.direction, undefined, story.language);
  return ready;
}

export function stageOrder(story, episode, lane, week, language) {
  const { privateProduction, ...bound } = story;
  check(
    ["hsk-ai", "professional"].includes(lane) &&
      story.set === "stage" &&
      story.production !== false &&
      !["reference", "draft"].includes(story.status) &&
      privateProduction?.status === "ready" &&
      privateProduction.revision === hash(bound) &&
      story.direction === lane &&
      (!week || !story.delivery || story.delivery.week === week) &&
      story.language === language &&
      episode.languageCode === locales[language] &&
      episode.id === story.id &&
      (episode.kind === "expert" ||
        episode.contentType === "expert" ||
        episode.id.startsWith("expert-")) ===
        (lane === "professional") &&
      story.canonicalSource === hash(episode),
    "not a ready, bound private stage story",
  );
  const parts = episode.scenes.map((s) => s.narration);
  check(
    parts.length && parts.every((p) => typeof p === "string" && p.trim()),
    "empty narration",
  );
  const narration = parts.join(" ");
  check(
    story.scriptHash === hash(narration),
    "story needs rebinding to exact narration",
  );
  checkStory(story);
  check(
    !Object.values(story.props).some((p) => p.capture || p.kind === "product"),
    "external media requires separate review",
  );
  // Compare lexical positions only. Actual time always comes from measured audio.
  const words = narration
    .split(/\s+/u)
    .filter(norm)
    .map((text) => ({ text }));
  let last = -1;
  for (const shot of story.shots) {
    const index = cueIndex(words, shot.cue, shot.occurrence);
    check(index > last, "shot cues must advance");
    last = index;
  }
  return { story, week, narration, parts, publication: false };
}

export function programOrder(id) {
  if (!programId(id)) return null;
  const { story, episode } = professionalBrief(id);
  return { story: bindPrivate(story, episode), episode };
}

function readOrder(lane, week, language, source) {
  const dir = "content/studio";
  const matches = fs
    .readdirSync(path.join(root, dir))
    .filter((file) => file.endsWith("." + language + ".json"))
    .map((file) => read(dir + "/" + file))
    .filter((s) => source === "story:" + hash(s));
  if (!matches.length && lane === "professional" && language === "ru") {
    for (const id of programIds(week)) {
      // A stale draft must not block unrelated episodes.
      let order;
      try {
        order = programOrder(id);
      } catch {
        continue;
      }
      if (source === "story:" + hash(order.story))
        return {
          ...stageOrder(order.story, order.episode, lane, week, language),
          caption: order.episode.caption,
        };
    }
  }
  check(matches.length === 1, "missing or ambiguous staged source");
  const story = matches[0];
  check(/^[a-z0-9][a-z0-9_-]{0,119}$/.test(story.id), "invalid episode ID");
  const base = read("content/languages.json").languages[language].contentRoot;
  return stageOrder(
    story,
    read(base + "/episodes/" + story.id + ".json"),
    lane,
    week,
    language,
  );
}

// A shared master cannot inherit any single account's trial. Only materialize
// the variant when a caller selects its exact, still-current proposal.
export function proposals(data, lane, language) {
  if (data.holds?.[lane]) return [];
  const rows = data.decisions.filter(
    (d) =>
      d.lane === lane && d.language === language && d.platform && d.accountId,
  );
  return rows
    .filter(
      (d) =>
        d.adaptation?.action === "propose-trial" &&
        ["opening", "pacing"].includes(d.adaptation.variable) &&
        rows.filter(
          (r) => r.accountId === d.accountId && r.platform === d.platform,
        ).length === 1,
    )
    .map((d) => ({
      platform: d.platform,
      accountId: d.accountId,
      variable: d.adaptation.variable,
      source: "trial:" + hash(d),
    }));
}

export function selectJob({ lane, week, language, source = "weekly" }, data) {
  orderId(lane, week, language, source);
  if (source.startsWith("story:"))
    return readOrder(lane, week, language, source);
  const base = issue(lane, week, data, language);
  if (source === "weekly") return base;
  const route = proposals(data, lane, language).find(
    (r) => r.source === source,
  );
  check(route, "trial unavailable or changed");
  const job = issue(lane, week, data, language, route);
  check(
    job.story.scriptHash !== base.story.scriptHash,
    "this example has no distinct variant",
  );
  return { ...job, route };
}

export function decisionFor(job, source) {
  const { direction: lane, language } = job.story;
  const profile = voiceFor(lane, language);
  check(profile.status === "approved", "free review voice unavailable");
  const id = orderId(lane, job.week, language, source);
  return hash([id, job.story, profile.profileId, job.route ?? null]);
}
