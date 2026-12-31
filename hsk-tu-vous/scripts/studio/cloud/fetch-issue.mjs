// Owner readback only. Never expose private links, tokens or captions to CI.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { longId } from "./long-story.mjs";
import { identities } from "./production-input.mjs";
import { store } from "./factory-store.mjs";
import { orderId } from "./selection.mjs";
import { lanes, weekOf } from "./issue.mjs";
import { sha, hash, read, check, checkWords } from "../base.mjs";
import { shotSections } from "../stage-plan.mjs";
import { captionsToSrt } from "../../lib.mjs";
const [week = weekOf(new Date()), only, language = "ru"] =
  process.argv.slice(2);
check(weekOf(week) === week, "expected Monday UTC");
const owner = fs.readFileSync("review/server/.transfer", "utf8").trim();
check(
  ["ru", "tg", "uz"].includes(language) &&
    (!only || only === "all" || lanes.includes(only)),
  "unknown route",
);
const source = process.env.STUDIO_SOURCE || "weekly";
const extended = process.argv.includes("--extended");
const long = extended || process.argv.includes("--long");
if (source !== "weekly")
  check(
    !long && lanes.includes(only) && orderId(only, week, language, source),
    "select a single order",
  );
if (long) check(language === "uz" && only === "hsk-ai", "invalid lesson");
const dir = path.resolve(
  "review/studio/server",
  week,
  source === "weekly" ? "" : orderId(only, week, language, source),
  extended ? "extended" : long ? "long" : "",
  language === "ru" ? "" : language,
);
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
async function fetchIssue(lane) {
  const io = store(lane, owner);
  const save = (ext, body) =>
    fs.writeFileSync(path.join(dir, lane + "." + ext), body, { mode: 0o600 });
  const job = await io(
    (long ? longId(week, extended) : orderId(lane, week, language, source)) +
      "/script",
  );
  if (!job) return "waiting for script";
  const parsed = JSON.parse(job);
  const { story, narration, publication } = parsed;
  check(
    parsed.week === week &&
      (parsed.selection ?? "weekly") === source &&
      publication === false &&
      hash(narration) === story.scriptHash &&
      story.language === language &&
      story.direction === lane,
    "script mismatch",
  );
  save("json", job);
  const { voiceId, key, profile } = identities(parsed);
  check(
    !parsed.profileId || parsed.profileId === profile.profileId,
    "profile mismatch",
  );
  const packet = await io(key + "/packet");
  if (!packet) {
    if (long) return "waiting for chapters";
    const audio = await io(voiceId + "/voice");
    if (!audio)
      return (await io(voiceId + "/claim"))
        ? "pending provider reconciliation"
        : "waiting for voice";
    save("wav", audio);
    return "waiting for measured direction";
  }
  const { plan } = JSON.parse(packet);
  check(
    plan.scriptHash === story.scriptHash &&
      plan.language === language &&
      plan.direction === lane &&
      plan.frames > 0,
    "plan mismatch",
  );
  const words = plan.track.flatMap((s) => s.words);
  checkWords(narration, words, (1000 * plan.frames) / plan.fps);
  save("plan.json", JSON.stringify(plan, null, 2));
  save(
    "srt",
    captionsToSrt(
      words,
      read("content/visual-system.json").captions,
      shotSections(plan.track, plan.frames, plan.fps),
    ),
  );
  const digest = sha(packet);
  const receipt = await io(digest + "/receipt");
  if (!receipt) return "render in progress";
  const result = JSON.parse(receipt);
  const bytes = await io(digest + "/master");
  check(
    result.input === digest &&
      result.sha256 === sha(bytes) &&
      result.frames === plan.frames &&
      result.parts === plan.track.length,
    "master mismatch",
  );
  save("mp4", bytes);
  const file = path.join(dir, lane + ".mp4");
  const audio = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-xerror",
      "-i",
      file,
      "-map",
      "0:a",
      "-c",
      "copy",
      "-f",
      "adts",
      "-",
    ],
    { maxBuffer: 8000000 },
  );
  check(sha(audio) === result.audio, "audio mismatch");
  save("receipt.json", receipt);
  return {
    file,
    frames: result.frames,
    elapsed: result.elapsed,
    run: result.run,
  };
}
for (const lane of only && only !== "all" ? [only] : lanes)
  console.log(lane, await fetchIssue(lane));
