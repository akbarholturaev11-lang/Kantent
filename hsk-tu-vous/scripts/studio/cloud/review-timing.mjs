import { execFileSync } from "node:child_process";
import { norm, hash, sha, check, checkWords } from "../base.mjs";
import {
  DEFAULT_DTW_LEAD_MS,
  normalizeTajikAlignToken,
  tokenSimilarity,
} from "../../tajik-whisper-align.mjs";
import {
  transcribeWithWhisper,
  resolveWhisperConfig,
} from "../../whisper-stt.mjs";
import { inspectWindows } from "./speech-windows.mjs";
import { timedCopy } from "./spoken.mjs";
import listened from "../../../content/studio/reviewed-speech.json" with { type: "json" };

// The reference timer is reserved for independently checked speech. Never use a forced transcript to prove that words were spoken.
export function reviewedTake(job, audio) {
  const { direction, language, scriptHash } = job.story;
  return (
    job.publication === false &&
    hash(job.narration) === scriptHash &&
    listened.some(
      (r) =>
        r.lane === direction &&
        r.language === language &&
        r.script === scriptHash &&
        r.source === sha(audio) &&
        r.profile === job.profileId,
    )
  );
}
export function measuredWords(
  narration,
  output,
  durationMs,
  { lexical = false } = {},
) {
  const tokens = output
    .trim()
    .split("\n")
    .map((line) => line.split(" ").map(Number));
  let pos = 0,
    byte = 0,
    priorTime = -1;
  const words = narration.split(" ").map((text) => {
    const spaceEnd = byte + 1;
    byte += Buffer.byteLength(" " + text);
    const first = pos;
    while (pos < tokens.length && tokens[pos][0] <= byte) {
      const [end, ms] = tokens[pos];
      check(
        Number.isInteger(end) &&
          end > (tokens[pos - 1]?.[0] ?? 0) &&
          Number.isInteger(ms) &&
          ms > 0 &&
          ms >= priorTime &&
          ms <= durationMs + 40,
        "bad DTW point",
      );
      priorTime = ms;
      pos++;
    }
    check(pos > first && tokens[pos - 1][0] === byte, "missing word boundary");
    // Whisper may timestamp a standalone leading space in a pause hundreds
    // of milliseconds before a Hanzi token. Keep historic reference timing
    // unchanged, but compare lexical points between the two live decoders.
    const onset = lexical && tokens[first][0] === spaceEnd ? first + 1 : first;
    check(onset < pos, "missing lexical token");
    return {
      text,
      startMs: Math.max(0, tokens[onset][1] - DEFAULT_DTW_LEAD_MS),
      endMs: tokens[pos - 1][1],
    };
  });
  check(pos === tokens.length, "unexpected speech timing");
  // Standalone dashes occupy bytes in the decoder transcript but have no
  // spoken cue. Consume and validate their token boundaries before filtering.
  const spoken = words.filter((w) => norm(w.text));
  checkWords(narration, spoken, durationMs);
  return spoken;
}
function validatePoints(points, durationMs) {
  check(
    points?.length &&
      points.every(
        (ms, i) =>
          Number.isInteger(ms) &&
          ms > 0 &&
          ms >= (points[i - 1] ?? 0) &&
          ms <= durationMs + 40,
      ),
    "missing raw DTW",
  );
}

// Hold the exact decoded words until all independent checks have passed.
// Never replace a measured time with a guess or copy part of another pass.
class AcousticGap extends Error {
  constructor(words, missing) {
    super("missing acoustic point at word " + (missing[0] + 1));
    this.words = words;
    this.missing = missing;
  }
}

export async function confirmTajikTiming(error, durationMs, observe) {
  if (!(error instanceof AcousticGap)) throw error;
  const { words, missing } = error;
  if (
    missing.length > 2 ||
    missing.some((i) => !/^\p{Script=Cyrillic}+$/u.test(norm(words[i].text)))
  )
    throw error;
  // No script prompt. Whisper may use a different alphabet here. Use this
  // pass for acoustics only, with the same tolerance over the entire take.
  const { points, wordAnnotations } = await observe();
  validatePoints(points, durationMs);
  let last = 0;
  let previous = -1;
  for (const [i, w] of words.entries()) {
    const at = w.startMs + DEFAULT_DTW_LEAD_MS;
    const point = points.find((ms) => ms > last && Math.abs(ms - at) <= 120);
    if (!point) throw error;
    last = point;
    if (!missing.includes(i)) continue;
    // A subword alone cannot certify a missing word. Require a distinct
    // word onset around each gap as well.
    previous = wordAnnotations.findIndex(
      (a, j) =>
        j > previous &&
        norm(a.text) &&
        Math.abs(parseFloat(a.startOffset) * 1000 - at) <= 120,
    );
    if (previous < 0) throw error;
  }
  return { words, confirmedWords: missing.map((i) => i + 1) };
}

// Soft context can suggest a plausible word even over a pause. Require a
// distinct point in the ordinary decoder, plus signal in the word itself.
// PCM is the exact 16 kHz mono float stream consumed by whisper.cpp.
export function recognizeWords(
  narration,
  output,
  durationMs,
  result,
  pcm,
  language,
) {
  const parts = output.trimEnd().split("\nASR: ");
  check(
    parts.length === 2 && !parts[1].includes("\n"),
    "missing ASR transcript",
  );
  const [times, heard] = parts;
  const expected = narration.split(" ").filter(norm);
  const decoded = heard.split(" ").filter(norm);
  const mismatch = expected.findIndex(
    (w, i) => norm(w) !== norm(decoded[i] ?? ""),
  );
  check(
    mismatch < 0 && decoded.length === expected.length,
    "transcript mismatch at word " +
      (mismatch < 0 ? expected.length + 1 : mismatch + 1),
  );
  const words = measuredWords(heard, times, durationMs, { lexical: true });
  const { points, wordAnnotations } = result;
  validatePoints(points, durationMs);
  // A contextual completion cannot drop an extra, clearly repeated word.
  const copies = (list, word) =>
    list.filter((w, i) => i && w === word && list[i - 1] === word).length;
  const raw = wordAnnotations.map((w) => norm(w.text)).filter(Boolean);
  for (const word of new Set(raw)) {
    check(
      copies(raw, word) <= copies(expected.map(norm), word),
      "extra spoken word",
    );
  }
  // Count each raw word at most once. The Tajik aligner folds diacritics
  // and identifies small spelling variants in Cyrillic. This corroborates
  // an already exact decode and never supplies text or times for a cue.
  const supported = (a, b) => {
    if (norm(a) === norm(b)) return true;
    if (
      language !== "tg" ||
      ![a, b].every((x) => /^\p{Script=Cyrillic}+$/u.test(norm(x)))
    )
      return false;
    const left = normalizeTajikAlignToken(a),
      right = normalizeTajikAlignToken(b);
    return (
      left === right ||
      (Math.min(left.length, right.length) >= 4 &&
        tokenSimilarity(left, right) >= 0.75)
    );
  };
  const missing = [];
  let cursor = 0;
  let last = 0,
    matches = 0;
  for (const [i, word] of words.entries()) {
    word.text = expected[i];
    const at = word.startMs + DEFAULT_DTW_LEAD_MS;
    const point = points.find((ms) => ms > last && Math.abs(ms - at) <= 120);
    if (point) last = point;
    else missing.push(i);
    const index = wordAnnotations.findIndex(
      (w, j) =>
        j >= cursor &&
        Math.abs(parseFloat(w.startOffset) * 1000 - at) <= 120 &&
        supported(w.text, word.text),
    );
    if (index !== -1) {
      matches++;
      cursor = index + 1;
    }
    const first = word.startMs * 16;
    const end = Math.min(word.endMs, words[i + 1]?.startMs ?? durationMs) * 16;
    let sum = 0;
    check(end * 4 <= pcm.length && end > first, "missing audio span");
    for (let j = first; j < end; j++) sum += pcm.readFloatLE(j * 4) ** 2;
    // -50 dBFS RMS excludes codec noise in otherwise silent gaps.
    check(sum / (end - first) > 1e-5, "silent word " + (i + 1));
  }
  check(
    matches >= Math.max(2, words.length * 0.4),
    `insufficient matching speech (${matches}/${words.length})`,
  );
  checkWords(narration, words, durationMs);
  if (missing.length) throw new AcousticGap(words, missing);
  return words;
}

export function encodeTake(file, audio, profile) {
  execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-y",
      "-i",
      "pipe:0",
      "-c:a",
      "libmp3lame",
      "-b:a",
      profile.mp3BitrateKbps + "k",
      file,
    ],
    { input: audio, stdio: ["pipe", "ignore", "pipe"] },
  );
}

function contextual(job) {
  return (
    ["tg", "uz"].includes(job.story.language) ||
    (job.story.language === "ru" && /\p{Script=Han}/u.test(job.narration))
  );
}
export async function inspectSpeech({
  job,
  audio,
  file,
  durationMs,
  automaticOnly = false,
}) {
  const language = job.story.language;
  const result = await transcribeWithWhisper({
    audioPath: file,
    language,
    prompt: job.narration,
    rawDtw:
      contextual(job) && (durationMs < 30000 || job.publication === false),
  });
  if (durationMs >= 30000 && job.publication === false && contextual(job)) {
    if (job.story.shots) {
      try {
        return {
          method: "local-whisper",
          words: timedCopy(job, result.wordAnnotations, durationMs),
        };
      } catch (e) {
        if (e.message !== "transcript mismatch") throw e;
      }
    }
    return inspectWindows(
      { job, audio, file, durationMs, result },
      inspectSpeech,
    );
  }
  try {
    return measureTake({ job, audio, file, durationMs, result, automaticOnly });
  } catch (error) {
    if (language !== "tg" || job.publication !== false) throw error;
    const confirmed = await confirmTajikTiming(error, durationMs, () =>
      transcribeWithWhisper({
        audioPath: file,
        language,
        prompt: "Забони тоҷикӣ.",
        rawDtw: true,
      }),
    );
    return { method: "context-whisper-dtw", source: sha(audio), ...confirmed };
  }
}

export function measureTake(
  { job, audio, file, durationMs, result, automaticOnly = false },
  env = process.env,
) {
  try {
    return {
      method: "local-whisper",
      words: timedCopy(job, result.wordAnnotations, durationMs),
    };
  } catch (e) {
    if (e.message !== "transcript mismatch") throw e;
  }
  const reviewed = !automaticOnly && reviewedTake(job, audio);
  check(
    reviewed ||
      (job.publication === false &&
        contextual(job) &&
        durationMs < 30000 &&
        result.points?.length),
    "transcript mismatch",
  );
  const { model } = resolveWhisperConfig(env);
  check(model && env.STUDIO_ALIGN_TAKE, "review timer required");
  const pcm = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-ar", "16000", "-ac", "1", "-f", "f32le", "-"],
    { maxBuffer: 2000000 },
  );
  function decode(...mode) {
    try {
      return execFileSync(
        env.STUDIO_ALIGN_TAKE,
        [model, job.story.language, job.narration, ...mode],
        {
          input: pcm,
          encoding: "utf8",
          stdio: ["pipe", "pipe", "pipe"],
          timeout: 240000,
        },
      );
    } catch (e) {
      // execFileSync includes the private narration in the default error.
      throw Error(
        "Whisper decoder failed " + (e.status ?? e.code ?? "unknown"),
      );
    }
  }
  if (reviewed)
    return {
      method: "listened-whisper-dtw",
      source: sha(audio),
      words: measuredWords(job.narration, decode(), durationMs),
    };
  const verify = (mode) => ({
    method: "context-whisper-dtw",
    source: sha(audio),
    words: recognizeWords(
      job.narration,
      decode(mode),
      durationMs,
      result,
      pcm,
      job.story.language,
    ),
  });
  // An Uzbek contraction can be written in several scripts even within
  // a single-language sentence. Only a lexical disagreement can trigger
  // another contextual search. Acoustic gaps leave this decoder unchanged.
  const modes = ["--recognize"];
  if (
    job.story.language === "uz" ||
    (/\p{Script=Han}/u.test(job.narration) &&
      /[\p{Script=Latin}\p{Script=Cyrillic}]/u.test(job.narration))
  )
    modes.push("--mixed", "--beam");
  for (const mode of modes) {
    try {
      return verify(mode);
    } catch (e) {
      if (
        mode === modes.at(-1) ||
        !e.message.startsWith("transcript mismatch at word ")
      )
        throw e;
    }
  }
}
