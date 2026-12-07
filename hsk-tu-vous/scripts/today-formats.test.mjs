import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { resolveTodayAllFormats, inspectExpertWeeklyReadiness } from "./today-formats.mjs";

const weeklySchedule = {
  schemaVersion: 1,
  effectiveFromDate: "2026-10-27",
  days: ["lesson", "advertisement", "lesson", "advertisement", "lesson", "series-part", "series-part"].map(
    (contentType, i) => ({
      weekday: ["MO", "TU", "WE", "TH", "FR", "SA", "SU"][i],
      contentType,
      ...(i >= 5 ? { part: i - 4 } : {}),
    }),
  ),
};

const baseCalendar = () => ({
  timezone: "Asia/Shanghai",
  weeklySchedule,
  items: [
    { id: "lesson-mon", date: "2026-12-07", contentType: "lesson", status: "planned", episodeFile: "episodes/lesson-mon.json" },
  ],
  expertQueue: {
    items: [
      { id: "expert-one", order: 1, date: null, status: "queued" },
      { id: "expert-two", order: 2, date: null, status: "queued" },
    ],
  },
});

test("resolveTodayAllFormats returns all 4 formats sequentially and flags missing current-week ad & serial pair", () => {
  const plan = resolveTodayAllFormats(baseCalendar(), new Date("2026-12-07T08:00:00Z"));
  assert.equal(plan.requestedDate, "2026-12-07");
  assert.equal(plan.weekStart, "2026-12-07");
  assert.equal(plan.weekEnd, "2026-12-13");
  assert.deepEqual(
    plan.slots.map((s) => [s.format, s.status]),
    [
      ["lesson", "ready-to-prepare"],
      ["advertisement", "authoring-required"],
      ["series-part", "authoring-required"],
      ["expert", "ready-to-prepare"],
    ],
  );
  assert.equal(plan.slots[0].episodeId, "lesson-mon");
  assert.equal(plan.slots[1].date, "2026-12-08");
  assert.deepEqual(plan.slots[2].dates, ["2026-12-12", "2026-12-13"]);
  assert.equal(plan.slots[3].contentId, "expert-one");
});

test("resolveTodayAllFormats selects all 4 formats ready when current week ad and Sat/Sun serial pair exist", () => {
  const calendar = baseCalendar();
  calendar.items.push(
    { id: "ad-tue", date: "2026-12-08", contentType: "advertisement", status: "planned", promoFile: "promos/ad-tue.json" },
    { id: "ser-1", date: "2026-12-12", contentType: "series-part", status: "planned", episodeFile: "episodes/ser-1.json", series: { id: "s", part: 1, totalParts: 2 } },
    { id: "ser-2", date: "2026-12-13", contentType: "series-part", status: "planned", episodeFile: "episodes/ser-2.json", series: { id: "s", part: 2, totalParts: 2 } },
  );
  const plan = resolveTodayAllFormats(calendar, new Date("2026-12-07T08:00:00Z"));
  assert.ok(plan.slots.every((s) => s.status === "ready-to-prepare"));
  assert.deepEqual(plan.slots[2].episodeIds, ["ser-1", "ser-2"]);
  assert.deepEqual(plan.slots[2].dates, ["2026-12-12", "2026-12-13"]);
});

test("resolveTodayAllFormats skips confirmed published items and surfaces next unpublished expert", () => {
  const calendar = baseCalendar();
  const plan = resolveTodayAllFormats(calendar, new Date("2026-12-07T08:00:00Z"), {
    confirmedPublishedEpisodeIds: new Set(["lesson-mon", "expert-one"]),
  });
  assert.equal(plan.slots[0].status, "authoring-required");
  assert.equal(plan.slots[0].date, "2026-12-09");
  assert.equal(plan.slots[3].contentId, "expert-two");
});

test("inspectExpertWeeklyReadiness keeps preview-required mode and detects active RU vs paused TJ", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "today-formats-"));
  try {
    fs.mkdirSync(path.join(root, "content", "locales", "tg"), { recursive: true });
    fs.mkdirSync(path.join(root, "content", "live-events"), { recursive: true });
    fs.writeFileSync(path.join(root, "content", "expert-voice-profile.json"), JSON.stringify({ status: "approved", provider: "openrouter-fish-audio" }));
    fs.writeFileSync(path.join(root, "content", "locales", "tg", "expert-voice-profile.json"), JSON.stringify({ status: "unselected" }));
    fs.writeFileSync(path.join(root, "content", "live-events", "expert-one.ru.json"), JSON.stringify({ cover: { title: "ЗАВТРА ЗАБУДЕШЬ?" } }));

    const readiness = inspectExpertWeeklyReadiness({
      root,
      calendar: baseCalendar(),
      autopilot: { fourthFormat: { approvalMode: "preview-required", prepareDuringWeeklyRun: true } },
    });
    assert.equal(readiness.approvalMode, "preview-required");
    assert.equal(readiness.nextItemId, "expert-one");
    assert.equal(readiness.ru.active, true);
    assert.equal(readiness.ru.liveEventAuthored, true);
    assert.equal(readiness.ru.coverAuthored, true);
    assert.equal(readiness.tg.paused, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
