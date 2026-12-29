import test from "node:test";
import assert from "node:assert/strict";
import {
  trustedQueue,
  pendingReviews,
  reviewStatus,
  renderStore,
} from "../src/render-store.mjs";
import { channels } from "../../../scripts/studio/market.mjs";

test("only the exact pinned reusable job may follow main across releases", () => {
  const pin = "2".repeat(40),
    sha = "3".repeat(40);
  const repository = "akbarholturaev11-lang/Kantent";
  const ref = "refs/heads/main";
  const job = {
    repository_id: "1409076378",
    repository,
    ref,
    sha,
    workflow_ref: repository + "/.github/workflows/studio-queue.yml@" + ref,
    workflow_sha: sha,
    job_workflow_sha: pin,
    job_workflow_ref:
      repository + "/.github/workflows/studio-private-executor.yml@" + pin,
    runner_environment: "github-hosted",
    event_name: "schedule",
  };
  for (const event_name of ["push", "schedule", "workflow_dispatch"])
    assert.ok(trustedQueue({ ...job, event_name }, pin));
  for (const key of Object.keys(job))
    assert.equal(trustedQueue({ ...job, [key]: "untrusted" }, pin), false, key);
  assert.equal(trustedQueue(job, sha), false);
  assert.equal(trustedQueue(job, undefined), false);
  assert.equal(
    trustedQueue({ ...job, event_name: "pull_request_target" }, pin),
    false,
  );
});

test("scan skips verified work, resumes partials and only returns numbers to the runner", async () => {
  const pin = "a".repeat(40),
    input = "b".repeat(64),
    sha256 = "c".repeat(64);
  const base = "studio/render/" + pin + "/";
  const data = new Map();
  const bucket = {
    head: async (key) =>
      data.has(key) ? { customMetadata: { sha256: data.get(key) } } : null,
    get: async (key) =>
      data.has(key) ? { json: async () => data.get(key) } : null,
  };
  const scan = () =>
    pendingReviews(bucket, pin, new Date("2026-12-29T03:23:00Z"));
  const empty = await scan();
  assert.deepEqual(
    empty.channels,
    channels.map((c) => c.channel),
  );
  assert.deepEqual(empty.slots, []);
  data.set("studio/market/current", {
    at: "2026-12-29T02:17:00Z",
    report: channels.map((c) => ({ ...c, observed: 15 })),
  });
  data.set(base + "0/input", input);
  data.set(base + "9/input", input);
  data.set(base + "9/" + input + "/part-0", sha256);
  data.set(base + "0/" + input + "/master", sha256);
  data.set(base + "0/" + input + "/receipt", { input, sha256 });
  assert.deepEqual(await scan(), {
    slots: [9],
    completed: 1,
    channels: [],
    blocked: [],
  });
  data.set(base + "0/input", "d".repeat(64));
  assert.deepEqual((await scan()).slots, [0, 9]);
  data.set(base + "0/input", input);
  data.delete(base + "0/" + input + "/master");
  assert.deepEqual(await scan(), {
    slots: [9],
    completed: 0,
    channels: [],
    blocked: [0],
  });
  assert.equal((await reviewStatus(bucket, pin, 0)).reason, "review-integrity");
  data.set(base + "1/input", "bad");
  data.set(base + "2/input", input);
  data.set(base + "3/input", input);
  const get = bucket.get;
  bucket.get = async (key) => {
    if (key.includes("/2/")) throw new SyntaxError("malformed");
    if (key.includes("/3/") || key.includes("market"))
      throw Error("unavailable");
    return get(key);
  };
  assert.deepEqual(await scan(), {
    slots: [9],
    completed: 0,
    channels: [],
    blocked: [0, 1, 2, 3],
  });
  assert.equal((await reviewStatus(bucket, pin, 2)).reason, "invalid-receipt");
  assert.equal(
    (await reviewStatus(bucket, pin, 3)).reason,
    "storage-unavailable",
  );
  bucket.head = async () => {
    throw Error("offline");
  };
  await assert.rejects(scan, /unavailable/);
});

test("no public access to queue, market or learning", async () => {
  for (const path of ["pending", "market", "learning"]) {
    const response = await renderStore(
      new Request("https://worker/internal/studio/" + path),
      {
        ARTIFACTS: {},
        STUDIO_TRANSFER_HASH: "d".repeat(64),
      },
    );
    assert.equal(response.status, 403);
  }
});

import { trustedLearning } from "../src/render-store.mjs";
test("feedback issuer accepts only this main workflow and no private runner", () => {
  const repository = "akbarholturaev11-lang/Kantent",
    ref = "refs/heads/main",
    sha = "1".repeat(40);
  const claim = {
    repository,
    ref,
    repository_id: "1409076378",
    workflow_ref: repository + "/.github/workflows/studio-feedback.yml@" + ref,
    sha,
    workflow_sha: sha,
    runner_environment: "github-hosted",
    event_name: "schedule",
  };
  assert.ok(trustedLearning(claim));
  assert.ok(trustedLearning({ ...claim, event_name: "workflow_dispatch" }));
  for (const key of [...Object.keys(claim), "job_workflow_ref"])
    assert.equal(trustedLearning({ ...claim, [key]: "other" }), false);
  assert.equal(trustedQueue(claim, sha), false);
});
