// Public metadata is a source of hypotheses only. No copying videos or scripts.
export const channels = [
  {
    direction: "hsk-ai",
    channel: "UCgCrOLcWvSFl5K2ld0nKS7w",
    name: "ChineseFor.Us",
    example: "McZW0iDsZns",
    idea: "Dialogue first, explanation after the learner replies",
  },
  {
    direction: "hsk-ai",
    channel: "UCSJyGe2H0C9q6QH0-hH04zw",
    name: "Yoyo Chinese",
    example: "FxeLo3hVe0w",
    idea: "Start with a concrete exchange and reveal the connector in context",
  },
  {
    direction: "shop",
    channel: "UCVbn813ctsoChuTT4LuLqrA",
    name: "JetPens",
    example: "CpYwarARxek",
    idea: "Show one test on the actual product before naming the benefit",
  },
  {
    direction: "professional",
    channel: "UCAuUUnT6oDeKwE6v1NGQxug",
    name: "TED",
    example: "eIho2S0ZahI",
    idea: "Pose one observable question, then demonstrate the answer",
  },
];
const day = 86400000;
const age = (a, b) => (Date.parse(a) - Date.parse(b)) / day;
const link = (id) => "https://www.youtube.com/watch?v=" + id;
export function readFeed(xml, source, now, previous) {
  const old = previous?.samples ?? [];
  const entries = new Map();
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = entry.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1];
    const channel = entry.match(/<yt:channelId>([^<]+)</)?.[1];
    const published = entry.match(/<published>([^<]+)</)?.[1];
    const title = entry.match(/<title>([^<]+)</)?.[1]?.slice(0, 180);
    const views = Number(entry.match(/<media:statistics\s+views="(\d+)"/)?.[1]);
    const days = age(now, published);
    if (
      !id ||
      !title ||
      channel !== source.channel ||
      !Number.isSafeInteger(views) ||
      !(days >= 0)
    )
      continue;
    const before = old.find(
      (x) => x.id === id && x.channel === channel && x.published === published,
    );
    const distance = age(now, previous?.at);
    const daily =
      before && distance >= 0.5 && distance <= 8 && views >= before.views
        ? Math.round((views - before.views) / distance)
        : null;
    entries.set(id, {
      id,
      url: link(id),
      channel,
      direction: source.direction,
      published,
      title,
      views,
      daily,
      viewsPerDay: Math.round(views / Math.max(1, days)),
    });
  }
  return [...entries.values()];
}
export function selectSignals(rows, now) {
  const by = (k) => (a, b) => b[k] - a[k] || a.id.localeCompare(b.id);
  const recent = rows.filter((x) => age(now, x.published) <= 30);
  const moving = recent.filter((x) => x.daily != null).sort(by("daily"));
  const middle = moving[Math.floor(moving.length / 2)]?.daily;
  const rising =
    moving.length >= 4 && moving[0].daily > Math.max(0, middle * 2)
      ? moving[0]
      : null;
  return {
    rising,
    fastestRecent: recent.sort(by("viewsPerDay"))[0] ?? null,
    mostViewed: [...rows].sort(by("views"))[0] ?? null,
  };
}
export async function scanMarket({
  now = new Date().toISOString(),
  previous,
  request = fetch,
} = {}) {
  const samples = [],
    report = [];
  await Promise.all(
    channels.map(async (source) => {
      try {
        const response = await request(
          "https://www.youtube.com/feeds/videos.xml?channel_id=" +
            source.channel,
          { redirect: "manual", signal: AbortSignal.timeout(16000) },
        );
        if (!response.ok) throw Error();
        const rows = readFeed(await response.text(), source, now, previous);
        if (!rows.length) throw Error();
        samples.push(...rows);
        report.push({
          ...source,
          ...selectSignals(rows, now),
          observed: rows.length,
        });
      } catch {
        report.push({ ...source, observed: null, status: "unavailable" });
      }
    }),
  );
  return {
    at: now,
    platform: "youtube",
    purpose: "reference-only",
    samples: samples.sort((a, b) => a.id.localeCompare(b.id)),
    report: report.sort((a, b) => a.direction.localeCompare(b.direction)),
  };
}
export const marketKey = "studio/market/";
export async function saveMarket(bucket, now = new Date(), request = fetch) {
  const stamp = now.toISOString().slice(0, 10);
  const key = marketKey + stamp;
  const latest = await bucket.get(marketKey + "current");
  const previous = latest && (await latest.json());
  if (
    previous?.at.slice(0, 10) === stamp &&
    previous.report.every((x) => x.observed)
  )
    return previous;
  if (previous && previous.at > now.toISOString()) return previous;
  const data = await scanMarket({ previous, now: now.toISOString(), request });
  if (!data.samples.length && previous && age(data.at, previous.at) <= 7) {
    return { ...previous, stale: true, attemptedAt: data.at };
  }
  if (data.samples.length) {
    await bucket.put(key, JSON.stringify(data));
    await bucket.put(marketKey + "current", JSON.stringify(data), {
      onlyIf: latest ? { etagMatches: latest.etag } : { etagDoesNotMatch: "*" },
    });
  }
  return data;
}

// An authenticated weekly collector can supply the exact same Atom feeds if
// an edge region is unavailable. Parse the source here and derive all scores.
export async function refreshFromFeeds(bucket, feeds, now = new Date()) {
  return saveMarket(bucket, now, async (url) => {
    const id = new URL(url).searchParams.get("channel_id");
    if (typeof feeds[id] !== "string") throw Error("missing feed");
    return new Response(feeds[id]);
  });
}
