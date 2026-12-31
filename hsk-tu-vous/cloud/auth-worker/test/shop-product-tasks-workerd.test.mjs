import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

const feed = "https://shop.hskai.app/api/v1/catalog/publication-feed?after=0";
const source = `
import { syncShopProductTasks } from "./src/shop-product-tasks.mjs";
export default {
  async scheduled(event, env) {
    await syncShopProductTasks(env, new Date(event.scheduledTime));
  },
  async fetch(request, env) {
    const rows = (await env.ARTIFACTS.list()).objects;
    const data = {};
    for (const row of rows) data[row.key] = await (await env.ARTIFACTS.get(row.key)).json();
    return Response.json(data);
  },
};`;
const row = {
  seq: 1, product_id: "prd_ProductA", slug: "synthetic-notebook",
  title_ru: "Прописи", title_tj: "Дафтар",
};

async function fixture(t, status = 200) {
  const bundle = await build({
    stdin: { contents: source, resolveDir: process.cwd() },
    bundle: true, format: "esm", platform: "browser", write: false,
  });
  const calls = [];
  const mf = new Miniflare({ workers: [{
    config: {
      name: "shop-product-scheduled-local",
      compatibilityDate: "2026-12-17",
      compatibilityFlags: ["nodejs_compat"],
      manifest: {
        mainModule: "worker.mjs", modulesRoot: process.cwd(),
        modules: { "worker.mjs": { type: "esm", contents: bundle.outputFiles[0].text } },
      },
      env: {
        ARTIFACTS: { type: "r2" },
        STUDIO_DESK: { type: "text", value: "1" },
        STUDIO_SHOP_TASKS: { type: "text", value: "1" },
      },
    },
    dev: { outboundService: { type: "fetcher", handler: async request => {
      calls.push(request.url);
      assert.equal(request.url, feed, "a redirect must not be followed");
      assert.equal(request.method, "GET");
      if (status !== 200) return new Response(null, { status, headers: { location: "https://outside.invalid/redirect" } });
      return Response.json({ version: 1, products: [row], cursor: 1, more: false });
    } } },
  }] });
  t.after(() => mf.dispose());
  return { mf, calls };
}

const tick = async mf => (await mf.getWorker()).scheduled({ cron: "17 2 * * *", scheduledTime: new Date("2026-12-31T02:17:00Z") });

test("native workerd scheduled poll stores one task without redirect:error compatibility support", async t => {
  const { mf, calls } = await fixture(t);
  const response = await tick(mf);
  assert.equal(response.outcome, "ok");
  const state = await (await mf.dispatchFetch("http://localhost/state")).json();
  assert.equal(calls.length, 1);
  const taskKeys = Object.keys(state).filter(key => key.startsWith("studio/desk/shop-product-"));
  assert.equal(taskKeys.length, 1);
  assert.equal(state[taskKeys[0]].brief.targetWeek, "2027-01-04");
  assert.equal(state[taskKeys[0]].role, "research");
  assert.equal(state[taskKeys[0]].publication, false);
  assert.deepEqual(state["studio/shop-product-feed/cursor.json"], { cursor: 1 });
});

test("native workerd rejects redirects without fetching their target or advancing storage", async t => {
  for (const status of [301, 302, 303, 307, 308]) {
    await t.test(String(status), async t => {
      const { mf, calls } = await fixture(t, status);
      const response = await tick(mf);
      assert.equal(response.outcome, "exception");
      assert.deepEqual(calls, [feed]);
      assert.deepEqual(await (await mf.dispatchFetch("http://localhost/state")).json(), {});
    });
  }
});
