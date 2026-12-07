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
  if (locale === "tg-TJ") {
    return (env.HSK_AI_TG_STT_PROVIDER ?? "gemini").trim().toLowerCase() === "whisper";
  }
  return false;
}

export function parseWhisperTimestampMs(value) {
  const match = String(value ?? "").trim().match(/^(\d{2}):(\d{2}):(\d{2})[,.](\d{3})$/);
  if (!match) return Number.NaN;
  const [, hh, mm, ss, ms] = match;
  return ((Number(hh) * 60 + Number(mm)) * 60 + Number(ss)) * 1000 + Number(ms);
}

const HAS_WORD_CHARS = /[\p{L}\p{N}]/u;

export function extractWhisperWordAnnotations(payload) {
  const items = Array.isArray(payload?.transcription) ? payload.transcription : [];
  const annotations = [];
  for (const item of items) {
    const rawText = String(item?.text ?? "").trim();
    if (!rawText || !HAS_WORD_CHARS.test(rawText)) continue;
    const startMs = parseWhisperTimestampMs(item?.timestamps?.from);
    const endMs = parseWhisperTimestampMs(item?.timestamps?.to);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs < 0) continue;
    annotations.push({
      text: rawText,
      startOffset: (startMs / 1000).toFixed(3) + "s",
      endOffset: (Math.max(endMs, startMs + 1) / 1000).toFixed(3) + "s",
    });
  }
  return annotations;
}

export function whisperLanguageCode(code) {
  const value = String(code ?? "").toLowerCase();
  if (value.startsWith("cmn") || value.startsWith("zh")) return "zh";
  if (value.startsWith("ru")) return "ru";
  if (value.startsWith("tg")) return "tg";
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

/**
 * Transcribe a saved audio file locally using `whisper-cli` (no network, zero
 * cost). Automatically falls back to `-ng` (CPU) if Metal GPU buffer init fails
 * inside restricted sandboxes.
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
    const outPrefix = path.join(tmpDir, "out");
    const baseArgs = [
      "-nfa",
      "-dtw", "large.v3.turbo",
      "-m", model,
      "-f", wav16k,
      "-l", lang,
      "-ml", "1",
      "-sow",
      "-ojf",
      "-of", outPrefix,
      ...(prompt ? ["--prompt", prompt] : []),
    ];
    let run = runWhisperCli(bin, baseArgs, { env });
    const outJsonPath = outPrefix + ".json";
    if (run.status !== 0 || !existsSync(outJsonPath)) {
      // Retry once with -ng (CPU) in case Metal GPU allocation is blocked (e.g. sandbox).
      run = runWhisperCli(bin, ["-ng", ...baseArgs], { env });
    }
    if (run.status !== 0 || !existsSync(outJsonPath)) {
      const stderr = String(run.stderr ?? "").slice(-600);
      throw new Error(`Local whisper-cli failed (status ${run.status}): ${stderr}`);
    }
    const payload = JSON.parse(await fs.readFile(outJsonPath, "utf8"));
    const wordAnnotations = extractWhisperWordAnnotations(payload);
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
