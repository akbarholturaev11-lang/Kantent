import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rendererRevision } from "./renderer-revision.mjs";
import { identities } from "./cloud/production-input.mjs";
import { bindPrivate, orderId, selectJob } from "./cloud/selection.mjs";
import { professionalBrief } from "./professional-program.mjs";
import { hash, sha } from "./base.mjs";
import { direct } from "./director.mjs";
import { verifyMaster } from "./cloud/receipt.mjs";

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
    job = selectJob({
      lane: "professional",
      language: "ru",
      week: "2027-01-04",
      source: "story:" + hash(bindPrivate(story, episode)),
    });
  const variant = (revision) => ({
    ...job,
    story: bindPrivate({ ...story, rendererRevision: revision }, episode),
  });
  const a = variant(before),
    b = variant(after),
    ka = identities(a),
    kb = identities(b);
  assert.equal(ka.voiceId, kb.voiceId);
  assert.ok(a.story.speechTurns?.length >= 5);
  assert.notEqual(
    ka.voiceId,
    "e0710e87cdc0ffdc49596ced639d8acd136a444ecd71a7ed1ab168796b838e57",
    "multi-speaker serial speech must never collide with the retired single-voice recording",
  );
  // Exercise the actual serializable Factory plan, not only its lookup key.
  const words = job.narration
    .split(/\s+/u)
    .map((text, i) => ({ text, startMs: i * 240, endMs: (i + 1) * 240 }));
  const take = {
    narration: job.narration,
    words,
    audioDurationMs: words.length * 240,
    liveEvents: { fps: 30 },
  };
  const pa = direct(a.story, take),
    pb = direct(b.story, take);
  assert.equal(pa.rendererRevision, before);
  assert.equal(pb.rendererRevision, after);
  const media = Buffer.from("synthetic master"),
    packet = (p) => Buffer.from(JSON.stringify({ plan: p }));
  const receipt = (p) =>
    Buffer.from(
      JSON.stringify({
        input: sha(packet(p)),
        sha256: sha(media),
        frames: p.frames,
        parts: p.track.length,
      }),
    );
  assert.doesNotThrow(() => verifyMaster(packet(pb), receipt(pb), media, b));
  assert.throws(
    () => verifyMaster(packet(pa), receipt(pa), media, b),
    /wrong storyboard/,
    "a self-consistent old packet is not proof of the new drawing source",
  );
  assert.notEqual(
    hash({ plan: pa, mix: "synthetic", asset: null }),
    hash({ plan: pb, mix: "synthetic", asset: null }),
    "remote receipt and part prefixes must change with the actual renderer code",
  );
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
