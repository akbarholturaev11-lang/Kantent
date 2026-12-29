import { latestCoverage } from "./coverage.mjs";
import { editorialPlan } from "./editorial.mjs";
import { draftKey, prepareDraft } from "./research-brief.mjs";
// The collector can run without cloud credentials. Send only aggregate
// recommendations, never individual post IDs, URLs, keys, or user data.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { writingPlan } from "./writing-plan.mjs";
import { channels } from "./market.mjs";
import {
  channelAdvice,
  readScenarioPolicy,
  readEvidence,
  readWeeks,
} from "./scenario.mjs";
export function summary(root, asOf = new Date()) {
  const policy = readScenarioPolicy(root),
    data = readEvidence(root, { asOf });
  const channels = channelAdvice(
    data.scripts,
    policy,
    readWeeks(root, policy),
    asOf.toISOString().slice(0, 10),
  );
  const plan = editorialPlan(root, asOf, channels);
  const decisions = [];
  for (const p of plan.proposals) {
    if (p.direction === "shop" && p.formatId !== "F07") continue;
    const route = {
      lane: p.direction,
      language: p.language,
      platform: p.route.platform,
      accountId: p.route.accountId,
    };
    const template = prepareDraft(route, null);
    const tail = p.script.slice(1);
    const original = draftKey([p.original, ...tail]);
    const candidate = draftKey([p.openingCandidate, ...tail]);
    if (
      original !== draftKey(template.control) ||
      candidate !== draftKey(template.candidate)
    )
      continue;
    decisions.push({
      ...route,
      control: original,
      candidate,
      adaptation: p.adaptation,
    });
  }
  const shopHold = plan.holds.find((h) => h.direction === "shop");
  const holds = shopHold
    ? {
        shop:
          shopHold.reason === "no-fresh-published-eligible-offer"
            ? shopHold.reason
            : "verify-shop-catalog",
      }
    : {};
  const coverage = latestCoverage(root, asOf);
  return {
    coverage,
    writing: writingPlan(root, asOf, data, policy),
    holds,
    asOf: asOf.toISOString(),
    posts: data.posts,
    scripts: data.scripts.length,
    channels,
    decisions,
  };
}
export async function syncLearning(root, env = process.env) {
  const local = path.join(root, "review/server/.transfer");
  const secret =
    env.KANTENT_STUDIO_TRANSFER_KEY ??
    (existsSync(local) ? readFileSync(local, "utf8").trim() : null);
  if (!secret) return { synced: false, reason: "local-only" };
  return sendLearning(summary(root), secret, true);
}
export async function sendLearning(data, secret, market = false) {
  const res = await fetch(
    "https://kantent-cloud.hsk-ai-shop.workers.dev/internal/studio/learning",
    {
      method: "PUT",
      redirect: "error",
      headers: {
        authorization: "Bearer " + secret,
        "content-type": "application/json",
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!res.ok) return { synced: false, status: res.status };
  if (!market) return { synced: true, channels: data.channels.length };
  const publicFeeds = await syncMarket(secret).catch(() => ({
    status: "unavailable",
  }));
  return { synced: true, channels: data.channels.length, publicFeeds };
}

async function syncMarket(secret) {
  const feeds = {};
  await Promise.allSettled(
    channels.map(async ({ channel }) => {
      const response = await fetch(
        "https://www.youtube.com/feeds/videos.xml?channel_id=" + channel,
        { signal: AbortSignal.timeout(16000), redirect: "error" },
      );
      if (response.ok) {
        const atoms =
          (await response.text()).match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
        const rows = atoms.map(
          (e) =>
            "<entry>" +
            [
              ...e.matchAll(
                /<(yt:videoId|yt:channelId|title|published)>[^<]+<\/\1>|<media:statistics\s+views="\d+"[^>]*>/g,
              ),
            ]
              .map((m) => m[0])
              .join("") +
            "</entry>",
        );
        if (rows.length) feeds[channel] = rows.join("");
      }
    }),
  );
  const r = await fetch(
    "https://kantent-cloud.hsk-ai-shop.workers.dev/internal/studio/market",
    {
      method: "PUT",
      redirect: "error",
      headers: {
        authorization: "Bearer " + secret,
        "content-type": "application/json",
      },
      body: JSON.stringify(feeds),
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!r.ok) return { status: r.status };
  return r.json();
}
