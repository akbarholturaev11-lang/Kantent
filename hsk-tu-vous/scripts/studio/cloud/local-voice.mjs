import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { read, check } from "../base.mjs";
import { canonicalSpokenTtsText } from "../../voice-provider-pronunciation.mjs";
import {
  synthesizeOpenRouterWav,
  requireOpenRouterKey,
} from "../../openrouter-voice.mjs";
import {
  openRouterBackupKey,
  withOpenRouterBackup,
} from "../../voice-transport-backup.mjs";
import { readOpenRouterFreeVoiceRoute } from "../../../cloud/private-executor/openrouter-live-free-route.mjs";
import { locales, lanes } from "./keys.mjs";

export function voiceFor(lane, language) {
  check(
    Object.hasOwn(locales, language) && lanes.includes(lane),
    "invalid production route",
  );
  const dir =
    "content/" + (language === "ru" ? "" : "locales/" + language + "/");
  if (language === "tg" && lane !== "hsk-ai") {
    const base = read(dir + "voice-profile.json");
    const shop = read("content/shop/channel-pacing.json").voiceProfiles.tg;
    // The owner selected Puck for the private Tajik expert pilot only.
    // No change to the separate Expert publication profile or approval.
    check(
      shop.status === "approved" &&
        shop.voiceName === "Puck" &&
        shop.ttsModel === base.ttsModel &&
        shop.provider === base.provider,
      "review Puck selection",
    );
    const expertProfile =
      lane === "professional"
        ? read(dir + "expert-voice-profile.json")
        : null;
    const backupTransport =
      lane === "professional" &&
      expertProfile?.backupTransport === "openrouter"
        ? "openrouter"
        : undefined;
    return {
      profileId: "tg-" + lane + "-puck-review-v1",
      status: shop.status,
      locale: base.locale,
      voiceName: shop.voiceName,
      ttsModel: shop.ttsModel,
      provider: shop.provider,
      mp3BitrateKbps: base.mp3BitrateKbps,
      sampleRateHz: base.sampleRateHz,
      channels: base.channels,
      ...(backupTransport ? { backupTransport } : {}),
      scope: "private-review",
    };
  }
  return read(
    dir + (lane === "professional" ? "expert-" : "") + "voice-profile.json",
  );
}

export async function tajikSpeech(profile, text, key, send = fetch) {
  check(
    key &&
      profile.locale === "tg-TJ" &&
      profile.ttsModel === "gemini-3.8-flash-tts" &&
      ["Kore", "Puck"].includes(profile.voiceName),
    "Tajik free route missing",
  );
  const response = await send(
    "https://generativelanguage.googleapis.com/v1beta/interactions",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(120000),
      headers: {
        "x-goog-api-key": key,
        "Content-Type": "application/json",
        "Api-Revision": "2026-05-20",
      },
      body: JSON.stringify({
        model: profile.ttsModel,
        input: [{ type: "user_input", content: [{ type: "text", text }] }],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice: profile.voiceName }] },
      }),
    },
  );
  if (!response.ok) {
    const body =
      response.status === 400 ? await response.text().catch(() => "") : "";
    const regionBlocked =
      /User location is not supported for the API use/i.test(body);
    const err = Error(
      "Tajik voice HTTP " +
        response.status +
        (regionBlocked
          ? ": User location is not supported for the API use"
          : ""),
    );
    err.httpStatus = response.status;
    throw err;
  }
  const data = await response.json();
  const blocks = (data.steps ?? [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .filter((b) => b.type === "audio" && b.data);
  const bytes = Buffer.from(
    data.output_audio?.data ?? blocks.at(-1)?.data ?? "",
    "base64",
  );
  check(
    bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WAVE" &&
      bytes.length > 44,
    "invalid Tajik take",
  );
  return bytes;
}

/**
 * Trims outer dead air on each spoken character turn, normalizes loudness to
 * consistent -16 LUFS so distinct voices sit at equal perceived volume, and
 * stitches them with a natural dialogue pause into one 24kHz mono RIFF WAV.
 */
export function stitchSpeechTurns(
  turnWavs,
  { sampleRateHz = 24000, gapMs = 180 } = {},
) {
  check(Array.isArray(turnWavs) && turnWavs.length > 0, "speech turns required");
  if (turnWavs.length === 1) return turnWavs[0];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kantent-multivoice-"));
  try {
    const normalized = [];
    for (let i = 0; i < turnWavs.length; i++) {
      const raw = path.join(dir, `raw-${i}.wav`);
      const normOut = path.join(dir, `turn-${i}.wav`);
      fs.writeFileSync(raw, turnWavs[i]);
      const probeDur = (file) =>
        Number(
          execFileSync(
            "ffprobe",
            [
              "-v",
              "error",
              "-show_entries",
              "format=duration",
              "-of",
              "default=noprint_wrappers=1:nokey=1",
              file,
            ],
            { encoding: "utf8" },
          ).trim(),
        );
      // Trim only outer dead air via forward+reverse silenceremove, leaving
      // natural interior pauses intact; fall back to untrimmed if very short.
      const trimmed = path.join(dir, `trim-${i}.wav`);
      execFileSync(
        "ffmpeg",
        [
          "-y",
          "-v",
          "error",
          "-i",
          raw,
          "-af",
          "silenceremove=start_periods=1:start_silence=0.02:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_silence=0.02:start_threshold=-45dB,areverse",
          "-ar",
          String(sampleRateHz),
          "-ac",
          "1",
          "-c:a",
          "pcm_s16le",
          trimmed,
        ],
        { stdio: "pipe", maxBuffer: 16 * 1024 ** 2 },
      );
      const srcForNorm = probeDur(trimmed) >= 0.18 ? trimmed : raw;
      const srcDur = probeDur(srcForNorm);
      const fadeOutStart = Math.max(0, srcDur - 0.012).toFixed(3);
      execFileSync(
        "ffmpeg",
        [
          "-y",
          "-v",
          "error",
          "-i",
          srcForNorm,
          "-af",
          `loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:d=0.01,afade=t=out:st=${fadeOutStart}:d=0.01`,
          "-ar",
          String(sampleRateHz),
          "-ac",
          "1",
          "-c:a",
          "pcm_s16le",
          normOut,
        ],
        { stdio: "pipe", maxBuffer: 16 * 1024 ** 2 },
      );
      normalized.push(normOut);
    }

    const gapFile = path.join(dir, "gap.wav");
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        `anullsrc=r=${sampleRateHz}:cl=mono:d=${(gapMs / 1000).toFixed(3)}`,
        "-ar",
        String(sampleRateHz),
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        gapFile,
      ],
      { stdio: "pipe" },
    );

    const args = ["-y", "-v", "error"];
    const inputs = [];
    for (let i = 0; i < normalized.length; i++) {
      args.push("-i", normalized[i]);
      inputs.push(`[${inputs.length}:a]`);
      if (i + 1 < normalized.length) {
        args.push("-i", gapFile);
        inputs.push(`[${inputs.length}:a]`);
      }
    }
    const merged = path.join(dir, "merged.wav");
    args.push(
      "-filter_complex",
      `${inputs.join("")}concat=n=${inputs.length}:v=0:a=1`,
      "-ar",
      String(sampleRateHz),
      "-ac",
      "1",
      "-c:a",
      "pcm_s16le",
      merged,
    );
    execFileSync("ffmpeg", args, { stdio: "pipe", maxBuffer: 32 * 1024 ** 2 });
    const bytes = fs.readFileSync(merged);
    check(
      bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WAVE" &&
        bytes.length > 44,
      "invalid stitched multi-speaker wav",
    );
    return bytes;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export async function reserveSpeech(
  profile,
  narration,
  claim,
  {
    env = process.env,
    send = fetch,
    turns = null,
    synthesize = synthesizeOpenRouterWav,
    synthesizeBackup = synthesizeOpenRouterWav,
    readFreeRoute = readOpenRouterFreeVoiceRoute,
    stitch = stitchSpeechTurns,
  } = {},
) {
  const text = canonicalSpokenTtsText(
    narration,
    profile.locale,
    profile.locale !== "tg-TJ",
  );
  if (profile.locale === "tg-TJ") {
    const key = env.GEMINI_API_KEY;
    check(
      key && env.STUDIO_TG_FREE_TIER === "confirmed-primary",
      "Free Tier primary required",
    );
    // Validate backup credentials BEFORE writing the one-shot R2 claim lock.
    const backupKey =
      profile.backupTransport === "openrouter"
        ? openRouterBackupKey(env, "gemini-direct")
        : null;
    await claim("owner-confirmed-primary-free-tier");
    return withOpenRouterBackup({
      stage: "tts",
      enabled: Boolean(backupKey),
      onFallback: (event) =>
        console.warn("VOICE_TRANSPORT_FALLBACK " + JSON.stringify(event)),
      primary: () => tajikSpeech(profile, text, key, send),
      backup: () =>
        synthesizeBackup({
          apiKey: backupKey,
          model: profile.ttsModel,
          voice: profile.voiceName,
          text,
          style: profile.spokenStyle ?? "",
          channels: profile.channels ?? 1,
          sampleRateHz: profile.sampleRateHz ?? 24000,
          maxAttempts: 1,
        }),
    });
  }
  const apiKey = env.OPENROUTER_API_KEY?.trim() || requireOpenRouterKey();
  const proof = await readFreeRoute({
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
  if (Array.isArray(turns) && turns.length > 0) {
    check(
      turns.every(
        (t) =>
          t &&
          typeof t.speaker === "string" &&
          t.speaker.trim() &&
          typeof t.voiceName === "string" &&
          t.voiceName.trim() &&
          typeof t.text === "string" &&
          t.text.trim(),
      ),
      "invalid multi-speaker speech turns",
    );
    check(
      turns.map((t) => t.text).join(" ") === narration,
      "speech turns narration mismatch",
    );
    await claim(proof.providerReadbackSha256);
    const turnWavs = [];
    for (const turn of turns) {
      const turnText = canonicalSpokenTtsText(
        turn.text,
        profile.locale,
        profile.locale !== "tg-TJ",
      );
      const wav = await synthesize({
        apiKey,
        model: profile.ttsModel,
        voice: turn.voiceName,
        text: turnText,
        style: profile.spokenStyle ?? "",
        channels: profile.channels ?? 1,
        sampleRateHz: profile.sampleRateHz ?? 24000,
        maxAttempts: 2,
      });
      turnWavs.push(wav);
    }
    return stitch(turnWavs, { sampleRateHz: profile.sampleRateHz ?? 24000 });
  }
  await claim(proof.providerReadbackSha256);
  return synthesize({
    apiKey,
    model: profile.ttsModel,
    voice: profile.voiceName,
    text,
    style: profile.spokenStyle,
    channels: profile.channels,
    sampleRateHz: profile.sampleRateHz,
    ...(profile.locale === "uz-UZ" ? { speed: 1.12 } : {}),
    maxAttempts: 1,
  });
}
