import { registerResearch } from "../src/research.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { syncShopProductTasks, productTaskId, nextBatchWeek } from "../src/shop-product-tasks.mjs";
import { listTasks, advance } from "../src/desk.mjs";

const NOW = new Date("2026-12-30T02:17:00Z");
const row = (seq, suffix = "ProductA") => ({
  seq, product_id: "prd_" + suffix, slug: "notebook-" + suffix.toLowerCase(),
  title_ru: "Прописи", title_tj: "Дафтар",
});
function memory() {
  const store = new Map();
  return {
    store,
    async get(key) {
      const v = store.get(key);
      return v ? { etag: v.etag, json: async () => JSON.parse(v.body) } : null;
    },
    async put(key, body, { onlyIf } = {}) {
      const v = store.get(key);
      if ((onlyIf?.etagMatches && v?.etag !== onlyIf.etagMatches) ||
        (onlyIf?.etagDoesNotMatch && v)) return null;
      const newValue = { body, etag: crypto.randomUUID() };
      store.set(key, newValue);
      return newValue;
    },
  };
}
const enable = ARTIFACTS => ({ ARTIFACTS, STUDIO_DESK: "1", STUDIO_SHOP_TASKS: "1" });
const result = (records, cursor, more = false) => Response.json({ version: 1, products: records, cursor, more });

test("one visible specialist task for one new public product, weekly batch, no publication authority", async () => {
  const b = memory(), env = enable(b), p = row(1);
  assert.equal(nextBatchWeek(NOW), "2027-01-04");
  let calls = 0;
  const first = await syncShopProductTasks(env, NOW, async url => {
    calls++;
    assert.equal(url, "https://shop.hskai.app/api/v1/catalog/publication-feed?after=0");
    return result([p], 1);
  });
  const id = await productTaskId(p.product_id);
  assert.deepEqual(first.opened, [id]);
  const task = await listTasks(b, { requestId: id });
  assert.equal(task.role, "research");
  assert.equal(task.brief.targetWeek, "2027-01-04");
  assert.equal(task.publication, false);
  assert.match(task.brief.brief, /weekly preparation batch/);
  assert.equal(calls, 1);
  const claimed = await advance(b, { requestId: id, revision: task.revision, action: { op: "claim", holder: "agent", role: "research" } }, NOW.getTime());
  const cp = await advance(b, { requestId: id, revision: claimed.revision, action: { op: "checkpoint", lease: claimed.lease, note: "source verified" } }, NOW.getTime());
  const again = await syncShopProductTasks(env, NOW, async url => {
    assert.match(url, /after=1$/);
    return result([{ ...p, seq: 2, title_ru: "Updated" }], 2);
  });
  assert.deepEqual(again.opened, []);
  const unchanged = await listTasks(b, { requestId: id });
  assert.equal(unchanged.revision, cp.revision);
  assert.equal(unchanged.history.at(-1).note, "source verified");
});
test("no network or task when disabled, malformed feed never advances", async () => {
  const b = memory();
  const noNetwork = () => assert.fail("network invoked");
  assert.equal((await syncShopProductTasks({ ARTIFACTS: b }, NOW, noNetwork)).enabled, false);
  await assert.rejects(syncShopProductTasks(enable(b), NOW, async () => result([row(1)], 99)), /cursor/);
  await assert.rejects(syncShopProductTasks(enable(b), NOW, async () => new Response(null,{status:503})), /unavailable/);
  assert.equal(b.store.size, 0);
});
test("cursor resumes full page, partial write retry preserves original task and opens missing one", async () => {
  const b = memory(), env = enable(b);
  const records = Array.from({ length: 20 }, (_, i) => row(i + 1, "Product" + i));
  const originalPut = b.put;
  const interruptedId = await productTaskId(records[1].product_id);
  b.put = async (key, ...args) => {
    if (key === "studio/desk/" + interruptedId) throw Error("interrupted");
    return originalPut(key, ...args);
  };
  await assert.rejects(syncShopProductTasks(env, NOW, async () => result(records, 20, true)), /interrupted/);
  const firstId = await productTaskId(records[0].product_id);
  const original = await listTasks(b, { requestId: firstId });
  b.put = originalPut;
  const after = await syncShopProductTasks(env, NOW, async url => {
    assert.match(url, /after=0$/);
    return result(records, 20, true);
  });
  assert.equal(after.opened.length, 19);
  assert.equal(after.more, true);
  assert.deepEqual(await listTasks(b, { requestId: firstId }), original);
  const last = await syncShopProductTasks(env, NOW, async url => {
    assert.match(url, /after=20$/);
    return result([row(21,"LastProduct")], 21);
  });
  assert.equal(last.opened.length, 1);
});
test("concurrent poll produces one task and preserves cursor", async () => {
  const b = memory(), env = enable(b);
  const same = () => syncShopProductTasks(env, NOW, async () => result([row(1)], 1));
  await Promise.allSettled([same(), same()]);
  assert.equal([...b.store.keys()].filter(k => k.startsWith("studio/desk/")).length, 1);
  const next = await syncShopProductTasks(env, NOW, async url => {
    assert.match(url, /after=1$/);
    return result([], 1);
  });
  assert.equal(next.opened.length, 0);
});

test("SHOP recovery is preparation-only and cannot select a URL, cursor or date", async t => {
  const b = memory(), env = enable(b);
  const registry = new Map();
  const mcp = { registerTool: (name, spec, call) => registry.set(name, {spec, call}) };
  registerResearch(mcp, env, f => f);
  assert.equal(registry.has("studio.collect"), false);
  let grants = 0;
  registerResearch(mcp, env, f => f, f => args => { grants++; return f(args); });
  const { spec, call } = registry.get("studio.collect");
  const schema = spec.inputSchema;
  assert.deepEqual(schema.parse({}), {});
  const args = { target: "shop-products" };
  for (const bad of [{ cursor: 9 }, { url: "https://invalid" }, { now: 0 }, { target: "all" }])
    assert.equal(schema.safeParse({ ...args, ...bad }).success, false);
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    urls.push(url);
    assert.equal(opts.redirect, "manual");
    return result(urls.length === 1 ? [row(1)] : [], 1);
  });
  const first = await call(schema.parse(args));
  assert.equal(first.opened.length, 1);
  assert.equal(first.cursor, 1);
  assert.equal((await listTasks(b, { requestId: first.opened[0] })).role, "research");
  assert.deepEqual((await call(args)).opened, []);
  assert.equal(grants, 2);
  assert.deepEqual(urls, [0, 1].map(n => "https://shop.hskai.app/api/v1/catalog/publication-feed?after=" + n));
  assert.equal(b.store.size, 2);
});
