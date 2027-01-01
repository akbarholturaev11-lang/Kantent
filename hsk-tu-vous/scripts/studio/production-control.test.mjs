import fs from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { locate } from "./stage-plan.mjs";
import { read, root } from "./base.mjs";
import { planProduction, startProduction } from "./production-control.mjs";
import { prepare } from "./cloud/production-input.mjs";
import {
  bindPrivate,
  stageOrder,
  selectJob,
  decisionFor,
} from "./cloud/selection.mjs";
import { lanes, issueId } from "./cloud/issue.mjs";

const input = { lane: "hsk-ai", language: "ru", week: "2027-01-04" };
const data = { decisions: [] };
const action = "start-private-render";
test("planning is private and never selects a batch or interprets references", () => {
  const ids = new Set();
  for (const lane of lanes)
    for (const language of ["ru", "tg", "uz"]) {
      const plan = planProduction({ ...input, lane, language }, data);
      assert.equal(plan.id, issueId(lane, input.week, language));
      assert.equal(plan.dispatched, false);
      assert.equal(plan.publication, false);
      assert.equal(plan.maximumAdditionalCostMicros, 0);
      assert.ok(plan.shots > 0 && plan.cast.includes("panda"));
      ids.add(plan.id);
    }
  assert.equal(ids.size, 9);
  for (const bad of [
    { lane: "all" },
    { week: "2027-01-05" },
    { language: "all" },
    { storyId: "missing" },
    { storyId: "expert-active-vocabulary", lane: "professional" },
  ])
    assert.throws(() => planProduction({ ...input, ...bad }, data));
});
test("start binds a single exact plan and never retries ambiguous transport", () => {
  const { decision } = planProduction(input, data);
  const args = { ...input, action, decision };
  const calls = [];
  const send = (argv) => calls.push(argv);
  for (const bad of [
    { action: "plan" },
    { decision: "" },
    { lane: "shop" },
    { language: "uz" },
    { week: "2027-01-11" },
  ])
    assert.throws(() => startProduction({ ...args, ...bad }, send, data));
  assert.equal(calls.length, 0);
  const result = startProduction(args, send, data);
  assert.equal(result.status, "requested");
  assert.deepEqual(calls, [
    [
      "workflow",
      "run",
      "studio-factory.yml",
      "--repo",
      "akbarholturaev11-lang/Kantent",
      "--ref",
      "main",
      "-f",
      "lane=hsk-ai",
      "-f",
      "language=ru",
      "-f",
      "week=2027-01-04",
      "-f",
      "source=weekly",
      "-f",
      "decision=" + decision,
    ],
  ]);
  assert.throws(
    () =>
      startProduction(
        args,
        (argv) => {
          send(argv);
          throw Error("timeout");
        },
        data,
      ),
    /uncertain/,
  );
  assert.equal(calls.length, 2);
});
test("Linux preflight rejects a stale decision before writes and reuses immutable work", async () => {
  const { week, lane, language } = input;
  const plan = planProduction(input, data);
  const memory = new Map();
  const io = async (k, b) => {
    if (!b) return memory.get(k);
    assert.ok(k.endsWith("/script") && !memory.has(k));
    memory.set(k, b);
  };
  const run = (request) =>
    prepare(io, lane, week, new Date(week), language, request);
  await assert.rejects(run({ decision: "0".repeat(64) }), /decision changed/);
  assert.equal(memory.size, 0);
  const first = await run(plan);
  assert.equal(first.id, plan.id);
  assert.equal(memory.size, 2);
  const again = await run(plan);
  assert.equal(again.voiceId, first.voiceId);
  assert.equal(again.key, first.key);
  await assert.rejects(run({ decision: "0".repeat(64) }), /decision changed/);
  assert.equal(memory.size, 2);
});
test("a TikTok proposal changes only its own private variant, never the shared weekly master", () => {
  const d = {
    lane: input.lane,
    language: input.language,
    platform: "tiktok",
    accountId: "one",
    adaptation: { action: "propose-trial", variable: "opening" },
  };
  const evidence = {
    decisions: [
      d,
      { ...d, platform: "instagram", adaptation: { action: "keep-control" } },
    ],
  };
  const control = planProduction(input, evidence);
  assert.equal(control.scriptHash, planProduction(input, data).scriptHash);
  assert.equal(control.proposals.length, 1);
  const trial = control.proposals[0].source;
  const variant = planProduction({ ...input, trial }, evidence);
  assert.notEqual(variant.id, control.id);
  assert.notEqual(variant.scriptHash, control.scriptHash);
  assert.equal(
    variant.decision,
    decisionFor(selectJob({ ...input, source: trial }, evidence), trial),
  );
  for (const changed of [
    { decisions: [d, d] },
    { decisions: [{ ...d, accountId: "other" }] },
    { ...evidence, holds: { "hsk-ai": "hold" } },
    data,
  ])
    assert.throws(
      () => planProduction({ ...input, trial }, changed),
      /unavailable/,
    );
});
test("future coded professional orders require matching ready source, cues and animal cast", () => {
  const base = read("content/studio/speech.ru.json");
  const ep = read("content/episodes/" + base.id + ".json");
  const ready = bindPrivate({ ...base, production: true }, ep);
  const run = (s, e = ep) => stageOrder(s, e, "professional", input.week, "ru");
  assert.equal(run(ready).story.set, "stage");
  for (const bad of [
    base,
    { ...ready, privateProduction: "draft" },
    { ...ready, cast: ["human"] },
    { ...ready, language: "tg" },
    { ...ready, shots: ready.shots.toReversed() },
  ])
    assert.throws(() => run(bad));
  assert.throws(() => run(ready, { ...ep, title: "changed" }));
  const changed = { ...ep, scenes: ep.scenes.slice(1) };
  assert.throws(() => run(ready, changed));
  assert.throws(
    () => bindPrivate({ ...ready, cast: ["human"] }, ep),
    /movable artwork/,
  );
  assert.throws(() => bindPrivate({ ...ready, status: "draft" }, ep));
  assert.throws(() =>
    bindPrivate({ ...ready, shots: ready.shots.toReversed() }, ep),
  );
  assert.deepEqual(bindPrivate(ready, ep), ready);
});

test("a ready episode travels to preflight by digest only, without consuming the weekly slot", async (t) => {
  const base = read("content/studio/speech.ru.json");
  const ep = read("content/episodes/" + base.id + ".json");
  let fixture = bindPrivate({ ...base, production: true }, ep);
  const readFile = fs.readFileSync;
  t.mock.method(fs, "readFileSync", (file, ...args) =>
    String(file).endsWith("/content/studio/speech.ru.json")
      ? JSON.stringify(fixture)
      : readFile(file, ...args),
  );
  const req = { ...input, lane: "professional", storyId: base.id };
  const plan = planProduction(req);
  assert.notEqual(plan.id, issueId(req.lane, req.week, req.language));
  let sent;
  startProduction({ ...req, decision: plan.decision, action }, (argv) => {
    sent = argv;
  });
  assert.ok(!JSON.stringify(sent).includes(base.id));
  const params = Object.fromEntries(
    sent.filter((x) => x.includes("=")).map((x) => x.split("=")),
  );
  const db = new Map();
  const io = async (k, b) => (b ? db.set(k, b) : db.get(k));
  const run = () =>
    prepare(
      io,
      params.lane,
      params.week,
      new Date(params.week),
      params.language,
      params,
    );
  const first = await run();
  assert.equal(first.id, plan.id);
  assert.equal(first.job.story.id, base.id);
  assert.equal(first.job.publication, false);
  assert.equal((await run()).key, first.key);
  fixture = base;
  await assert.rejects(run(), /missing or ambiguous staged source/);
  assert.equal(db.size, 2);
});

test("stdio MCP accepts a plan, rejects a manuscript and requires an explicit decision", () => {
  const call = (id, name, args) => ({
    id,
    method: "tools/call",
    params: { name, arguments: args },
  });
  const messages = [
    {
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "studio-test", version: "1" },
      },
    },
    { method: "notifications/initialized" },
    call(2, "plan_studio_production", input),
    call(3, "plan_studio_production", {
      ...input,
      attachment: "reference.pdf",
    }),
    call(4, "start_studio_production", input),
    ...["serial", "expert"].map((programSlot, i) =>
      call(5 + i, "plan_studio_production", {
        ...input,
        lane: "professional",
        programDate: input.week,
        programSlot,
      }),
    ),
  ];
  const proc = spawnSync(process.execPath, ["scripts/mcp-server.mjs"], {
    cwd: root,
    encoding: "utf8",
    timeout: 30000,
    env: { PATH: "", HOME: process.env.HOME },
    input: messages
      .map((m) => JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n")
      .join(""),
  });
  assert.equal(proc.status, 0, proc.stderr.slice(0, 300));
  const results = new Map(
    proc.stdout
      .trim()
      .split("\n")
      .map((line) => {
        const m = JSON.parse(line);
        return [m.id, m.result];
      }),
  );
  for (const [k, id] of [
    [5, "expert-serial-001"],
    [6, "expert-practice-006"],
  ]) {
    const preview = results.get(k).structuredContent;
    assert.equal(preview.episodeId, id);
    assert.equal(preview.publication, false);
    assert.equal(preview.dispatched, false);
  }
  const plan = results.get(2).structuredContent;
  assert.equal(plan.dispatched, false);
  assert.equal(plan.publication, false);
  assert.equal(plan.id, issueId(input.lane, input.week, input.language));
  for (const k of [3, 4]) {
    assert.equal(results.get(k).isError, true);
    assert.match(results.get(k).content[0].text, /validation/i);
  }
});

test("a Chinese clause starts on its actual token in all three airport stories", () => {
  const words = [
    { text: "二号门，谢谢", startMs: 250 },
    { text: "二号门?", startMs: 710 },
  ];
  assert.equal(locate(words, "二号门", 1), 250);
  assert.equal(locate(words, "二号门", 2), 710);
  assert.throws(() => locate(words, "二号门"), /ambiguous/);
  for (const bad of ["谢谢", "二号", "门"])
    assert.throws(() => locate(words, bad), /missing/);
  for (const language of ["ru", "tg", "uz"]) {
    const story = read("content/studio/gate." + language + ".json");
    const dir = read("content/languages.json").languages[language].contentRoot;
    const ep = read(dir + "/episodes/" + story.id + ".json");
    assert.equal(bindPrivate(story, ep).privateProduction.status, "ready");
  }
});
