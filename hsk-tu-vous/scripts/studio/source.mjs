import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  readJson,
  atomicJson,
  withPublicationLock,
} from "../publication-control.mjs";
import { planShopProductPack } from "../shop-factory/plan-format-pack.mjs";
import { validateProductEligibility } from "../shop-factory/shop-qa-gates.mjs";
import {
  FISH_AUDIO_FREE_TTS_MODELS,
  requireOpenRouterKey,
  synthesizeOpenRouterWav,
} from "../openrouter-voice.mjs";
import { transcribeWithWhisper } from "../whisper-stt.mjs";
import { recordProviderUsage } from "../ai-usage.mjs";
import { voiceRuntime } from "../voice-runtime.mjs";
import {
  check,
  checkWords,
  durationMs,
  fileHash,
  hash,
  publicFile,
  read,
  root,
  sha,
} from "./base.mjs";

export * from "./base.mjs";
export { existingTake } from "./take.mjs";

export function shopItem(snapshot, formatId, language, now = Date.now()) {
  const {
    productPayload,
    mediaPayload,
    productImagePublicPath: image,
  } = snapshot;
  const { ok, offer, media } = validateProductEligibility(
    productPayload,
    mediaPayload,
  );
  check(
    ok &&
      Date.parse(snapshot.fetchedAt) <= now &&
      Date.parse(offer.observed_at) <= Date.parse(snapshot.fetchedAt) &&
      Date.parse(offer.expires_at) > now,
    "expired or unavailable offer",
  );
  const file = publicFile(image);
  check(
    media.some(
      (m) => m.sku_id === offer.sku.id && m.webp_sha256 === fileHash(file),
    ),
    "image, rights or SKU changed",
  );
  const plan = planShopProductPack({
    ...snapshot,
    locales: [language],
    packSize: snapshot.packSize ?? 24,
  });
  check(plan.ok, plan.stage);
  const item = plan.pack.items.find((i) => i.formatId === formatId);
  check(item?.qa.ok, "SHOP format not eligible");
  item.imageSha256 = fileHash(file);
  return item;
}
// Reuse only the exact SHOP pilot recording and its measured DTW sidecar.
// A missing or superseded recording never triggers a billable Gemini request.
export function validatePuckTake(item, proof, audioSha256, audioDurationMs) {
  const profile = read("content/shop/channel-pacing.json").voiceProfiles.tg;
  check(
    item.locale === "tg" &&
      item.voiceMode === "voiced" &&
      profile.status === "approved" &&
      proof.voiceName === profile.voiceName &&
      proof.ttsModel === profile.ttsModel &&
      proof.sttProvider === profile.sttProvider &&
      proof.sttCostUsd === 0 &&
      proof.audioSha256 === audioSha256 &&
      /^[a-f0-9]{64}$/.test(audioSha256),
    "SHOP take or voice profile changed",
  );
  check(
    proof.anchoredRatio === 1 &&
      proof.anchoredCount === proof.totalWords &&
      proof.words.length === proof.totalWords,
    "SHOP needs verified word anchors",
  );
  const words = proof.words.map((w) => {
    check(
      Number.isFinite(w.start) &&
        Number.isFinite(w.end) &&
        (w.source === "whisper-dtw-tg" || w.source === "whisper-dtw-zh"),
      "unverified SHOP timing",
    );
    return {
      text: w.text,
      startMs: Math.round(w.start * 1000),
      endMs: Math.round(w.end * 1000),
    };
  });
  checkWords(item.narration, words, audioDurationMs);
  return {
    audioSha256,
    audioDurationMs,
    words,
    profile: profile.voiceName,
    narration: item.narration,
  };
}

export async function shopTake(item, generate = false) {
  if (item.locale === "tg") {
    const audioSrc =
      "generated/shop/" +
      item.packId +
      "/" +
      item.formatId.toLowerCase() +
      "-tg.mp3";
    const mp3 = publicFile(audioSrc);
    const sidecar = mp3 + ".words.json";
    check(
      fs.realpathSync(sidecar) === sidecar,
      "unexpected SHOP transcript path",
    );
    const proof = readJson(sidecar);
    return {
      audioSrc,
      ...validatePuckTake(item, proof, fileHash(mp3), durationMs(mp3)),
    };
  }
  const profile = read("content/voice-profile.json");
  check(
    item.locale === "ru" &&
      item.voiceMode === "voiced" &&
      profile.status === "approved" &&
      profile.locale === "ru-RU" &&
      profile.transport === "openrouter" &&
      FISH_AUDIO_FREE_TTS_MODELS.has(profile.ttsModel),
    "approved free SHOP route required",
  );
  const text = item.narration;
  const key = hash([profile, text]),
    dir = path.join(root, "review/studio/voices", key);
  return withPublicationLock(
    dir,
    async () => {
      const wav = dir + "/take.wav",
        audioSrc = "generated/shop/" + key + ".mp3",
        mp3 = path.join(root, "public", audioSrc);
      const cues = dir + "/words.json",
        journal = dir + "/request.json";
      if (!fs.existsSync(wav)) {
        check(
          !fs.existsSync(journal) &&
            !fs.existsSync(mp3) &&
            !fs.existsSync(cues),
          "unresolved voice request, reconcile before continuing",
        );
        check(
          generate,
          "missing take, enable --free-voice for new SHOP script",
        );
        check(voiceRuntime().executable, "local Whisper required before TTS");
        const apiKey = requireOpenRouterKey();
        const { readOpenRouterFreeVoiceRoute } =
          await import("../../cloud/private-executor/openrouter-live-free-route.mjs");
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
          "free route unavailable or daily limit reached",
        );
        atomicJson(journal, {
          key,
          model: profile.ttsModel,
          at: new Date().toISOString(),
          state: "requested",
        });
        const bytes = await synthesizeOpenRouterWav({
          apiKey,
          model: profile.ttsModel,
          voice: profile.voiceName,
          text,
          style: profile.spokenStyle,
          sampleRateHz: profile.sampleRateHz,
          channels: profile.channels,
          maxAttempts: 1,
          onUsage: (u) =>
            recordProviderUsage(root, {
              ...u,
              stage: "tts",
              provider: "openrouter",
              id: item.itemId,
              language: item.locale,
            }),
        });
        fs.writeFileSync(wav + ".tmp", bytes, { flag: "wx" });
        fs.renameSync(wav + ".tmp", wav);
        atomicJson(journal, {
          key,
          state: "saved",
          wav: sha(bytes),
          providerReadbackSha256: proof.providerReadbackSha256,
          maximumAdditionalCostMicros: 0,
          model: profile.ttsModel,
          at: new Date().toISOString(),
        });
      }
      check(
        readJson(journal).wav === fileHash(wav),
        "voice checkpoint mismatch",
      );
      if (!fs.existsSync(mp3)) {
        fs.mkdirSync(path.dirname(mp3), { recursive: true });
        execFileSync("ffmpeg", [
          "-loglevel",
          "error",
          "-y",
          "-i",
          wav,
          "-ar",
          String(profile.sampleRateHz),
          "-ac",
          String(profile.channels),
          "-b:a",
          profile.mp3BitrateKbps + "k",
          mp3 + ".tmp.mp3",
        ]);
        fs.renameSync(mp3 + ".tmp.mp3", mp3);
      }
      const audioSha256 = fileHash(mp3),
        audioDurationMs = durationMs(mp3);
      if (!fs.existsSync(cues)) {
        const result = await transcribeWithWhisper({
          audioPath: mp3,
          language: item.locale,
        });
        const words = result.wordAnnotations.map((w) => ({
          text: w.text,
          startMs: Math.round(parseFloat(w.startOffset) * 1000),
          endMs: Math.round(parseFloat(w.endOffset) * 1000),
        }));
        atomicJson(cues, { key, audioSha256, words });
      }
      const saved = readJson(cues);
      check(
        saved.key === key && saved.audioSha256 === audioSha256,
        "stale transcript",
      );
      checkWords(text, saved.words, audioDurationMs);
      return {
        audioSrc,
        audioSha256,
        audioDurationMs,
        words: saved.words,
        profile: profile.profileId,
        narration: text,
      };
    },
    { recover: true },
  );
}
