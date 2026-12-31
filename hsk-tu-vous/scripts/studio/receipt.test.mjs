import test from "node:test";
import assert from "node:assert/strict";
import { sha, hash } from "./base.mjs";
import { issue } from "./cloud/issue.mjs";
import { decisionFor, orderId } from "./cloud/selection.mjs";
import { identities } from "./cloud/production-input.mjs";
import { inspectProduction, verifyMaster } from "./cloud/receipt.mjs";
import { verifyOnLinux } from "./production-control.mjs";
const lane = "professional",
  language = "tg",
  week = "2026-12-28",
  source = "weekly";
const job = issue(lane, week, { decisions: [] }, language);
const decision = decisionFor(job, source);
const req = { lane, week, language, source, decision };
const id = orderId(lane, week, language, source);
const { key, voiceId } = identities(job);
const json = (x) => Buffer.from(JSON.stringify(x));

test("a read-only query returns the latest checkpoint and holds an uncertain speech claim", async () => {
  const db = new Map();
  const check = async (status, next) => {
    const result = await inspectProduction(async (k, body) => {
      assert.equal(body, undefined);
      return db.get(k);
    }, req);
    assert.equal(result.status, status);
    assert.equal(result.next, next);
    assert.equal(result.publication, false);
    assert.ok(!JSON.stringify(result).includes(job.narration));
  };
  await check("waiting", "check-dispatch");
  db.set(id + "/script", json(job));
  await check("script", "check-voice-job");
  db.set(voiceId + "/claim", json({}));
  await check("voice-requested", "reconcile-before-retry");
  db.set(voiceId + "/voice", Buffer.from("test"));
  await check("recorded", "verify-speech");
  db.set(voiceId + "/words", json({}));
  await check("measured", "resume-direction");
  db.set(key + "/packet", json({}));
  await check("rendering", "check-run-before-resume");
  await assert.rejects(
    inspectProduction(async (k) => db.get(k), {
      ...req,
      decision: "0".repeat(64),
    }),
    /decision mismatch/,
  );
  db.set(id + "/script", json({ ...job, publication: true }));
  await assert.rejects(
    inspectProduction(async (k) => db.get(k), req),
    /script mismatch/,
  );
});

test("recovery binds bytes, route, script, frame continuity, cast and measured words", async () => {
  const master = Buffer.from("isolated bytes");
  const story = { ...job.story, scriptHash: hash("test"), shots: [{}] };
  const fixture = { ...job, story, narration: "test" };
  const plan = {
    id: story.id,
    direction: lane,
    language,
    cast: story.cast,
    scriptHash: story.scriptHash,
    frames: 30,
    fps: 30,
    track: [
      { from: 0, to: 30, words: [{ text: "test", startMs: 1, endMs: 220 }] },
    ],
  };
  const packet = json({ plan });
  const row = { input: sha(packet), sha256: sha(master), frames: 30, parts: 1 };
  assert.deepEqual(verifyMaster(packet, json(row), master, fixture), row);
  for (const change of [
    { language: "uz" },
    { cast: ["crane"] },
    { scriptHash: "different" },
    { track: [{ ...plan.track[0], from: 1 }] },
    { track: [{ ...plan.track[0], words: [] }] },
  ]) {
    const other = json({ plan: { ...plan, ...change } });
    assert.throws(() =>
      verifyMaster(other, json({ ...row, input: sha(other) }), master, fixture),
    );
  }
  assert.throws(() =>
    verifyMaster(packet, json(row), Buffer.from("different"), fixture),
  );
  assert.throws(() =>
    verifyMaster(packet, json({ ...row, parts: 2 }), master, fixture),
  );
});

test("Linux verification accepts only an exact order and cannot fall back to a production dispatch", () => {
  const calls = [];
  const send = (a) => calls.push(a);
  const action = "verify-existing-on-linux";
  for (const bad of [
    { lane: "all" },
    { language: "all" },
    { action: "start-private-render" },
    { decision: "" },
    { source: "../bad" },
  ])
    assert.throws(() => verifyOnLinux({ ...req, action, ...bad }, send));
  assert.equal(calls.length, 0);
  const response = verifyOnLinux({ ...req, action }, send);
  assert.equal(response.status, "verification-requested");
  assert.equal(response.publication, false);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes("verify_existing=true"));
  assert.ok(calls[0].includes("decision=" + decision));
  assert.ok(!calls[0].join(" ").includes(job.narration));
});
