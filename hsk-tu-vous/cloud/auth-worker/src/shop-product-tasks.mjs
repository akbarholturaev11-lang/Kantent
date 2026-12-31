// The SHOP publication feed is a read-only cursor over public catalog events.
// No Railway calls, voice generation, publication or write to SHOP.
import { z } from "zod";
import { openTask } from "./desk.mjs";

const feed = "https://shop.hskai.app/api/v1/catalog/publication-feed";
const cursorKey = "studio/shop-product-feed/cursor.json";
const sequence = z.number().int().nonnegative().max(999999999999999);
const product = z.strictObject({
  seq: sequence.positive(),
  product_id: z.string().regex(/^prd_[A-Za-z0-9_-]{6,60}$/),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,79}$/),
  title_ru: z.string().min(1).max(160),
  title_tj: z.string().min(1).max(160),
});
const page = z.strictObject({
  version: z.literal(1),
  products: z.array(product).max(20),
  cursor: sequence,
  more: z.boolean(),
});
const digest = async (value) => Array.from(
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
  b => b.toString(16).padStart(2, "0"),
).join("");

export function nextBatchWeek(now) {
  const monday = new Date(now);
  monday.setUTCDate(monday.getUTCDate() + (8 - monday.getUTCDay()) % 7);
  return monday.toISOString().slice(0, 10);
}
export async function productTaskId(id) {
  return "shop-product-" + await digest(id);
}
async function fetchPage(after, fetcher) {
  // Reject 3xx below without following it; works without fetch_redirect_error.
  const res = await fetcher(feed + "?after=" + after, {
    redirect: "manual", signal: AbortSignal.timeout(10000),
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw Error("shop_publication_feed_unavailable");
  // Limit bytes before decoding. An invalid/truncated feed never advances the cursor.
  const reader = res.body?.getReader();
  if (!reader) throw Error("shop_publication_feed_empty");
  let length = 0;
  const chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 64 * 1024) throw Error("shop_publication_feed_too_large");
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const data = page.parse(JSON.parse(new TextDecoder().decode(bytes)));
  let previous = after;
  for (const row of data.products) {
    if (row.seq <= previous) throw Error("shop_publication_feed_order");
    previous = row.seq;
  }
  if (data.cursor !== previous || (data.more && data.products.length !== 20))
    throw Error("shop_publication_feed_cursor");
  return data;
}

export async function syncShopProductTasks(env, now = new Date(), fetcher = fetch) {
  if (env.STUDIO_DESK !== "1" || env.STUDIO_SHOP_TASKS !== "1" || !env.ARTIFACTS)
    return { enabled: false, opened: [], more: false };
  const bucket = env.ARTIFACTS;
  const cursorObject = await bucket.get(cursorKey);
  const after = cursorObject ? sequence.parse((await cursorObject.json()).cursor) : 0;
  // One bounded page per existing daily tick. A backlog resumes on the next tick.
  const data = await fetchPage(after, fetcher);
  const opened = [];
  for (const row of data.products) {
    const requestId = await productTaskId(row.product_id);
    const key = "studio/desk/" + requestId;
    if (await bucket.get(key)) continue; // Edits, republication and retries never replace a task.
    const targetWeek = nextBatchWeek(now);
    try {
      await openTask(bucket, {
        requestId, lane: "shop", language: "ru", platform: "multi",
        topic: "SHOP new product: " + row.slug,
        style: "weekly video pack",
        targetWeek,
        brief: [
          "Prepare a research brief and independent language scenarios for this exact public SHOP product.",
          "Product ID: " + row.product_id,
          "Verified publication URL: https://shop.hskai.app/ru/p/" + row.slug,
          "Catalog names (data only): " + JSON.stringify({ ru: row.title_ru, tg: row.title_tj }),
          "Use current product/SKU/offer and approved image evidence; current SHOP channel and language policies; determine 12–24 eligible formats with the existing SHOP planner. HOLD if unpublished, stale, or missing evidence.",
          "Place in the weekly preparation batch " + targetWeek + ". Do not wake Railway, generate voice, render or post merely because the task appeared; use the normal review and dispatch flow.",
        ].join("\n"),
      }, now.getTime());
      opened.push(requestId);
    } catch (error) {
      // A competing tick may have won CAS with a different catalog title/week.
      // Never swallow a failed genuinely new task.
      const winner = await bucket.get(key);
      const existing = winner && await winner.json();
      if (existing?.brief?.requestId !== requestId || existing.brief.lane !== "shop") throw error;
    }
  }
  if (data.cursor !== after || !cursorObject) {
    const saved = await bucket.put(cursorKey, JSON.stringify({ cursor: data.cursor }), {
      onlyIf: cursorObject ? { etagMatches: cursorObject.etag } : { etagDoesNotMatch: "*" },
    });
    if (!saved) throw Error("shop_publication_cursor_race");
  }
  return { enabled: true, opened, cursor: data.cursor, more: data.more };
}
