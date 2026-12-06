import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import { scheduledFor, nextWeekStart, packageDir, postJson, voiceFallbackReady, validateRepairDiff } from "./weekly-autopilot.mjs";

test("scheduledFor converts audience local time into the +08:00 calendar zone", () => {
  assert.equal(scheduledFor("2026-11-23", { localTime: "16:00", timezone: "Europe/Moscow" }), "2026-11-23T21:00:00+08:00");
  assert.equal(scheduledFor("2026-11-23", { localTime: "16:00", timezone: "Asia/Dushanbe" }), "2026-11-23T19:00:00+08:00");
  assert.equal(scheduledFor("2026-11-23", { localTime: "23:30", timezone: "Europe/Moscow" }), "2026-11-24T04:30:00+08:00");
});

test("nextWeekStart returns the following Monday, even from a Monday or Sunday", () => {
  assert.equal(nextWeekStart("2026-11-22"), "2026-11-23");
  assert.equal(nextWeekStart("2026-11-23"), "2026-11-30");
  assert.equal(nextWeekStart("2026-11-17"), "2026-11-23");
});

test("packageDir maps language and platform folders", () => {
  assert.equal(packageDir("/r", "x", "ru", "instagram"), path.join("/r", "review", "x"));
  assert.equal(packageDir("/r", "x", "tg", "youtube"), path.join("/r", "review", "x", "tg", "youtube"));
});

test("postJson strips the metadata footer and sets platform settings", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autopilot-"));
  const write = (rel, data) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), typeof data === "string" ? data : JSON.stringify(data)); };
  write("content/calendar.json", { items: [{ id: "ep", date: "2026-11-23", topic: "T" }] });
  write("content/weekly-autopilot.json", { publishTimes: { default: { tg: { localTime: "16:00", timezone: "Asia/Dushanbe" } } } });
  write("review/ep/tg/youtube/post.md", "Caption line\n#hsk\n\nМавзӯъ: meta");
  write("review/ep/tg/youtube/episode.json", { title: "Ю".repeat(150) });
  write("review/ep/tg/tiktok/post.md", "Other\n\nМавзӯъ: x");
  write("review/ep/tg/tiktok/episode.json", {});
  const jpeg = Buffer.from([255,216,255,192,0,11,8,7,128,4,56,1,1,17,0,255,217]);
  for (const p of ["youtube","tiktok"]) fs.writeFileSync(path.join(root,"review/ep/tg",p,"cover.jpg"),jpeg);
  const coverSha256=createHash("sha256").update(jpeg).digest("hex");
  write("review/ep/tg/status.json",{platformPackages:Object.fromEntries(["youtube","tiktok"].map(platform=>[platform,{platform,coverSha256}]))});
  const yt = postJson({ root, date: "2026-11-23", language: "tg", platform: "youtube" });
  assert.equal(yt.coverBytes,jpeg.length); assert.match(yt.coverSha256,/^[a-f0-9]{64}$/);
  assert.equal(yt.content, "Caption line\n#hsk");
  assert.equal(yt.title.length, 100);
  assert.equal(yt.containsSyntheticMedia, true);
  assert.equal(yt.scheduledFor, "2026-11-23T19:00:00+08:00");
  const tt = postJson({ root, date: "2026-11-23", language: "tg", platform: "tiktok" });
  assert.equal(tt.tiktokSettings.video_made_with_ai, true);
  fs.writeFileSync(path.join(root,"review/ep/tg/tiktok/cover.jpg"),Buffer.concat([jpeg.subarray(0,-2),Buffer.from([0,255,217])]));
  assert.throws(()=>postJson({root,date:"2026-11-23",language:"tg",platform:"tiktok"}),/exact approved JPEG/);
  fs.rmSync(path.join(root,"review/ep/tg/status.json"));
  assert.throws(()=>postJson({root,date:"2026-11-23",language:"tg",platform:"youtube"}),/ENOENT/);
  assert.throws(() => postJson({ root, date: "2026-11-24", language: "tg", platform: "tiktok" }), /no calendar item/);
});

test("voiceFallbackReady reads flag and key presence from env or .env.local", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autopilot-env-"));
  assert.deepEqual(voiceFallbackReady(root, {}), { fallbackEnabled: false, openRouterKey: false });
  fs.writeFileSync(path.join(root, ".env.local"), "HSK_AI_OPENROUTER_FALLBACK_ENABLED=true\nOPENROUTER_API_KEY=x\n");
  assert.deepEqual(voiceFallbackReady(root, {}), { fallbackEnabled: true, openRouterKey: true });
  assert.deepEqual(voiceFallbackReady(fs.mkdtempSync(path.join(os.tmpdir(), "e-")), { HSK_AI_OPENROUTER_FALLBACK_ENABLED: "false", OPENROUTER_API_KEY: "k" }),
    { fallbackEnabled: false, openRouterKey: true });
});

test("packageDir maps an advertisement to review/promos/<id>/<lang>", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autopilot-promo-"));
  fs.mkdirSync(path.join(root, "review", "promos", "ad-x", "ru"), { recursive: true });
  assert.equal(packageDir(root, "ad-x", "ru", "instagram"), path.join(root, "review", "promos", "ad-x", "ru"));
  assert.equal(packageDir(root, "ad-x", "tg", "youtube"), path.join(root, "review", "promos", "ad-x", "tg", "youtube"));
});

test("weekly technical repair requires a narrow source, paired regression and experience evidence", () => {
  const source = "hsk-tu-vous/scripts/render-sfx-step.mjs";
  const evidence = "hsk-tu-vous/docs/audits/WORK_CONTEXT.md";
  const valid = [{status:"M",file:source},{status:"M",file:source.replace(".mjs",".test.mjs")},{status:"M",file:evidence}];
  assert.deepEqual(validateRepairDiff(valid), []);
  assert.match(validateRepairDiff(valid.slice(0,1)).join(" "), /Missing targeted regression/);
  assert.match(validateRepairDiff(valid.slice(0,2)).join(" "), /Missing shared experience/);
  assert.match(validateRepairDiff([]).join(" "), /No repair diff/);
  for (const file of ["hsk-tu-vous/content/voice-profile.json","hsk-tu-vous/content/cta-lab.json","hsk-tu-vous/content/weekly-autopilot.json","hsk-tu-vous/scripts/weekly-autopilot.mjs",".github/workflows/ci.yml","hsk-tu-vous/src/EpisodeComposition.tsx","hsk-tu-vous/content/publication-destinations.json","hsk-tu-vous/scripts/generate-voice-gemini.mjs"]) {
    assert.match(validateRepairDiff([...valid,{status:"M",file}]).join(" "), /Owner approval required/);
  }
  assert.match(validateRepairDiff([...valid,{status:"D",file:"hsk-tu-vous/scripts/voice-checkpoint.mjs"}]).join(" "), /Owner approval required/);
  assert.match(validateRepairDiff([...valid,{status:"R100",file:source}]).join(" "), /Owner approval required/);
});
