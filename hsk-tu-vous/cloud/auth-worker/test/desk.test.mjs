import test from "node:test";
import assert from "node:assert/strict";
import { openTask, advance, listTasks, roles } from "../src/desk.mjs";
function memory() {
  const store = new Map();
  return {
    async get(key) {
      const row = store.get(key);
      return row
        ? { etag: row.etag, json: async () => JSON.parse(row.body) }
        : null;
    },
    async put(key, body, { onlyIf } = {}) {
      const old = store.get(key);
      if (
        (onlyIf?.etagMatches && old?.etag !== onlyIf.etagMatches) ||
        (onlyIf?.etagDoesNotMatch && old)
      )
        return null;
      const record = { body, etag: crypto.randomUUID() };
      store.set(key, record);
      return record;
    },
  };
}
const brief = {
  lane: "owner",
  language: "uz",
  platform: "reels",
  topic: "Sokin bekat",
  style: "so‘zsiz teatr",
  requestId: "station",
};
const claim = { op: "claim", role: "writer", holder: "a" };
test("CAS, stale lease, saved work and custom owner handoff", async () => {
  const b = memory();
  const create = () => openTask(b, brief, 1000);
  const [a, c] = await Promise.all([create(), create()]);
  assert.deepEqual(a, c);
  await assert.rejects(openTask(b, { ...brief, topic: "changed" }));
  const update = (revision, action, time = 2000) =>
    advance(b, { requestId: brief.requestId, revision, action }, time);
  await assert.rejects(update(1, { ...claim, role: "qa" }));
  const both = await Promise.allSettled([
    update(1, claim),
    update(1, { ...claim, holder: "b" }),
  ]);
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
  const { lease } = both.find((x) => x.value).value;
  const cp = await update(2, { op: "checkpoint", lease, note: "scene 1 done" });
  assert.equal((await listTasks(b, { requestId: "station" })).lease, undefined);
  const next = await update(3, claim, cp.until);
  assert.equal(next.generation, 2);
  assert.equal(next.history[1].note, "scene 1 done");
  await assert.rejects(
    update(4, { op: "finish", lease, note: "late" }, cp.until + 1),
  );
  await update(
    4,
    { op: "block", lease: next.lease, note: "audio missing" },
    cp.until + 1,
  );
  await update(5, { op: "retry", note: "audio restored" }, cp.until + 2);
  const fresh = await update(6, claim, cp.until + 3);
  const done = await update(
    7,
    { op: "finish", lease: fresh.lease, note: "hand off" },
    cp.until + 4,
  );
  assert.equal(done.role, "director");
  assert.equal(done.publication, false);
});
test("each business walks all specialists without publication powers", async () => {
  for (const lane of ["hsk-ai", "shop", "professional"]) {
    const b = memory();
    let task = await openTask(b, { ...brief, lane });
    for (const role of roles) {
      assert.equal(task.role, role);
      task = await advance(b, {
        requestId: "station",
        revision: task.revision,
        action: { ...claim, role },
      });
      task = await advance(b, {
        requestId: "station",
        revision: task.revision,
        action: { op: "finish", note: role + " reviewed", lease: task.lease },
      });
    }
    assert.equal(task.state, "complete");
    assert.equal(task.publication, false);
  }
});
import { trustedWorkflow, renderStore } from "../src/render-store.mjs";
test("only the exact dispatched workflow can read private render inputs", async () => {
  const repository = "akbarholturaev11-lang/Kantent",
    ref = "refs/heads/feat/kantent-free-render-20261229",
    sha = "7".repeat(40);
  const job = {
    repository_id: "1409076378",
    repository,
    ref,
    workflow_ref: repository + "/.github/workflows/video-review.yml@" + ref,
    workflow_sha: sha,
    sha,
    event_name: "workflow_dispatch",
    runner_environment: "github-hosted",
  };
  assert.ok(trustedWorkflow(job, sha));
  for (const name of Object.keys(job))
    assert.equal(trustedWorkflow({ ...job, [name]: "other" }, sha), false);
  for (const path of ["0/input", "0/part-1", "learning", "9/input"])
    assert.equal(
      (
        await renderStore(
          new Request("https://worker/internal/studio/" + path),
          { ARTIFACTS: memory(), STUDIO_TRANSFER_HASH: "c".repeat(64) },
        )
      ).status,
      403,
    );
});
