import test from "node:test";
import assert from "node:assert/strict";
import {
  trustedFactory,
  trustedLearning,
  factoryStore,
} from "../src/render-store.mjs";
const sha = "f".repeat(40),
  digest = "a".repeat(64);
test("factory identity is separate from analytics, PRs and untrusted reusable jobs", () => {
  const repository = "akbarholturaev11-lang/Kantent",
    ref = "refs/heads/main";
  const claims = {
    repository,
    repository_id: "1409076378",
    ref,
    sha,
    workflow_sha: sha,
    workflow_ref: repository + "/.github/workflows/studio-factory.yml@" + ref,
    event_name: "schedule",
    runner_environment: "github-hosted",
  };
  assert.ok(trustedFactory(claims));
  assert.ok(!trustedLearning(claims));
  for (const key of [...Object.keys(claims), "job_workflow_ref"])
    assert.equal(trustedFactory({ ...claims, [key]: "other" }), false);
});
test("exclusive speech reservation, immutable result, no owner writes or false final receipt", async () => {
  const stored = new Map();
  const bucket = {
    put: async (k, b, o) => {
      assert.equal(o.onlyIf.etagDoesNotMatch, "*");
      if (stored.has(k)) return null;
      stored.set(k, o);
      return o;
    },
    head: async (k) => stored.get(k),
  };
  const put = async (file, data = "test", owner = false) =>
    (
      await factoryStore(
        new Request(
          "https://worker/internal/studio/factory/shop/" + digest + "/" + file,
          {
            method: "PUT",
            body: data,
            headers: {
              "x-sha256": digest,
              "content-length": String(data.length),
            },
          },
        ),
        bucket,
        "prefix",
        owner,
        sha,
      )
    ).status;
  assert.equal(await put("input"), 403);
  assert.equal(await put("claim", "test", true), 403);
  assert.equal(await put("claim"), 204);
  assert.equal(await put("claim"), 409);
  const receipt = JSON.stringify({
    sha,
    sha256: digest,
    audio: digest,
    input: digest,
  });
  assert.equal(await put("receipt", receipt), 409);
  assert.equal(await put("master"), 204);
  assert.equal(await put("receipt", receipt), 204);
  assert.equal(await put("receipt", receipt), 204);
  assert.ok(
    [...stored.keys()].every((k) => k.startsWith("studio/factory/v1/shop/")),
  );
});

import { weeklyReviews } from "../src/weekly-reviews.mjs";
import {
  issueKey,
  speechKey,
  packetKey,
} from "../../../scripts/studio/cloud/keys.mjs";
import { createHash } from "node:crypto";

test("weekly readback verifies each master independently across UTC week boundaries", async () => {
  const hash = (key) =>
    createHash("sha256").update(JSON.stringify(key)).digest("hex");
  const week = "2026-12-28",
    lane = "shop",
    base = "studio/factory/v1/shop/";
  const job = {
    week,
    profileId: "test",
    publication: false,
    narration: "слово",
    story: { direction: lane, language: "ru", scriptHash: hash("слово") },
  };
  const speech = hash(speechKey(job, job.profileId));
  const values = new Map();
  const bucket = {
    get: async (k) => values.get(k),
    head: async (k) => values.get(k),
  };
  const status = async (date = "2027-01-03T23:59:59Z") =>
    (await weeklyReviews(bucket, date)).map((x) => x.status);
  values.set(base + hash(issueKey(lane, week)) + "/script", {
    json: async () => job,
  });
  assert.deepEqual(await status(), ["waiting", "script", "waiting"]);
  values.set(base + speech + "/claim", {});
  assert.equal((await status())[1], "voice-requested");
  values.set(base + hash(packetKey(job, speech)) + "/packet", {
    customMetadata: { sha256: digest },
  });
  assert.equal((await status())[1], "rendering");
  values.set(base + digest + "/receipt", {
    json: async () => ({
      input: digest,
      sha256: digest,
      frames: 300,
      parts: 2,
    }),
  });
  values.set(base + digest + "/master", {
    customMetadata: { sha256: "broken" },
  });
  assert.equal((await status())[1], "invalid-master");
  values.set(base + digest + "/master", { customMetadata: { sha256: digest } });
  assert.deepEqual(await status(), ["waiting", "technical-review", "waiting"]);
  assert.deepEqual(
    await status("2027-01-04T00:00:00Z"),
    Array(3).fill("waiting"),
  );
  for (const language of ["tg", "uz"]) {
    const other = async () => (await weeklyReviews(bucket, week, language))[1];
    assert.equal((await other()).status, "waiting");
    const local = structuredClone(job);
    values.set(base + hash(issueKey(lane, week, language)) + "/script", {
      json: async () => local,
    });
    assert.equal((await other()).status, "invalid-script");
    local.story.language = language;
    assert.equal((await other()).status, "voice-requested");
    assert.equal((await other()).language, language);
  }
  job.narration = "changed";
  assert.equal((await status())[1], "invalid-script");
});
