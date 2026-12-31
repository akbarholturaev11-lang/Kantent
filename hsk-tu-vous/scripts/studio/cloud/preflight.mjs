// The inexpensive scheduled poll can skip a complete review without compiling
// an aligner or presenting the provider credential to the runner step.
import fs from "node:fs";
import { prepare } from "./production-input.mjs";
import { check, sha } from "../base.mjs";
import { lanes, weekOf } from "./issue.mjs";
import { store } from "./factory-store.mjs";
const [lane, date, language = "ru"] = process.argv.slice(2);
const week = date || weekOf(new Date());
check(lanes.includes(lane) && weekOf(week) === week, "invalid job");
const io = store(lane);
const chapter = process.env.STUDIO_CHAPTER;
if (chapter)
  check(lane === "hsk-ai" && language === "uz", "invalid lesson route");
const { voiceId, key: packetKey } = chapter
  ? await (
      await import("./long-input.mjs")
    ).chapterInput(io, week, Number(chapter))
  : await prepare(io, lane, week, new Date(), language, {
      source: process.env.STUDIO_SOURCE,
      decision: process.env.STUDIO_DECISION,
    });
let complete = false;
const measured = !!(await io(voiceId + "/words"));
const packet = await io(packetKey + "/packet");
if (packet) {
  const id = sha(packet);
  const receipt = await io(id + "/receipt");
  if (receipt) {
    const r = JSON.parse(receipt);
    check(
      r.input === id &&
        r.sha256 === sha(await io(id + "/master")) &&
        r.frames === JSON.parse(packet).plan.frames,
      "completed review mismatch",
    );
    console.log("Already verified", lane, language, week, r.sha256);
    complete = true;
  }
}
fs.appendFileSync(
  process.env.GITHUB_OUTPUT,
  "measured=" + measured + "\ncomplete=" + complete + "\nweek=" + week + "\n",
);
