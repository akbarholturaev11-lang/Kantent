// Zernio keeps the running total of every post for each calendar day. It fills
// the gap when nobody read a post near its third day. A day is less exact than
// a reading, so these rows serve script leads only and never a fixed-window test.
import fs from "node:fs";
import path from "node:path";
import { zernioRoute } from "../video-credentials.mjs";
import { check, root as here } from "./base.mjs";

const DIR = "content/feedback/timelines";
const DAY = 864e5;
// The provider answers 0 where a platform reports nothing.
const COUNTS = {
  instagram: ["views", "likes", "comments", "saves", "shares"],
  tiktok: ["views", "likes", "comments", "shares"],
  facebook: ["views", "likes", "comments", "shares"],
  youtube: ["views", "likes", "comments"],
};
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
export const postKey = (r) =>
  [r.platform, r.accountId, r.platformPostId].join("|");

export function checkTimelines(data) {
  check(
    data?.schemaVersion === 1 &&
      data.source?.provider === "Zernio" &&
      data.source.endpoint &&
      Number.isFinite(Date.parse(data.source.collectedAt)) &&
      Array.isArray(data.posts),
    "timeline file needs its provider, endpoint, time and posts",
  );
  for (const p of data.posts) {
    const at = "timeline " + p.platformPostId + ": ";
    check(
      COUNTS[p.platform] &&
        /^[a-f0-9]{24}$/.test(p.accountId ?? "") &&
        Number.isFinite(Date.parse(p.publishedAt)) &&
        p.days?.length,
      at + "incomplete identity",
    );
    p.days.forEach((d, i) => {
      check(
        /^\d{4}-\d{2}-\d{2}$/.test(d.date) &&
          d.date >= p.publishedAt.slice(0, 10) &&
          d.date <= data.source.collectedAt.slice(0, 10) &&
          (!i || d.date > p.days[i - 1].date),
        at + "days out of order",
      );
      check(
        Object.keys(d).every(
          (k) => k === "date" || COUNTS[p.platform].includes(k),
        ) && Number.isInteger(d.views),
        at + "a number this platform does not report",
      );
    });
  }
  return data.posts.map((p) => ({
    ...p,
    collectedAt: data.source.collectedAt,
  }));
}
export function readTimelines(root = here) {
  const dir = path.join(root, DIR);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .flatMap((f) =>
      checkTimelines(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))),
    );
}
/** The answer of the provider for one receipt, or null when it says nothing. */
export function timelineOf(answer, receipt) {
  const days = (answer?.timeline ?? [])
    .filter(
      (d) =>
        d.platform === receipt.platform &&
        d.platformPostId === receipt.platformPostId &&
        Number.isInteger(d.views),
    )
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((d) => ({
      date: d.date,
      ...Object.fromEntries(
        COUNTS[receipt.platform]
          .filter((k) => Number.isInteger(d[k]))
          .map((k) => [k, d[k]]),
      ),
    }));
  if (!days.length) return null;
  const { platform, accountId, platformPostId, zernioPostId, publishedAt } =
    receipt;
  return {
    platform,
    accountId,
    platformPostId,
    zernioPostId,
    publishedAt,
    days,
  };
}
/** Asks only for posts that have no comparable reading, one small range each. */
export async function collectTimelines({
  missing,
  request = ask,
  env = process.env,
  now = new Date(),
}) {
  const posts = [],
    left = [];
  for (const receipt of missing) {
    const published = Date.parse(receipt.publishedAt);
    const say = (why) =>
      left.push({ post: postKey(receipt), id: receipt.content.id, why });
    if (!COUNTS[receipt.platform] || !receipt.zernioPostId) {
      say("no daily history on this platform");
      continue;
    }
    let route;
    try {
      route = zernioRoute(
        receipt.content.language,
        env,
        receipt.platform,
        receipt.accountId,
      );
    } catch (error) {
      say(error.message);
      continue;
    }
    const query = new URLSearchParams({
      postId: receipt.zernioPostId,
      fromDate: day(published + 2 * DAY),
      toDate: day(published + 4 * DAY),
    });
    try {
      const post = timelineOf(
        await request("/analytics/post-timeline?" + query, route.secret),
        receipt,
      );
      if (post) posts.push(post);
      else say("the provider has no daily row");
    } catch (error) {
      say(error.message);
    }
  }
  return {
    data: {
      schemaVersion: 1,
      source: {
        provider: "Zernio",
        endpoint: "GET /v1/analytics/post-timeline",
        collectedAt: new Date(now).toISOString(),
      },
      posts,
    },
    left,
  };
}
async function ask(route, secret) {
  const response = await fetch("https://zernio.com/api/v1" + route, {
    redirect: "error",
    headers: { Authorization: "Bearer " + secret, Accept: "application/json" },
    signal: AbortSignal.timeout(25_000),
  });
  check(response.ok, "Zernio answered " + response.status);
  return response.json();
}
export function saveTimelines(data, root = here) {
  checkTimelines(data);
  check(data.posts.length, "nothing new to save");
  const dir = path.join(root, DIR);
  fs.mkdirSync(dir, { recursive: true });
  const name = "zernio-" + data.source.collectedAt.slice(0, 10);
  let file = name + ".json";
  for (let n = 2; fs.existsSync(path.join(dir, file)); n++)
    file = `${name}-${n}.json`;
  fs.writeFileSync(path.join(dir, file), JSON.stringify(data, null, 2) + "\n", {
    flag: "wx",
  });
  return path.join(DIR, file);
}
