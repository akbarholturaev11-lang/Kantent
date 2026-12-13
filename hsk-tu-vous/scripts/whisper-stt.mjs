/**
 * Local free Whisper STT integration (`whisper-cli` / whisper.cpp) for Russian
 * narration and Mandarin recovery clips.
 *
 * Benchmark 2026-12-07 on saved RU & TG takes:
 * - Russian (`ru-RU`): 100% verbatim Russian accuracy and real measured word
 *   timestamps with zero API cost and no daily quota; Mandarin clips (`-l zh`)
 *   confirm Simplified Hanzi phrases inside verified gaps.
 * - Tajik (`tg-TJ`): Whisper drops/substitutes Tajik Cyrillic letters and
 *   switches scripts; Tajik remains on `gemini-3.5-transcribe`.
 */
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const DEFAULT_WHISPER_BINS = [
  "/opt/homebrew/bin/whisper-cli",
  "/usr/local/bin/whisper-cli",
];

const DEFAULT_WHISPER_MODEL_NAMES = [
  "ggml-large-v3-turbo-q5_0.bin",
  "ggml-large-v3-turbo.bin",
  "ggml-large-v3.bin",
];

function findExecutableInPath(name, env = process.env) {
  const pathEnv = env.PATH ?? "";
  for (const dir of pathEnv.split(path.delimiter).filter(Boolean)) {
    const candidate = path.join(dir, name);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function resolveWhisperConfig(env = process.env) {
  const binFromEnv = env.HSK_AI_WHISPER_BIN?.trim();
  const bin = binFromEnv
    ? (existsSync(binFromEnv) ? binFromEnv : null)
    : DEFAULT_WHISPER_BINS.find((p) => existsSync(p)) ?? findExecutableInPath("whisper-cli", env);

  const modelFromEnv = env.HSK_AI_WHISPER_MODEL?.trim();
  const home = env.HOME || os.homedir();
  const cacheDir = path.join(home, ".cache", "whisper");
  const model = modelFromEnv
    ? (existsSync(modelFromEnv) ? modelFromEnv : null)
    : DEFAULT_WHISPER_MODEL_NAMES.map((name) => path.join(cacheDir, name)).find((p) => existsSync(p)) ?? null;

  return { bin, model };
}

export function isWhisperSttAvailable(env = process.env) {
  const { bin, model } = resolveWhisperConfig(env);
  return Boolean(bin && model);
}

/**
 * Policy: use local free Whisper for Russian (`ru-RU`) whenever installed,
 * unless explicitly disabled (`HSK_AI_RU_STT_PROVIDER=gemini`).
 * Tajik (`tg-TJ`) stays on Gemini unless explicitly forced for testing.
 */
export function shouldUseWhisperStt({ locale, env = process.env } = {}) {
  if (!isWhisperSttAvailable(env)) return false;
  if (locale === "ru-RU") {
    return (env.HSK_AI_RU_STT_PROVIDER ?? "whisper").trim().toLowerCase() !== "gemini";
  }
  if (locale === "uz-UZ") {
    return (env.HSK_AI_UZ_STT_PROVIDER ?? "whisper").trim().toLowerCase() !== "gemini";
  }
  if (locale === "tg-TJ") {
    return (env.HSK_AI_TG_STT_PROVIDER ?? "gemini").trim().toLowerCase() === "whisper";
  }
  return false;
}

/** Uzbek Free Fish Audio has only a verified local STT path. Fail before any TTS if unavailable. */
export function resolveVoiceTranscriptionTransport({locale,apiProvider,env=process.env}) {
  if(shouldUseWhisperStt({locale,env}))return "whisper";
  if(locale==="uz-UZ")throw Error("Uzbek voice requires local Whisper STT; install whisper-cli and its model before TTS. No paid fallback.");
  return apiProvider;
}

export function parseWhisperTimestampMs(value) {
  const match = String(value ?? "").trim().match(/^(\d{2}):(\d{2}):(\d{2})[,.](\d{3})$/);
  if (!match) return Number.NaN;
  const [, hh, mm, ss, ms] = match;
  return ((Number(hh) * 60 + Number(mm)) * 60 + Number(ss)) * 1000 + Number(ms);
}

const HAS_WORD_CHARS = /[\p{L}\p{N}]/u;

export function needsTrailingSilencePad(durationSec, chunkSec = 30, minTailSec = 1) {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return false;
  if (durationSec < minTailSec) return true;
  const tailSec = durationSec % chunkSec;
  return tailSec > 0 && tailSec < minTailSec;
}

export function extractWhisperWordAnnotations(
  payload,
  { maxStartMs = Number.POSITIVE_INFINITY } = {},
) {
  const items = Array.isArray(payload?.transcription) ? payload.transcription : [];
  const annotations = [];
  for (const item of items) {
    // whisper.cpp -ml 1 splits multi-byte Uzbek apostrophes (U+2018/U+02BB) into U+201F/U+2021/U+2027 between letters.
    const rawText = String(item?.text ?? "").trim().replace(/(?<=\p{L})[\u201F\u2021\u2027](?=\p{L})/gu, "'");
    if (!rawText || !HAS_WORD_CHARS.test(rawText)) continue;
    const startMs = parseWhisperTimestampMs(item?.timestamps?.from);
    const endMs = parseWhisperTimestampMs(item?.timestamps?.to);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs < 0) continue;
    if (Number.isFinite(maxStartMs) && startMs >= maxStartMs) continue;
    const boundedEndMs = Number.isFinite(maxStartMs) ? Math.min(endMs, maxStartMs) : endMs;
    annotations.push({
      text: rawText,
      startOffset: (startMs / 1000).toFixed(3) + "s",
      endOffset: (Math.max(boundedEndMs, startMs + 1) / 1000).toFixed(3) + "s",
    });
  }
  return annotations;
}

export function whisperLanguageCode(code) {
  const value = String(code ?? "").toLowerCase();
  if (value.startsWith("cmn") || value.startsWith("zh")) return "zh";
  if (value.startsWith("ru")) return "ru";
  if (value.startsWith("tg")) return "tg";
  if (value.startsWith("uz")) return "uz";
  return "auto";
}

function runWhisperCli(bin, args, { env } = {}) {
  const result = spawnSync(bin, args, {
    env,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return result;
}

function buildWhisperArgs({ model, wavPath, lang, prompt, outPrefix, dtw, noGpu }) {
  return [
    ...(noGpu ? ["-ng"] : []),
    ...(dtw ? ["-nfa", "-dtw", "large.v3.turbo"] : []),
    "-sns",
    "-m", model,
    "-f", wavPath,
    "-l", lang,
    "-ml", "1",
    "-sow",
    "-ojf",
    "-of", outPrefix,
    ...(prompt ? ["--prompt", prompt] : []),
  ];
}

/**
 * Transcribe a saved audio file locally using `whisper-cli` (no network, zero
 * cost). Pads short sub-1s trailing chunks at the end (without shifting word
 * timings) so whisper.cpp DTW never trips `filter_width < a->ne[2]`, falls
 * back to `-ng` (CPU) when Metal GPU allocation fails, and retries without DTW
 * if a DTW pass still fails.
 */
export async function transcribeWithWhisper({
  audioPath,
  language = "ru",
  prompt = "",
  dtw = true,
  ffmpegRuntime,
  env = process.env,
}) {
  const { bin, model } = resolveWhisperConfig(env);
  if (!bin || !model) {
    throw new Error("Local Whisper STT is unavailable: install whisper-cli and a ggml model in ~/.cache/whisper.");
  }
  const ffmpeg = ffmpegRuntime?.ffmpegPath ?? "ffmpeg";
  const ffmpegEnv = ffmpegRuntime?.env ?? env;
  const lang = whisperLanguageCode(language);
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "hsk-whisper-stt-"));
  try {
    const wav16k = path.join(tmpDir, "input-16k.wav");
    execFileSync(
      ffmpeg,
      ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", audioPath, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav16k],
      { env: ffmpegEnv, stdio: ["ignore", "pipe", "pipe"] },
    );
    const wavStat = await fs.stat(wav16k);
    const rawDurationSec = Math.max(0, (wavStat.size - 44) / 32000);
    const rawDurationMs = rawDurationSec > 0 ? Math.round(rawDurationSec * 1000) : Number.POSITIVE_INFINITY;
    let transcribePath = wav16k;
    if (needsTrailingSilencePad(rawDurationSec)) {
      const boundarySec = Math.floor(rawDurationSec / 30) * 30;
      let trimSilentTail = false;
      if (boundarySec > 0) {
        const wavBytes = await fs.readFile(wav16k);
        const startByte = 44 + boundarySec * 32000;
        let peak = 0;
        for (let offset = startByte; offset + 1 < wavBytes.length; offset += 2) {
          const abs = Math.abs(wavBytes.readInt16LE(offset));
          if (abs > peak) peak = abs;
        }
        // Only silence past a 30s chunk boundary: trimming avoids a <1s DTW crash AND avoids 2nd-chunk hallucinations.
        trimSilentTail = peak < 328;
      }
      if (trimSilentTail) {
        const trimmedWav = path.join(tmpDir, "input-16k-trimmed.wav");
        execFileSync(
          ffmpeg,
          ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", wav16k, "-t", String(boundarySec), "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", trimmedWav],
          { env: ffmpegEnv, stdio: ["ignore", "pipe", "pipe"] },
        );
        transcribePath = trimmedWav;
      } else {
        // End-only silence pad leaves 0..rawDurationMs timestamps untouched while keeping chunk tails >= filter_width.
        const paddedWav = path.join(tmpDir, "input-16k-padded.wav");
        execFileSync(
          ffmpeg,
          ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", wav16k, "-af", "apad=pad_dur=1", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", paddedWav],
          { env: ffmpegEnv, stdio: ["ignore", "pipe", "pipe"] },
        );
        transcribePath = paddedWav;
      }
    }
    const outPrefix = path.join(tmpDir, "out");
    const outJsonPath = outPrefix + ".json";
    const attempts = [
      { dtw, noGpu: false },
      { dtw, noGpu: true },
      ...(dtw ? [{ dtw: false, noGpu: false }, { dtw: false, noGpu: true }] : []),
    ];
    let lastRun = null;
    let metalBlocked = false;
    for (const mode of attempts) {
      if (!mode.noGpu && metalBlocked) continue;
      await fs.rm(outJsonPath, { force: true });
      const args = buildWhisperArgs({ model, wavPath: transcribePath, lang, prompt, outPrefix, ...mode });
      lastRun = runWhisperCli(bin, args, { env });
      if (lastRun.status === 0 && existsSync(outJsonPath)) break;
      if (String(lastRun.stderr ?? "").includes("ggml_metal")) metalBlocked = true;
    }
    if (!lastRun || lastRun.status !== 0 || !existsSync(outJsonPath)) {
      const stderr = String(lastRun?.stderr ?? "").slice(-600);
      throw new Error(`Local whisper-cli failed (status ${lastRun?.status ?? "unknown"}): ${stderr}`);
    }
    const payload = JSON.parse(await fs.readFile(outJsonPath, "utf8"));
    const wordAnnotations = extractWhisperWordAnnotations(payload, { maxStartMs: rawDurationMs });
    if (!wordAnnotations.length) {
      return { transcript: "", wordAnnotations: [] };
    }
    return {
      transcript: wordAnnotations.map((w) => w.text).join(" "),
      wordAnnotations,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}
