// GitHub-only readback. Intentionally separate from producer setup and TTS.
import { check } from "../base.mjs";
import { store } from "./factory-store.mjs";
import { inspectProduction } from "./receipt.mjs";
const {
  LANE: lane,
  LANGUAGE: language,
  WEEK: week,
  STUDIO_SOURCE: source,
  STUDIO_DECISION: decision,
} = process.env;
check(source && /^[0-9a-f]{64}$/.test(decision), "exact request required");
const result = await inspectProduction(store(lane), {
  lane,
  language,
  week,
  source,
  decision,
});
console.log("Read-only production check", result.status, result.next);
check(
  result.status === "technical-review",
  "no verified master for this decision",
);
console.log(
  "Verified existing master",
  result.sha256,
  result.frames,
  result.parts,
  result.renderRun,
  result.receiptAudioHash,
);
