import { prepare } from "./cloud/production-input.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { read, hash } from "./base.mjs";
import { planProduction } from "./production-control.mjs";
import { decisionFor, selectJob } from "./cloud/selection.mjs";
import {
  slotsFor,
  professionalBrief,
  programTime,
} from "./professional-program.mjs";
import { professionalCoverage } from "../professional-coverage.mjs";
import { specialExpertCalendar } from "../expert-special-calendar.mjs";
const cfg = read(
  "content/publication-destinations.json",
).expertDuplicateDestinations;
const week = "2027-01-04",
  now = Date.parse("2027-01-02T00:00:00Z");
const input = { week, language: "ru", lane: "professional" };
const slots = professionalCoverage({
  config: cfg,
  records: [],
  start: week,
  now,
}).rows;
test("two slots per day resolve to 14 private Studio decisions, one master per platform pair", () => {
  assert.equal(slots.length, 28);
  const ids = new Set();
  for (const row of slots.filter((s) => s.platform === "instagram")) {
    const plan = planProduction({
      ...input,
      programDate: row.date,
      programSlot: row.slot,
    });
    assert.equal(plan.calendar.scheduledFor, row.scheduledFor);
    assert.equal(plan.episodeId, row.proposedId);
    assert.deepEqual(
      plan,
      planProduction({ ...input, storyId: row.proposedId }),
    );
    const job = selectJob(plan);
    assert.equal(plan.decision, decisionFor(job, plan.source));
    assert.equal(job.story.scriptHash, hash(job.narration));
    assert.equal(plan.publication || plan.dispatched, false);
    assert.ok(job.story.shots.length >= job.parts.length);
    const serial = row.slot === "serial";
    assert.equal(job.story.cast[0], serial ? "akbar" : "panda");
    assert.ok(
      job.story.cast.every((id) =>
        (serial
          ? ["akbar", "farid", "xiaoyu", "noziya", "seller"]
          : ["panda", "crane", "rabbit", "monkey"]
        ).includes(id),
      ),
    );
    assert.equal(
      job.story.presentation,
      serial ? "professional-serial" : undefined,
    );
    assert.match(plan.caption, /Напиши «HSK»/u);
    assert.doesNotMatch(job.narration, /комментари|напиши|пришлю ссылку/iu);
    if (row.slot === "expert") {
      assert.match(job.parts.at(-1), /HSK AI/);
      assert.equal(job.narration.match(/HSK AI/g).length, 1);
    }
    ids.add(plan.id);
  }
  assert.equal(ids.size, 14);
});
test("no cross-lane fallback, draft production, week drift or replay after the season", () => {
  const pick = { ...input, programDate: week, programSlot: "serial" };
  for (const edit of [
    { week: "2027-01-11" },
    { programDate: "2027-01-32" },
    { programDate: undefined },
    { programSlot: undefined },
    { lane: "shop" },
    { language: "tg" },
    { storyId: "expert-serial-001" },
    { trial: "weekly" },
  ])
    assert.throws(() => planProduction({ ...pick, ...edit }));
  assert.throws(
    () =>
      planProduction({
        ...input,
        week: "2027-02-01",
        programDate: "2027-02-01",
        programSlot: "serial",
      }),
    /script required/,
  );
  assert.equal(slotsFor(cfg, "2027-01-03").length, 1);
  assert.equal(slotsFor(cfg, "2027-01-29")[0].episodeId, "expert-serial-026");
  assert.equal(slotsFor(cfg, "2027-02-01")[0].episodeId, null);
  assert.ok(
    professionalCoverage({
      config: cfg,
      start: "2027-02-01",
      records: [],
      now,
    }).gaps.every((g) => g.reason === "script-required"),
  );
});
test("verified serial and expert do not collide or double count, a second regular receipt cannot cover serial", () => {
  const config = { ...cfg, reservations: [] },
    records = [];
  for (const row of slots) {
    const { platform, accountId, scheduledFor, proposedId: episodeId } = row;
    const contentHash = hash(episodeId),
      videoSha256 = hash([episodeId]),
      contentVersionId = episodeId + "-" + contentHash.slice(0, 24);
    const fields = {
      platform,
      accountId,
      scheduledFor,
      contentHash,
      videoSha256,
      contentVersionId,
    };
    config.reservations.push({ ...fields, episodeId });
    records.push({
      ...fields,
      content: { id: episodeId, type: "expert", language: "ru" },
      approvedVideoSha256: videoSha256,
      endingPolicy: "no-cta",
      status: "scheduled",
      zernioPostId: platform + episodeId,
      approvedAt: new Date(now).toISOString(),
      verifiedAt: new Date(now).toISOString(),
      source: { provider: "Zernio" },
    });
  }
  const run = () => professionalCoverage({ config, records, start: week, now });
  assert.equal(run().covered, 28);
  records[0].content.id = "expert-practice-006";
  assert.equal(run().covered, 26);
  assert.equal(run().gaps[0].reason, "missing-provider-receipt");
  assert.equal(run().gaps[1].reason, "duplicate-receipts");
});
test("proposal needs a fresh read, exact date, title and caption, without sliding to a free half hour", () => {
  const { proposedId: episodeId, platform, accountId, scheduledFor } = slots[0];
  const { caption } = professionalBrief(episodeId).episode;
  const contentHash = hash(episodeId);
  const p = {
    caption,
    contentHash,
    contentVersionId: episodeId + "-" + contentHash.slice(0, 24),
    videoSha256: hash([episodeId]),
    endingPolicy: "no-cta",
  };
  const request = {
    cfg,
    episodeId,
    platforms: [platform],
    date: week,
    now,
    packages: { [platform]: p },
    evidence: {
      complete: true,
      checkedAt: new Date(now).toISOString(),
      accountKeys: [platform + "/" + accountId],
      source: "synthetic",
      records: [],
    },
  };
  const { proposals, publicationAuthorized } = specialExpertCalendar(request);
  assert.equal(publicationAuthorized, false);
  assert.equal(proposals[0].scheduledFor, scheduledFor);
  assert.throws(
    () => programTime(cfg, week, episodeId, caption + "!"),
    /caption/,
  );
  assert.throws(
    () => specialExpertCalendar({ ...request, date: "2027-01-05" }),
    /wrong/,
  );
  assert.throws(
    () =>
      specialExpertCalendar({
        ...request,
        records: [
          {
            platform,
            accountId,
            scheduledFor,
            status: "scheduled",
            content: { id: "other" },
          },
        ],
      }),
    /unavailable/,
  );
});

test("Linux preparation resumes the same immutable order and rejects a changed decision without writing", async () => {
  const db = new Map();
  let writes = 0;
  const io = async (key, value) => {
    if (value !== undefined) {
      writes++;
      db.set(key, value);
    }
    return db.get(key);
  };
  const request = planProduction({
    ...input,
    programDate: week,
    programSlot: "serial",
  });
  const run = (order) =>
    prepare(io, input.lane, week, new Date(now), "ru", order);
  const first = await run(request);
  const saved = writes;
  assert.ok(saved > 0);
  assert.equal(first.id, request.id);
  assert.equal(first.job.caption, request.caption);
  const again = await run(request);
  assert.equal(again.key, first.key);
  assert.equal(again.voiceId, first.voiceId);
  const other = planProduction({
    ...input,
    programDate: week,
    programSlot: "expert",
  });
  await assert.rejects(
    run({ ...request, decision: other.decision }),
    /decision changed/,
  );
  assert.equal(writes, saved);
});

test("program calendar only proposes a verified technical master from the same order", async () => {
  const { programPreview } = await import("../expert-special-calendar.mjs");
  const args = { date: week, episodeId: "expert-serial-001" };
  const receipt = (plan) => ({
    id: plan.id,
    scriptHash: plan.scriptHash,
    sha256: hash("fixture"),
    publication: false,
    status: "technical-review",
  });
  const preview = await programPreview(args, receipt);
  assert.equal(preview.videoSha256, hash("fixture"));
  for (const edit of [
    { id: "other" },
    { scriptHash: hash("another") },
    { status: "waiting" },
    { publication: true },
  ]) {
    await assert.rejects(
      programPreview(args, (plan) => ({ ...receipt(plan), ...edit })),
      /master not ready/,
    );
  }
});

test("every serial character keeps one unique season-locked free voice across all 28 episodes", async () => {
  const { SERIAL_CAST, serialVoiceFor } = await import("./serial-cast.mjs");
  const voiceNames = SERIAL_CAST.map((c) => serialVoiceFor(c.id).voiceName);
  assert.equal(SERIAL_CAST.length, 5);
  assert.equal(
    new Set(voiceNames).size,
    SERIAL_CAST.length,
    "no two serial characters may share one voice",
  );
  for (const c of SERIAL_CAST) {
    const v = serialVoiceFor(c.id);
    assert.equal(v.status, "approved");
    assert.equal(v.lockedForSeason, true);
    assert.equal(v.ttsModel, "fish-audio/s3-pro:free");
  }
  const program = read("content/studio/professional-program.json");
  assert.equal(program.episodes.length, 28);
  const seenSpeakers = new Set();
  for (const ep of program.episodes) {
    const { story, episode } = professionalBrief(ep.id);
    const spoken = episode.scenes.map((s) => s.narration).join(" ");
    assert.ok(Array.isArray(story.speechTurns) && story.speechTurns.length >= 1);
    assert.equal(story.speechTurns.map((t) => t.text).join(" "), spoken);
    for (const turn of story.speechTurns) {
      assert.equal(turn.voiceName, serialVoiceFor(turn.speaker).voiceName);
      seenSpeakers.add(turn.speaker);
    }
  }
  assert.deepEqual(
    [...seenSpeakers].sort(),
    ["akbar", "farid", "noziya", "seller", "xiaoyu"],
  );
  // Episode 1 V5 switches cleanly across Akbar, Chen (seller), Farid, and Xiaoyu (15 merged turns)
  const ep1 = professionalBrief("expert-serial-001").story;
  assert.deepEqual(
    ep1.speechTurns.map((t) => t.speaker),
    [
      "akbar",
      "seller",
      "akbar",
      "seller",
      "akbar",
      "seller",
      "akbar",
      "farid",
      "akbar",
      "xiaoyu",
      "akbar",
      "xiaoyu",
      "akbar",
      "xiaoyu",
      "akbar",
    ],
  );
});
