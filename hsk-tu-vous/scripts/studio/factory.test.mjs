import assert from "node:assert/strict";
import test from "node:test";
import {
  issue,
  issueId,
  lanes,
  weekOf,
  verifyProduct,
} from "./cloud/issue.mjs";
import { prepare, identities } from "./cloud/production-input.mjs";
import { timedCopy } from "./cloud/spoken.mjs";
import { topics } from "./cloud/practice.mjs";
import { locate } from "./stage-plan.mjs";
import { hash, norm } from "./base.mjs";
const week = "2026-12-28";
const date = (i) =>
  new Date(Date.parse(week) + i * 604800000).toISOString().slice(0, 10);
const feedback = { decisions: [] };

test("UTC week restart across a year boundary and separate private lanes", () => {
  assert.equal(weekOf("2027-01-03T23:59:59Z"), week);
  assert.equal(weekOf("2027-01-04T00:00:00Z"), date(1));
  assert.equal(new Set(lanes.map((l) => issueId(l, week))).size, 3);
  assert.throws(() => issue("wrong", week, feedback));
  assert.throws(() => issue("hsk-ai", "2027-01-03", feedback));
});

test("all native RU practice combinations bind to verified examples, an ordered storyboard and no automatic publication", () => {
  for (const lane of lanes) {
    const seen = new Set();
    for (let n = 0; n <= topics * 3; n++) {
      const draft = issue(lane, date(n), feedback);
      const { story, narration, parts } = draft;
      assert.equal(draft.publication, false);
      assert.equal(hash(narration), story.scriptHash);
      assert.equal(story.shots.length, parts.length);
      if (n) assert.ok(draft.evidence.revision);
      if (lane === "shop")
        assert.ok(story.shots.some((s) => s.angle === "prop:product"));
      if (lane === "hsk-ai")
        assert.ok(
          story.shots.some(
            (s) => s.say?.[1] && narration.includes(norm(s.say[0])),
          ),
        );
      if (lane === "professional")
        assert.ok(!/скачай|купи|закажи курс/iu.test(narration));
      let index = 0;
      const tokens = narration
        .split(" ")
        .map((text, i) => ({ text, startMs: i }));
      for (const [i, s] of story.shots.entries()) {
        assert.equal(locate(tokens, s.cue, s.occurrence), index);
        index += parts[i].split(" ").length;
      }
      assert.ok(!seen.has(story.scriptHash));
      seen.add(story.scriptHash);
    }
  }
});

test("only the matching channel can change its own opening", () => {
  const baseline = issue("hsk-ai", date(1), feedback);
  const d = {
    lane: "hsk-ai",
    language: "ru",
    platform: "instagram",
    adaptation: { action: "propose-trial", variable: "opening" },
  };
  for (const foreign of [
    { language: "tg" },
    { lane: "shop" },
    { platform: "tiktok" },
  ])
    assert.deepEqual(
      issue("hsk-ai", date(1), { decisions: [{ ...d, ...foreign }] }),
      baseline,
    );
  const trial = issue("hsk-ai", date(1), { decisions: [d] });
  assert.notEqual(trial.parts[0], baseline.parts[0]);
  assert.deepEqual(trial.parts.slice(2), baseline.parts.slice(2));
});
test("review cache is immutable and a lens correction preserves voice identity", async () => {
  const draft = issue("professional", week, feedback);
  const saved = Buffer.from(JSON.stringify(draft));
  const got = await prepare(
    async (k, body) => {
      assert.equal(body, undefined);
      assert.equal(k, issueId("professional", week) + "/script");
      return saved;
    },
    "professional",
    week,
    new Date(),
  );
  const fix = structuredClone(draft);
  fix.story.shots[0].angle = "pair";
  assert.equal(identities(fix).voiceId, got.voiceId);
  assert.notEqual(identities(fix).key, got.key);
  await assert.rejects(
    prepare(async () => saved, "shop", week, new Date()),
    /script identity/,
  );
});
test("only complete measured speech can drive a caption, including split Hanzi", () => {
  const job = {
    narration: "Скажи 买单！",
    story: { shots: [{ say: ["买单！", "Mǎidān!"] }] },
  };
  const measured = ["Скажи", "买", "单"].map((text, i) => ({
    text,
    startOffset: i + "s",
    endOffset: i + ".5s",
  }));
  const rows = timedCopy(job, measured, 3000);
  assert.deepEqual(rows[1], { text: "买单！", startMs: 1000, endMs: 2500 });
  assert.throws(() => timedCopy(job, measured.slice(0, -1), 3000), /mismatch/);
  assert.throws(
    () => timedCopy(job, [...measured, measured[0]], 3000),
    /mismatch/,
  );
});
test("an invalid SHOP snapshot cannot produce a sales claim or substitute media", () => {
  assert.throws(
    () => verifyProduct({ skus: [] }, Buffer.from("wrong")),
    /SHOP/,
  );
});

test("separate opening and pacing trials affect only the requested part of each rehearsal", () => {
  for (const lane of lanes) {
    const base = issue(lane, date(2), feedback);
    const trial = (variable) =>
      issue(lane, date(2), {
        decisions: [
          {
            lane,
            language: "ru",
            platform: "instagram",
            adaptation: { action: "propose-trial", variable },
          },
        ],
      });
    const opening = trial("opening");
    const pacing = trial("pacing");
    assert.notEqual(opening.parts[0], base.parts[0]);
    assert.deepEqual(opening.parts.slice(2), base.parts.slice(2));
    assert.equal(pacing.parts[0], base.parts[0]);
    assert.equal(pacing.parts.length, base.parts.length - 1);
    assert.deepEqual(pacing.evidence, base.evidence);
    assert.equal(pacing.publication, false);
  }
});
