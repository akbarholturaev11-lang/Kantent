import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rendererRevision } from "./renderer-revision.mjs";
import { identities } from "./cloud/production-input.mjs";
import { bindPrivate, orderId, programOrder } from "./cloud/selection.mjs";
import { professionalBrief } from "./professional-program.mjs";
import { hash } from "./base.mjs";

test("a drawing-only fix creates a fresh visual order and packet while keeping the saved speech", (t) => {
  const dir = fs.mkdtempSync(
    path.join(os.tmpdir(), "kantent-render-revision-"),
  );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "src"));
  fs.mkdirSync(path.join(dir, "scripts/studio"), { recursive: true });
  fs.mkdirSync(path.join(dir, "content"));
  for (const file of [
    "package-lock.json",
    "remotion.config.ts",
    "content/visual-system.json",
  ])
    fs.writeFileSync(path.join(dir, file), "{}");
  const file = path.join(dir, "src/Human.tsx");
  fs.writeFileSync(file, "export const knee='old';");
  const before = rendererRevision(dir);
  fs.writeFileSync(path.join(dir, "src/Human.test.tsx"), "test-only change");
  assert.equal(
    rendererRevision(dir),
    before,
    "tests do not waste a production render",
  );
  fs.writeFileSync(file, "export const knee='corrected';");
  const after = rendererRevision(dir);
  assert.notEqual(after, before);
  const id = "expert-serial-001",
    { story, episode } = professionalBrief(id),
    job = programOrder(id);
  const variant = (revision) => ({
    ...job,
    story: bindPrivate({ ...story, rendererRevision: revision }, episode),
  });
  const a = variant(before),
    b = variant(after),
    ka = identities(a),
    kb = identities(b);
  assert.equal(ka.voiceId, kb.voiceId);
  assert.notEqual(
    ka.key,
    kb.key,
    "the old immutable packet must not be reused",
  );
  assert.notEqual(
    orderId("professional", "2027-01-04", "ru", "story:" + hash(a.story)),
    orderId("professional", "2027-01-04", "ru", "story:" + hash(b.story)),
  );
});
