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

import { renderHandoff } from "../src/desk.mjs";
import { orderReview } from "../src/weekly-reviews.mjs";
import { read, hash } from "../../../scripts/studio/base.mjs";
import {
  bindPrivate,
  orderId,
  stageOrder,
} from "../../../scripts/studio/cloud/selection.mjs";
import {
  approvedOrders,
  processHandoff,
} from "../../../scripts/studio/cloud/desk-orders.mjs";
import { identities } from "../../../scripts/studio/cloud/production-input.mjs";
test("scheduled desk: require both approvals, fence an expired runner, recover a single exact receipt into QA", async () => {
  const b = memory();
  const requestId = "order-1",
    week = "2027-01-04",
    lane = "professional",
    language = "ru";
  const base = read("content/studio/speech.ru.json");
  const ep = read("content/episodes/" + base.id + ".json");
  const story = bindPrivate(
    { ...base, production: true, delivery: { requestId, week } },
    ep,
  );
  const job = {
    ...stageOrder(story, ep, lane, week, language),
    selection: "story:" + hash(story),
  };
  const { profile, key } = identities(job);
  job.profileId = profile.profileId;
  const [item] = approvedOrders([story], week, () => ep);
  assert.equal(approvedOrders([base], week, () => ep).length, 0);
  assert.equal(approvedOrders([story], "2027-01-11", () => ep).length, 0);
  assert.throws(() => approvedOrders([story, story], week, () => ep));
  assert.throws(() =>
    approvedOrders([{ ...story, id: "../no" }], week, () => ep),
  );
  assert.throws(() =>
    approvedOrders([story], week, () => ({ ...ep, title: "edited" })),
  );
  assert.ok(!JSON.stringify(item).includes(story.id));
  let task = await openTask(b, {
    ...brief,
    lane,
    language,
    targetWeek: week,
    requestId,
  });
  const update = async (action) =>
    (task = await advance(b, { requestId, revision: task.revision, action }));
  const claim = () =>
    update({ op: "claim", role: task.role, holder: "author" });
  const queue = () =>
    update({
      op: "queue-render",
      source: item.source,
      decision: item.decision,
      lease: task.lease,
      note: "approved for private review",
    });
  for (const role of ["research", "writer"]) {
    await claim();
    await assert.rejects(queue());
    await update({ op: "finish", lease: task.lease, note: "ready" });
  }
  let now = Date.now();
  const rpc = (runner) => (id, op, decision) =>
    renderHandoff(b, id, op, decision, runner, now);
  const a = rpc("gh-101-1"),
    c = rpc("gh-102-1");
  assert.equal(await processHandoff("claim", item, a), false);
  await claim();
  await queue();
  assert.equal(task.role, "render");
  await assert.rejects(claim());
  assert.equal(
    await processHandoff("claim", { ...item, decision: "f".repeat(64) }, a),
    false,
  );
  assert.equal(await processHandoff("claim", item, a), true);
  assert.equal(await processHandoff("claim", item, c), false);
  await assert.rejects(processHandoff("finish", item, a));
  now += 46 * 60000;
  assert.equal(await processHandoff("claim", item, c), true);
  await assert.rejects(processHandoff("block", item, a));
  const prefix = "studio/factory/v1/" + lane + "/";
  const digest = "b".repeat(64),
    master = "a".repeat(64);
  const evidence = new Map([
    [prefix + key + "/packet", digest],
    [prefix + digest + "/master", master],
  ]);
  b.head = async (k) =>
    evidence.has(k) ? { customMetadata: { sha256: evidence.get(k) } } : null;
  await b.put(
    prefix + orderId(lane, week, language, item.source) + "/script",
    JSON.stringify(job),
  );
  assert.equal((await orderReview(b, item)).status, "rendering");
  assert.equal(
    (await orderReview(b, { ...item, decision: "0".repeat(64) })).status,
    "decision-changed",
  );
  await b.put(
    prefix + digest + "/receipt",
    JSON.stringify({
      input: digest,
      sha256: master,
      frames: 300,
      parts: story.shots.length,
      run: "102",
    }),
  );
  assert.equal(await processHandoff("finish", item, c), true);
  const final = await listTasks(b, { requestId });
  assert.equal(final.role, "qa");
  assert.equal(final.publication, false);
  assert.ok(final.history.at(-1).note.includes(master));
  assert.equal(await processHandoff("claim", item, c), false);
  assert.equal(final.generation, 5);
});

test("one interrupted run can resume and the inactive order can be returned", async () => {
  const b = memory(),
    requestId = "desk-retry",
    lane = "professional",
    language = "ru",
    week = "2027-01-04";
  const { source, decision } = {
    source: "story:" + "a".repeat(64),
    decision: "f".repeat(64),
  };
  const key = "studio/desk/" + requestId;
  const run = (op, attempt) =>
    renderHandoff(b, requestId, op, decision, "gh-11-" + attempt);
  await b.put(
    key,
    JSON.stringify({
      revision: 1,
      generation: 0,
      state: "ready",
      role: "render",
      history: [],
      renderOrder: { decision, source, lane, language, week },
    }),
  );
  const get = () => listTasks(b, { requestId });
  const unqueue = async () =>
    advance(b, {
      requestId,
      revision: (await get()).revision,
      action: { op: "return-to-director", note: "source changed" },
    });
  assert.ok((await run("claim", 1)).accepted);
  await assert.rejects(unqueue());
  await run("block", 1);
  assert.equal((await get()).state, "ready");
  await run("claim", 2);
  await run("block", 2);
  assert.equal((await get()).state, "blocked");
  assert.equal((await run("claim", 3)).accepted, false);
  assert.equal((await unqueue()).role, "director");
  assert.equal((await get()).renderOrder, undefined);
});

test("Task 3.4: structured role ledger tracks holder, deadline, outputDigest, cost, error, stageStatus, nextAction, and returns missing creative work to author while preserving owner topic and style", async () => {
  const b = memory();
  const customBrief = {
    lane: "owner",
    language: "uz",
    platform: "instagram",
    topic: "Tungi bekatdagi choyxona",
    style: "tumanli akvarel multfilm",
    brief: "Maxsus uslubdagi sahna",
    requestId: "owner-custom-34",
  };
  let task = await openTask(b, customBrief, 1000);
  assert.equal(task.role, "writer");
  assert.equal(task.stageStatus, "working");
  assert.equal(task.nextAction, "claim-writer");
  const update = async (action, now = 2000) =>
    (task = await advance(
      b,
      { requestId: customBrief.requestId, revision: task.revision, action },
      now,
    ));

  // Writer claims and hands draft to director with digest and $0 cost.
  await update({ op: "claim", role: "writer", holder: "writer-uz" }, 2000);
  assert.equal(task.holder, "writer-uz");
  assert.ok(task.until > 2000);
  const draftSha = "1".repeat(64);
  await update(
    {
      op: "finish",
      lease: task.lease,
      note: "draft ready",
      outputDigest: draftSha,
      costUsd: 0,
      stageStatus: "working",
      nextAction: "director-plan-shots",
    },
    3000,
  );
  assert.equal(task.role, "director");
  assert.equal(task.roleLedger.writer.outputDigest, draftSha);
  assert.equal(task.roleLedger.writer.costUsd, 0);

  // Director finds missing creative props/shots and returns to author.
  await update({ op: "claim", role: "director", holder: "director-1" }, 4000);
  await update(
    {
      op: "return-to-author",
      lease: task.lease,
      note: "custom watercolor tea prop and shot 3 cause/effect missing",
      missingCreative: ["custom prop: choynak", "shot 3 cause/effect"],
      error: "unsupported-custom-prop",
    },
    5000,
  );
  assert.equal(task.role, "writer");
  assert.equal(task.state, "ready");
  assert.equal(task.stageStatus, "blocked");
  assert.equal(task.nextAction, "author-complete-missing-creative");
  assert.equal(task.error, "unsupported-custom-prop");
  assert.deepEqual(task.roleLedger.director.missingCreative, [
    "custom prop: choynak",
    "shot 3 cause/effect",
  ]);
  // Custom owner topic and style remain intact across return-to-author.
  assert.equal(task.brief.topic, customBrief.topic);
  assert.equal(task.brief.style, customBrief.style);

  // Writer cannot call return-to-author on itself; invalid cost/digest rejected.
  await update({ op: "claim", role: "writer", holder: "writer-uz" }, 6000);
  await assert.rejects(
    update(
      {
        op: "return-to-author",
        lease: task.lease,
        note: "invalid self-return",
        missingCreative: ["x"],
      },
      6100,
    ),
  );
  await assert.rejects(
    update(
      {
        op: "finish",
        lease: task.lease,
        note: "bad cost",
        costUsd: -1,
      },
      6200,
    ),
  );

  // Writer completes revised creative draft (unknown cost stays null), director finishes, render hands to QA.
  const revisedSha = "2".repeat(64);
  await update(
    {
      op: "finish",
      lease: task.lease,
      note: "added missing creative details",
      outputDigest: revisedSha,
      costUsd: null,
      nextAction: "director-recheck",
    },
    7000,
  );
  assert.equal(task.role, "director");
  assert.equal(task.roleLedger.writer.outputDigest, revisedSha);
  assert.equal(task.roleLedger.writer.costUsd, null);
  assert.equal(task.brief.topic, customBrief.topic);
  assert.equal(task.brief.style, customBrief.style);

  // Verify studio.tasks list view exposes accountability fields.
  const listed = await listTasks(b, { requestId: customBrief.requestId });
  assert.equal(listed.stageStatus, "working");
  assert.equal(listed.nextAction, "director-recheck");
  assert.equal(listed.publication, false);
});
