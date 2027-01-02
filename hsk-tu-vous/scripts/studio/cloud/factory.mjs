import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { check, checkWords, sha, fileHash, durationMs } from "../base.mjs";
import { encodeTake, inspectSpeech } from "./review-timing.mjs";
import { verifyMaster } from "./receipt.mjs";
import { prepare } from "./production-input.mjs";
import { weekOf, reference, lanes } from "./issue.mjs";
import { store } from "./factory-store.mjs";
import { direct } from "../stage-plan.mjs";
import { soundArgs } from "../sound.mjs";
import { isWhisperSttAvailable } from "../../whisper-stt.mjs";
import { reserveSpeech } from "./local-voice.mjs";
import { locales } from "./keys.mjs";
const [lane, requested, language = "ru"] = process.argv.slice(2);
const now = new Date(),
  week = requested || weekOf(now);
check(lanes.includes(lane) && weekOf(week) === week, "invalid job");
const io = store(lane);
const json = async (key) => {
  const b = await io(key);
  return b && JSON.parse(b);
};
const save = (key, val) => io(key, Buffer.from(JSON.stringify(val)));
const chapter = process.env.STUDIO_CHAPTER;
if (chapter)
  check(lane === "hsk-ai" && language === "uz", "invalid lesson route");
const { id, job, voiceId, profile, key } = chapter
  ? await (
      await import("./long-input.mjs")
    ).chapterInput(io, week, Number(chapter))
  : await prepare(io, lane, week, now, language, {
      source: process.env.STUDIO_SOURCE,
      decision: process.env.STUDIO_DECISION,
    });
const { story, narration } = job;
const asset = lane === "shop" ? await io("product") : null;
if (lane === "shop") await reference(asset);
console.log("Private issue", lane, week, id, story.shots.length, "beats");
check(
  profile.status === "approved" &&
    profile.ttsModel ===
      (language === "tg" ? "gemini-3.8-flash-tts" : "fish-audio/s3-pro:free") &&
    profile.locale === locales[language],
  "approved free voice unavailable",
);
let packet = await io(key + "/packet");
if (!packet) {
  let evidence = await json(voiceId + "/words");
  check(evidence || isWhisperSttAvailable(), "Whisper required before voice");
  let audio = await io(voiceId + "/voice");
  if (!audio) {
    check(!chapter, "missing saved chapter");
    audio = await reserveSpeech(
      profile,
      narration,
      (proof) =>
        save(voiceId + "/claim", {
          at: now.toISOString(),
          profile: profile.profileId,
          proof,
          maximumAdditionalCostMicros: 0,
          run: process.env.GITHUB_RUN_ID,
        }),
      { turns: story.speechTurns ?? null },
    );
    await io(voiceId + "/voice", audio);
    console.log("Saved new approved-profile voice");
  } else console.log("Reused saved voice");
  const audioSrc = "generated/studio-factory/" + voiceId + ".mp3";
  fs.mkdirSync("public/generated/studio-factory", { recursive: true });
  const file = "public/" + audioSrc;
  const ff = (args, input) =>
    execFileSync("ffmpeg", ["-v", "error", "-y", ...args], {
      input,
      maxBuffer: 8 * 1024 ** 2,
    });
  encodeTake(file, audio, profile);
  const audioDurationMs = durationMs(file),
    audioSha256 = fileHash(file);
  if (!evidence) {
    evidence = {
      audioSha256,
      ...(await inspectSpeech({
        job,
        audio,
        file,
        durationMs: audioDurationMs,
      })),
    };
    await save(voiceId + "/words", evidence);
  }
  check(evidence.audioSha256 === audioSha256, "audio changed");
  checkWords(narration, evidence.words, audioDurationMs);
  const plan = direct(story, {
    audioSrc,
    audioDurationMs,
    audioSha256,
    narration,
    words: evidence.words,
    image: asset ? "item.webp" : null,
    imageSha256: job.product?.image,
    liveEvents: { fps: 30 },
  });
  const mix = ff([
    ...soundArgs(file, plan.sound, plan.frames, plan.fps),
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-movflags",
    "empty_moov+frag_keyframe",
    "-f",
    "mp4",
    "pipe:1",
  ]);
  packet = Buffer.from(
    JSON.stringify({
      plan,
      mix: mix.toString("base64"),
      asset: asset?.toString("base64"),
    }),
  );
  await io(key + "/packet", packet);
}
const digest = sha(packet);
if (!(await io(digest + "/packet"))) await io(digest + "/packet", packet);
Object.assign(process.env, {
  STUDIO_FACTORY_PACKET: digest,
  STUDIO_FACTORY_LANE: lane,
  SLOT: String(lanes.indexOf(lane)),
});
console.log("Render packet", digest);
await import("./render.mjs");
const rawReceipt = await io(digest + "/receipt");
check(rawReceipt, "missing receipt");
const receipt = verifyMaster(
  packet,
  rawReceipt,
  await io(digest + "/master"),
  job,
);
console.log(
  "Verified private review",
  receipt.frames,
  receipt.sha256,
  "free route",
);
