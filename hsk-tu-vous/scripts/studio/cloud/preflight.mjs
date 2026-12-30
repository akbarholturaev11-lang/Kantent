// The inexpensive scheduled poll can skip a complete review without compiling
// an aligner or presenting the provider credential to the runner step.
import fs from "node:fs";
import { read, hash, check, sha } from "../base.mjs";
import { lanes, issueId, weekOf } from "./issue.mjs";
import { store } from "./factory-store.mjs";
const [lane, date] = process.argv.slice(2);
const week = date || weekOf(new Date());
check(lanes.includes(lane) && weekOf(week) === week, "invalid job");
const io = store(lane);
const input = await io(issueId(lane, week) + "/script");
let complete = false;
if (input) {
  const { narration, story, product } = JSON.parse(input);
  const profile = read(
    "content/" +
      (lane === "professional" ? "expert-" : "") +
      "voice-profile.json",
  );
  const voiceId = hash([narration, profile.profileId]);
  const packetKey = hash([story, voiceId, product?.image, "v1"]);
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
      console.log("Already verified", lane, week, r.sha256);
      complete = true;
    }
  }
}
fs.appendFileSync(
  process.env.GITHUB_OUTPUT,
  "complete=" + complete + "\nweek=" + week + "\n",
);
