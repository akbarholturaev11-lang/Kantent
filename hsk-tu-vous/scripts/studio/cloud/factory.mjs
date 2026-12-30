import fs from "node:fs";
import { execFileSync } from "node:child_process";
import {
  check,
  checkWords,
  sha,
  read,
  hash,
  fileHash,
  durationMs,
  root,
  norm,
} from "../base.mjs";
import { summary } from "../learning-sync.mjs";
import { issue, weekOf, reference, lanes } from "./issue.mjs";
import { store } from "./factory-store.mjs";
import { direct } from "../stage-plan.mjs";
import { soundArgs } from "../sound.mjs";
import {
  transcribeWithWhisper,
  isWhisperSttAvailable,
} from "../../whisper-stt.mjs";
import {
  synthesizeOpenRouterWav,
  requireOpenRouterKey,
} from "../../openrouter-voice.mjs";
import { readOpenRouterFreeVoiceRoute } from "../../../cloud/private-executor/openrouter-live-free-route.mjs";
const [lane, requested] = process.argv.slice(2);
const now = new Date(),
  week = requested || weekOf(now);
check(lanes.includes(lane) && weekOf(week) === week, "invalid job");
const io = store(lane);
const json = async (key) => {
  const b = await io(key);
  return b && JSON.parse(b);
};
const save = (key, val) => io(key, Buffer.from(JSON.stringify(val)));
const id = hash(["private-ru-v1", lane, week]);
const asset = lane === "shop" ? await io("product") : null;
const product = asset ? await reference(asset) : null;
check(lane !== "shop" || product, "missing approved product");
let job = await json(id + "/script");
if (!job) {
  const data = summary(root, now);
  job = {
    ...issue(lane, week, data),
    created: now.toISOString(),
    source: process.env.GITHUB_SHA,
    feedbackAt: data.coverage?.asOf,
    product,
  };
  await save(id + "/script", job);
}
const { story, narration } = job;
check(
  story.direction === lane &&
    story.language === "ru" &&
    story.scriptHash === hash(narration) &&
    job.week === week,
  "script identity",
);
console.log("Private issue", lane, week, id, story.shots.length, "beats");
const profile = read(
  "content/" +
    (lane === "professional" ? "expert-" : "") +
    "voice-profile.json",
);
check(
  profile.status === "approved" &&
    profile.ttsModel === "fish-audio/s3-pro:free" &&
    profile.locale === "ru-RU",
  "approved free voice unavailable",
);
const voiceId = hash([narration, profile.profileId]);
const key = hash([story, voiceId, product?.image, "v1"]);
let packet = await io(key + "/packet");
if (!packet) {
  check(isWhisperSttAvailable(), "Whisper required before voice");
  let audio = await io(voiceId + "/voice");
  if (!audio) {
    const apiKey = requireOpenRouterKey();
    const proof = await readOpenRouterFreeVoiceRoute({
      OPENROUTER_API_KEY: apiKey,
      KANTENT_CURRENT_VOICE_PROVIDER_STAGE: "1",
    });
    check(
      proof?.expiresMs > Date.now() &&
        proof.routes.some(
          (r) =>
            r.locale === profile.locale &&
            r.model === profile.ttsModel &&
            r.maximumAdditionalCostMicros === 0,
        ),
      "free route unavailable",
    );
    // The claim is write-once, even for the same bytes. An unknown external
    // outcome requires reconciliation, never automatic generation again.
    await save(voiceId + "/claim", {
      at: now.toISOString(),
      profile: profile.profileId,
      proof: proof.providerReadbackSha256,
      maximumAdditionalCostMicros: 0,
      run: process.env.GITHUB_RUN_ID,
    });
    audio = await synthesizeOpenRouterWav({
      apiKey,
      model: profile.ttsModel,
      voice: profile.voiceName,
      text: narration,
      style: profile.spokenStyle,
      channels: profile.channels,
      sampleRateHz: profile.sampleRateHz,
      maxAttempts: 1,
    });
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
  ff(
    [
      "-i",
      "pipe:0",
      "-c:a",
      "libmp3lame",
      "-b:a",
      profile.mp3BitrateKbps + "k",
      file,
    ],
    audio,
  );
  const audioDurationMs = durationMs(file),
    audioSha256 = fileHash(file);
  let evidence = await json(voiceId + "/words");
  if (!evidence) {
    const result = await transcribeWithWhisper({
      audioPath: file,
      language: "ru",
      prompt: narration,
    });
    const words = result.wordAnnotations.map((w) => ({
      text: w.text,
      startMs: Math.round(parseFloat(w.startOffset) * 1000),
      endMs: Math.round(parseFloat(w.endOffset) * 1000),
    }));
    if (norm(words.map((w) => w.text).join("")) !== norm(narration))
      console.log("Transcript differs", words.length, "words");
    checkWords(narration, words, audioDurationMs);
    evidence = { audioSha256, words };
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
    imageSha256: product?.image,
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
const receipt = await json(digest + "/receipt");
check(
  receipt?.input === digest &&
    receipt.frames === JSON.parse(packet).plan.frames &&
    sha(await io(digest + "/master")) === receipt.sha256,
  "master missing or mismatched",
);
console.log(
  "Verified private review",
  receipt.frames,
  receipt.sha256,
  "USD 0 provider cost",
);
