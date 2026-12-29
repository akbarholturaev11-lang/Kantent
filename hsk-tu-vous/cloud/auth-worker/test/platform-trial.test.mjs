import assert from "node:assert/strict";
import test from "node:test";
import { registerResearch } from "../src/research.mjs";
import {
  draftKey,
  prepareDraft,
} from "../../../scripts/studio/research-brief.mjs";
test("studio.trial only selects fresh exact draft decisions and issues no writes", async () => {
  const args = {
    lane: "professional",
    language: "uz",
    platform: "instagram",
    accountId: "mine",
  };
  const { control, candidate } = prepareDraft(args, null);
  const decision = {
    ...args,
    control: draftKey(control),
    candidate: draftKey(candidate),
    adaptation: { action: "propose-trial", variable: "opening", matched: 3 },
  };
  const data = { asOf: new Date().toISOString(), decisions: [decision] };
  const bucket = {
    get: async (key) =>
      key === "studio/learning/channels" ? { json: async () => data } : null,
  };
  const tools = {};
  registerResearch(
    { registerTool: (key, options, fn) => (tools[key] = fn) },
    { STUDIO_DESK: "1", ARTIFACTS: bucket },
    (fn) => fn,
  );
  const read = tools["studio.trial"];
  const r = await read(args);
  assert.deepEqual(r.selected, candidate);
  assert.equal(r.publication, false);
  assert.equal((await read({ ...args, accountId: undefined })).limit, 0);
  decision.adaptation.variable = "pacing";
  assert.deepEqual((await read(args)).selected, control);
  decision.adaptation.variable = "opening";
  data.asOf = "2020-01-01T00:00:00Z";
  assert.equal((await read(args)).limit, 0);
  assert.deepEqual((await read(args)).selected, control);
});
