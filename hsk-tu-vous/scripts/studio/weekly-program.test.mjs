import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  nextProgramWeek,
  weeklyProgram as canonicalWeeklyProgram,
  scanProgram,
  runProgram,
} from "./cloud/weekly-program.mjs";
import { scheduleReceipt } from "./cloud/schedule-receipt.mjs";
import { read } from "./base.mjs";
const weeklyProgram = (week, records = []) =>
  canonicalWeeklyProgram(week, records, { status: "approved", fixture: true });
const week = "2027-01-04";
const waiting = (p) => ({ id: p.id, publication: false, status: "waiting" });
test("the separate Sunday run covers the next Monday through Sunday on one runner", () => {
  const workflow = fs.readFileSync(
    new URL("../../../.github/workflows/studio-factory.yml", import.meta.url),
    "utf8",
  );
  const { weekday, time, timezone } = read("content/weekly-autopilot.json").run;
  assert.deepEqual([weekday, time, timezone], ["SU", "14:02", "Asia/Shanghai"]);
  assert.ok(workflow.includes("cron: '2 6 * * 0'"));
  assert.ok(workflow.includes("github.event.schedule != '2 6 * * 0'"));
  assert.ok(workflow.includes("github.event.schedule == '17 6 * * 1,3,5'"));
  assert.equal(scheduleReceipt("2027-01-03", []).expected, true);
  assert.equal(nextProgramWeek("2027-01-03T06:02:00Z"), week);
  assert.equal(nextProgramWeek("2027-01-02T16:00:00Z"), week);
  assert.equal(nextProgramWeek("2027-01-03T15:59:59Z"), week);
  assert.equal(nextProgramWeek("2028-12-31T06:02:00Z"), "2029-01-01");
  assert.throws(() => nextProgramWeek("2027-01-04T06:02:00Z"));
  assert.throws(() => weeklyProgram("2027-01-05", []));
  const rows = weeklyProgram(week, []);
  assert.equal(rows.length, 14);
  assert.equal(rows.at(-1).date, "2027-01-10");
  assert.equal(new Set(rows.map((x) => x.plan.id)).size, 14);
  assert.equal(rows.filter((row) => row.slot === "serial").length, 7);
});
test("one failure does not repeat the week, existing work and unconfirmed claims do not trigger speech", async () => {
  const rows = weeklyProgram(week, []);
  const states = [
    "technical-review",
    "voice-requested",
    "recorded",
    "measured",
    "rendering",
    "script",
  ];
  let i = 0;
  const { ready, result } = await scanProgram(rows, (p) => ({
    ...waiting(p),
    status: states[i++] ?? "waiting",
  }));
  assert.equal(result[0].status, "technical-review");
  assert.equal(result[1].status, "reconcile");
  assert.equal(ready.length, 12);
  assert.equal(ready[0].measured, false);
  assert.equal(ready[1].measured, true);
  let active = 0;
  const done = await runProgram(ready, async (order) => {
    assert.equal(active++, 0);
    await Promise.resolve();
    active--;
    if (order === ready[1]) throw Error("fixture");
  });
  assert.equal(done.filter((r) => r.status === "technical-review").length, 11);
  assert.equal(done[1].status, "production-failed");
  await assert.rejects(
    runProgram([ready[0], ready[0]], () => {}),
    /non-repeating/,
  );
  const bad = await runProgram(
    [{ ...ready[0], decision: ready[1].decision }],
    () => {
      throw Error("unexpected execution");
    },
  );
  assert.equal(bad[0].status, "production-failed");
  const complete = await scanProgram(rows, (p) => ({
    ...waiting(p),
    status: "technical-review",
  }));
  assert.equal(complete.ready.length, 0);
});
test("an unmatched provider receipt blocks only its own master and missing scripts are never recycled", async () => {
  const cfg = read(
    "content/publication-destinations.json",
  ).expertDuplicateDestinations;
  const receipt = {
    content: { id: "expert-serial-001" },
    platform: "tiktok",
    accountId: cfg.platforms.tiktok.verifiedAccountId,
    scheduledFor: week + "T12:00:00+08:00",
  };
  const { ready, result } = await scanProgram(
    weeklyProgram(week, [receipt]),
    waiting,
  );
  assert.equal(result[0].status, "reconcile-unreserved-receipt");
  assert.equal(ready.length, 13);
  const next = await scanProgram(weeklyProgram("2027-01-11", []), waiting);
  assert.equal(next.ready.length, 14);
  assert.equal(next.ready[0].episodeId, "expert-serial-008");
  const later = await scanProgram(weeklyProgram("2027-02-01", []), waiting);
  assert.equal(later.ready.length, 0);
  assert.ok(later.result.every((r) => r.status === "script-required"));
});
test("four distinct weeks, with two epilogues, bind every action to an unoccupied spot", () => {
  const ids = new Set(),
    scripts = new Set();
  const data = read("content/studio/professional-program.json");
  assert.equal(data.episodes.filter((e) => !e.bonus).length, 26);
  for (const week of ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"]) {
    const rows = weeklyProgram(week, []);
    assert.equal(rows.length, 14);
    for (const { episodeId, plan } of rows) {
      assert.equal(plan?.episodeId, episodeId);
      ids.add(episodeId);
      scripts.add(plan.scriptHash);
      const item = [...data.episodes, ...data.practice].find(
        (e) => e.id === episodeId,
      );
      const state = {};
      for (const beat of item.beats) {
        Object.assign(state, beat[4]);
        const used = Object.values(state).filter((x) => x !== "none");
        assert.equal(used.length, new Set(used).size, episodeId);
      }
    }
  }
  assert.equal(ids.size, 56);
  assert.equal(scripts.size, 56);
});

test("owner rejection holds the live program before any provider or renderer call", async () => {
  const items = canonicalWeeklyProgram(week, []);
  assert.equal(items.length, 14);
  assert.ok(
    items.every((x) => x.status === "visual-format-rejected" && !x.plan),
  );
  let reads = 0;
  const result = await scanProgram(items, () => {
    reads++;
    throw Error("unexpected private read");
  });
  assert.equal(reads, 0);
  assert.equal(result.ready.length, 0);
});
