// Replay only. No reservations, cached timing, reviewed exception or writes.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { check, durationMs } from "../base.mjs";
import { lanes, locales, weekOf } from "./keys.mjs";
import { prepare } from "./production-input.mjs";
import { store } from "./factory-store.mjs";
import { encodeTake, inspectSpeech } from "./review-timing.mjs";

const [lane, date, language] = process.argv.slice(2);
const now = new Date(),
  week = date || weekOf(now);
check(
  lanes.includes(lane) &&
    Object.hasOwn(locales, language) &&
    weekOf(week) === week,
  "invalid replay",
);
const io = store(lane);
const read = async (key, body) => {
  check(!body && /\/(script|voice)$/.test(key), "read-only replay");
  const bytes = await io(key);
  check(bytes?.length, "saved source required");
  return bytes;
};
const { job, voiceId, profile } = await prepare(
  read,
  lane,
  week,
  now,
  language,
);
const audio = await read(voiceId + "/voice");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "speech-"));
try {
  const file = path.join(tmp, "take.mp3");
  encodeTake(file, audio, profile);
  const { words, method } = await inspectSpeech({
    job,
    audio,
    file,
    durationMs: durationMs(file),
    automaticOnly: true,
  });
  console.log(
    "Automatic replay",
    lane,
    language,
    week,
    method,
    words.length,
    "words",
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
