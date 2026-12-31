import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { root, read, sha, hash } from "./base.mjs";
import {
  checkStoryBeforeVoice,
  resolveStageStory,
  findStory,
  studioStagePlan,
} from "./production.mjs";
import { treatment, sampleStatus } from "./production-coverage.mjs";
import { rehearse, readScenarioPolicy } from "./scenario.mjs";

test("source gate and render both reject missing or stale required stories, including the first week", () => {
  const episode = {
    id: "not-authored",
    date: "2027-01-04",
    languageCode: "tg-TJ",
  };
  assert.equal(
    treatment({ ...episode, date: "2027-01-03" }).renderer,
    "live-event",
  );
  for (const gate of [resolveStageStory, (e) => studioStagePlan(e, 20)])
    assert.throws(
      () => gate(episode),
      (e) => e.stage === "studio-story-required",
    );
  assert.equal(
    treatment({ ...episode, kind: "advertisement" }).renderer,
    "live-event",
  );
  assert.equal(
    treatment({
      ...episode,
      id: "expert-fictional",
      kind: "expert",
      date: null,
    }).renderer,
    "live-event",
  );
  const source = read(
    "content/locales/tg/episodes/diannao-electric-brain-20270108.json",
  );
  const story = resolveStageStory(source);
  assert.throws(
    () =>
      resolveStageStory(source, {
        story: { ...story, canonicalSource: "stale" },
      }),
    /source changed/,
  );
  assert.equal(treatment(source).renderer, "studio-stage");
  assert.throws(
    () =>
      checkStoryBeforeVoice({
        ...source,
        scenes: [...source.scenes, { kind: "cta", narration: "changed" }],
      }),
    /script changed/,
  );
});

test("launch week stories rehearse with each local source, including the full Tajik ending", () => {
  const policy = readScenarioPolicy();
  for (const item of read("content/calendar.json").items.filter(
    (i) => i.episodeFile && i.date >= "2027-01-04" && i.date <= "2027-01-10",
  )) {
    for (const [language, c] of Object.entries(
      read("content/languages.json").languages,
    )) {
      const source = read(c.contentRoot + "/" + item.episodeFile);
      assert.ok(
        rehearse(source, resolveStageStory(source), language, policy).shots > 0,
      );
    }
  }
  const full = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import {getPlannedEpisode} from './scripts/lib.mjs';const {episode}=await getPlannedEpisode("2027-01-08");process.stdout.write(episode.scenes.map(s=>s.narration).join(" "))`,
    ],
    {
      env: { ...process.env, HSK_CONTENT_LANGUAGE: "tg" },
      cwd: root,
      encoding: "utf8",
    },
  );
  assert.equal(
    findStory("diannao-electric-brain-20270108", "tg").scriptHash,
    hash(full),
  );
});
test("production inspection covers the five route families, separate Expert destinations and held SHOP formats", () => {
  const report = JSON.parse(
    execFileSync(process.execPath, ["scripts/make-episode.mjs", "--coverage"], {
      cwd: root,
      maxBuffer: 6000000,
    }),
  );
  const rows = report.rows;
  assert.equal(report.calendarChanged, false);
  assert.equal(report.productionAuthorized, false);
  assert.deepEqual(
    new Set(rows.map((r) => r.type)),
    new Set(["lesson", "series-part", "expert", "advertisement", "shop"]),
  );
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
  assert.equal(
    new Set(rows.filter((r) => r.type === "shop").map((r) => r.format)).size,
    24,
  );
  assert.ok(
    rows.some(
      (r) =>
        r.type === "lesson" &&
        r.platform === "threads" &&
        r.ending === "no-video-cta",
    ),
  );
  assert.ok(
    rows.some(
      (r) =>
        r.type === "expert" &&
        r.language === "tg" &&
        r.open.some(
          (o) => o === "voice-unselected" || o === "voice-pending-owner-approval",
        ),
    ),
  );
  assert.ok(
    rows
      .filter((r) => r.type === "series-part")
      .every((r) => r.renderer === "studio-stage" && r.ending === "no-cta"),
  );
  assert.ok(
    rows.every(
      (r) => r.status === "reviewed-sample" || r.open.length || r.sample.reason,
    ),
  );
});
test("sample review is bound to the exact stored file and all required checks", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kantent-sample-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const row = { direction: "hsk-ai", spoken: true };
  const checks = Object.fromEntries(
    sampleStatus(row, null, dir).pending.map((k) => [k, true]),
  );
  const receipt = {
    reviewer: "Test",
    reviewedAt: "2026-01-01T00:00:00Z",
    sha256: sha("test"),
    checks,
  };
  fs.mkdirSync(path.join(dir, "samples"));
  const path1 = path.join(dir, "samples", receipt.sha256 + ".mp4");
  fs.writeFileSync(path1, "test");
  assert.equal(sampleStatus(row, receipt, dir).reason, null);
  checks.facePrivacy = false;
  assert.deepEqual(sampleStatus(row, receipt, dir).pending, ["facePrivacy"]);
  fs.writeFileSync(path1, "changed");
  assert.equal(
    sampleStatus(row, receipt, dir).reason,
    "sample-missing-or-changed",
  );
});
