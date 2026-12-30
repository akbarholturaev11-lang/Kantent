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
