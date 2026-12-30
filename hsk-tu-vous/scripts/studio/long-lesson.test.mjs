import assert from "node:assert/strict";
import test from "node:test";
import { recordLesson, joinPlans } from "./cloud/long-input.mjs";
import { longLesson, longId } from "./cloud/long-story.mjs";
import { issueId } from "./cloud/issue.mjs";
import { identities } from "./cloud/production-input.mjs";
import { locate } from "./stage-plan.mjs";
const week = "2026-12-28";
test("lesson resumes twelve independent sources without touching the weekly slot", async () => {
  const data = new Map();
  const io = async (k, b) => (b ? data.set(k, b) : data.get(k));
  const job = longLesson(week);
  assert.notEqual(longId(week), issueId("hsk-ai", week, "uz"));
  let calls = 0;
  await recordLesson(io, week, async (p, text, claim) => {
    await claim("test");
    calls++;
    return Buffer.from(text);
  });
  await recordLesson(io, week, () => assert.fail("duplicate voice"));
  assert.equal(calls, 12);
  for (const c of job.chapters) {
    const tokens = c.narration
      .split(" ")
      .map((text, startMs) => ({ text, startMs }));
    let i = 0;
    for (const [j, s] of c.story.shots.entries()) {
      assert.equal(locate(tokens, s.cue, s.occurrence), i);
      i += c.parts[j].split(" ").length;
    }
  }
  data.delete(identities(job.chapters[2]).voiceId + "/voice");
  await assert.rejects(
    recordLesson(io, week, () => assert.fail()),
    /reconciliation/,
  );
});
test("every chapter shifts by the total frame count with no rounded offset drift", () => {
  const job = longLesson(week, false);
  const plans = job.chapters.map((c) => ({
    ...c.story,
    frames: 481,
    fps: 30,
    track: [
      {
        id: "0",
        from: 0,
        to: 481,
        at: 0,
        review: [0],
        pages: [{ from: 0, to: 10 }],
        words: [{ frame: 1, startMs: 40, endMs: 290 }],
      },
    ],
  }));
  const plan = joinPlans(job, plans);
  assert.equal(plan.frames, 2886);
  assert.equal(plan.track[5].words[0].startMs, 80207);
  assert.equal(plan.track[5].pages[0].from, 2405);
  assert.throws(() => joinPlans(job, plans.slice(1)), /missing/);
  assert.throws(() => joinPlans(job, plans.reverse()), /identity/);
});
