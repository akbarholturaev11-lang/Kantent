// The checked-in delivery instruction and independent director handoff must
// resolve to the same plan. No brief or attachment text is used by CI.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { check, hash, read, root } from "../base.mjs";
import { decisionFor, stageOrder } from "./selection.mjs";
import { weekOf, locales } from "./keys.mjs";
import { handoff } from "./factory-store.mjs";

export function approvedOrders(stories, week, episodeFor) {
  const include = [];
  const seen = new Set();
  for (const story of stories) {
    if (!story.delivery || story.delivery.week !== week) continue;
    const { requestId } = story.delivery;
    const { direction: lane, language } = story;
    check(
      /^[a-z0-9][a-z0-9_-]{0,79}$/.test(requestId) &&
        !seen.has(requestId) &&
        Object.hasOwn(locales, language) &&
        /^[a-z0-9-]{1,120}$/.test(story.id),
      "invalid or duplicate desk request",
    );
    seen.add(requestId);
    const job = stageOrder(story, episodeFor(story), lane, week, language);
    const source = "story:" + hash(story);
    include.push({
      lane,
      language,
      week,
      source,
      decision: decisionFor(job, source),
      delivery: "desk-" + requestId,
      requestId,
    });
  }
  return include;
}
function orders() {
  const stories = fs
    .readdirSync(path.join(root, "content/studio"))
    .filter((f) => /\.(ru|tg|uz)\.json$/.test(f))
    .map((f) => read("content/studio/" + f));
  const languages = read("content/languages.json").languages;
  return approvedOrders(stories, weekOf(new Date()), (s) =>
    read(languages[s.language].contentRoot + "/episodes/" + s.id + ".json"),
  );
}
export async function processHandoff(op, item, send = handoff) {
  const { requestId, decision } = item;
  const result = await send(requestId, op, decision);
  if (op === "claim") {
    if (!result.accepted) return false;
    check(
      ["lane", "week", "language", "source", "decision"].every(
        (k) => result.order?.[k] === item[k],
      ),
      "desk source mismatch",
    );
  } else
    check(
      result.accepted && (op === "block" || result.role === "qa"),
      "incomplete handoff",
    );
  return true;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const op = process.argv[2];
  const output = (key, value) =>
    fs.appendFileSync(process.env.GITHUB_OUTPUT, key + "=" + value + "\n");
  if (op === "list") output("orders", JSON.stringify(orders()));
  else {
    const {
      STUDIO_DESK_ID: requestId,
      STUDIO_DECISION: decision,
      LANE: lane,
      WEEK: week,
      STUDIO_LANGUAGE: language,
      STUDIO_SOURCE: source,
    } = process.env;
    const item = { requestId, decision, lane, week, language, source };
    if (op === "claim")
      check(
        orders().some((o) => Object.keys(item).every((k) => o[k] === item[k])),
        "order not current",
      );
    output("accepted", await processHandoff(op, item));
  }
}
