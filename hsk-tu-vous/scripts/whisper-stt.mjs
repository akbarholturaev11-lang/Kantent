/**
 * Local free Whisper STT integration (`whisper-cli` / whisper.cpp) for Russian,
 * Uzbek, Tajik (via script-aligned DTW in `./tajik-whisper-align.mjs`), and
 * Mandarin recovery clips.
 *
 * Benchmark 2026-12-28 (owner-approved migration):
 * - Russian (`ru-RU`) & Uzbek (`uz-UZ`): local `whisper-cli` at $0.00.
 * - Tajik (`tg-TJ`): local `whisper-cli -nfa -dtw large.v3.turbo` with
 *   silence-bounded chunking + script-isolated monotonic alignment
 *   (`alignTajikAudioWithWhisper`) achieves ~52.8ms median error across 5 real
 *   TJ+ZH lessons and 100% (26/26) on SHOP TJ audio at $0.00 with acoustic
 *   omission detection; `HSK_AI_TG_STT_PROVIDER=gemini` stays available as an
 *   explicit fallback when local Whisper is unavailable or overridden.
 */
import fs from "node:fs/promises";
import { accessSync,constants,statSync,existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { alignTajikAudioWithWhisper } from "./tajik-whisper-align.mjs";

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
  try {
    if(!bin||!model||!statSync(bin).isFile()||!statSync(model).isFile()||statSync(model).size===0)return false;
    accessSync(bin,constants.X_OK);
    accessSync(model,constants.R_OK);
    return true;
  }catch{return false;}
}

/**
 * Policy: use local free Whisper for Russian (`ru-RU`), Uzbek (`uz-UZ`), and
 * Tajik (`tg-TJ`, via DTW forced alignment) whenever installed, unless
 * explicitly disabled via `HSK_AI_<LANG>_STT_PROVIDER=gemini`.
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
    return (env.HSK_AI_TG_STT_PROVIDER ?? "whisper").trim().toLowerCase() !== "gemini";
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

export function hasWhisperRepetitionLoop(wordAnnotations, minStreak = 4) {
  let prev = "";
  let streak = 0;
  for (const w of wordAnnotations ?? []) {
    const norm = String(w?.text ?? "").toLocaleLowerCase("und").replace(/[^\p{L}\p{N}]+/gu, "");
    if (!norm) continue;
    if (norm === prev) {
      streak += 1;
      if (streak >= minStreak) return true;
    } else {
      prev = norm;
      streak = 1;
    }
  }
  return false;
}

export function extractWhisperWordAnnotations(
  payload,
  { maxStartMs = Number.POSITIVE_INFINITY } = {},
) {
  const items = Array.isArray(payload?.transcription) ? payload.transcription : [];
  const raw = [];
  for (const item of items) {
    // whisper.cpp -ml 1 splits multi-byte Uzbek apostrophes (U+2018/U+02BB) into U+201F/U+2021/U+2027 between letters.
    const rawText = String(item?.text ?? "").trim().replace(/(?<=\p{L})[\u201F\u2021\u2027](?=\p{L})/gu, "'");
    if (!rawText || !HAS_WORD_CHARS.test(rawText)) continue;
    const startMs = parseWhisperTimestampMs(item?.timestamps?.from);
    const endMs = parseWhisperTimestampMs(item?.timestamps?.to);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs < 0) continue;
    const dtwMs = Array.isArray(item?.tokens)
      ? item.tokens
        .map((t) => Number(t?.t_dtw))
        .filter((v) => Number.isFinite(v) && v > 0)
        .map((v) => Math.round(v * 10))
      : [];
    raw.push({
      text: rawText,
      startMs,
      endMs,
      dtwStartMs: dtwMs.length ? Math.min(...dtwMs) : Number.NaN,
      dtwEndMs: dtwMs.length ? Math.max(...dtwMs) : Number.NaN,
    });
  }
  // When whisper-cli runs with -dtw, token-level t_dtw gives the real acoustic
  // alignment even when a long prompted segment linearly drifts timestamps.from/to
  // by >1s. Use t_dtw whenever >=80% of words have valid, monotonic DTW timings.
  const dtwValidCount = raw.filter((w) => Number.isFinite(w.dtwStartMs)).length;
  let useDtw = raw.length > 0 && dtwValidCount >= Math.ceil(raw.length * 0.8);
  if (useDtw) {
    let lastDtw = -1;
    for (const w of raw) {
      if (!Number.isFinite(w.dtwStartMs)) continue;
      if (lastDtw >= 0 && w.dtwStartMs < lastDtw - 200) { useDtw = false; break; }
      lastDtw = Math.max(lastDtw, w.dtwStartMs);
    }
  }
  const annotations = [];
  let prevEndMs = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const w = raw[i];
    let startMs = w.startMs;
    let endMs = w.endMs;
    if (useDtw && Number.isFinite(w.dtwStartMs)) {
      let nextDtwStartMs = Number.NaN;
      for (let j = i + 1; j < raw.length; j += 1) {
        if (Number.isFinite(raw[j].dtwStartMs)) { nextDtwStartMs = raw[j].dtwStartMs; break; }
      }
      startMs = Math.max(prevEndMs, w.dtwStartMs);
      const naturalEnd = Math.max(w.dtwEndMs + 180, startMs + 80);
      endMs = Number.isFinite(nextDtwStartMs) && nextDtwStartMs > startMs
        ? Math.min(nextDtwStartMs, naturalEnd)
        : Math.max(naturalEnd, w.endMs);
    }
    if (Number.isFinite(maxStartMs) && startMs >= maxStartMs) continue;
    const boundedEndMs = Number.isFinite(maxStartMs) ? Math.min(endMs, maxStartMs) : endMs;
    const finalEndMs = Math.max(boundedEndMs, startMs + 1);
    prevEndMs = useDtw ? finalEndMs : prevEndMs;
    annotations.push({
      text: w.text,
      startOffset: (startMs / 1000).toFixed(3) + "s",
      endOffset: (finalEndMs / 1000).toFixed(3) + "s",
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
  rawDtw = false,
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
  // Owner 2026-12-28: Tajik uses local free DTW forced alignment against the
  // canonical script (100% Tajik Cyrillic spelling + real acoustic timestamps
  // + real omission detection; unspoken words stay absent for the exact gate).
  if (!rawDtw && lang === "tg" && String(prompt ?? "").trim() && dtw) {
    const aligned = await alignTajikAudioWithWhisper({
      audioPath,
      scriptText: prompt,
      ffmpegRuntime,
      env,
    });
    return {
      transcript: aligned.wordAnnotations.map((w) => w.text).join(" "),
      wordAnnotations: aligned.wordAnnotations,
      tajikAlignment: {
        provider: aligned.provider,
        costUsd: aligned.costUsd,
        anchoredCount: aligned.anchoredCount,
        totalWords: aligned.totalWords,
        anchoredRatio: aligned.anchoredRatio,
        hanziRecovered: aligned.hanziRecovered,
        unmatchedWords: aligned.unmatchedWords,
      },
    };
  }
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
    const rawDurationMs = rawDurationSec > 0 ? Math.floor(rawDurationSec * 1000) : Number.POSITIVE_INFINITY;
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
    const runPass = async (passPrompt) => {
      let lastRun = null;
      let metalBlocked = false;
      for (const mode of attempts) {
        if (!mode.noGpu && metalBlocked) continue;
        await fs.rm(outJsonPath, { force: true });
        const args = buildWhisperArgs({ model, wavPath: transcribePath, lang, prompt: passPrompt, outPrefix, ...mode });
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
      // Studio compares *unmapped* acoustic points with a second decoder.
      // Keep them paired with the selected pass, including on a loop retry.
      const points = rawDtw ? (payload.transcription ?? []).flatMap((item) =>
        (item.tokens ?? []).filter((t) => t.t_dtw > 0 && HAS_WORD_CHARS.test(item.text ?? "") && !/^[\s\p{P}]+$/u.test(t.text))
          .map((t) => t.t_dtw * 10)) : undefined;
      return { wordAnnotations, points };
    };
    let pass = await runPass(prompt);
    if (prompt && hasWhisperRepetitionLoop(pass.wordAnnotations)) {
      const unprompted = await runPass("");
      if (unprompted.wordAnnotations.length && !hasWhisperRepetitionLoop(unprompted.wordAnnotations)) {
        pass = unprompted;
      }
    }
    const { wordAnnotations, points } = pass;
    return {
      ...(rawDtw && { points }),
      transcript: wordAnnotations.map((w) => w.text).join(" "),
      wordAnnotations,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}
