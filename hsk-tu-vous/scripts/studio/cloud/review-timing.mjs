import { execFileSync } from "node:child_process";
import { hash, sha, check, checkWords } from "../base.mjs";
import { DEFAULT_DTW_LEAD_MS } from "../../tajik-whisper-align.mjs";
import { resolveWhisperConfig } from "../../whisper-stt.mjs";
import { timedCopy } from "./spoken.mjs";
import listened from "../../../content/studio/reviewed-speech.json" with { type: "json" };

// A second timing pass is only for speech checked independently of the
// timing model. Never use a forced transcript to prove that words were spoken.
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
export function measuredWords(narration, output, durationMs) {
  const tokens = output
    .trim()
    .split("\n")
    .map((line) => line.split(" ").map(Number));
  let pos = 0,
    byte = 0,
    priorTime = -1;
  const words = narration.split(" ").map((text) => {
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
    return {
      text,
      startMs: Math.max(0, tokens[first][1] - DEFAULT_DTW_LEAD_MS),
      endMs: tokens[pos - 1][1],
    };
  });
  check(pos === tokens.length, "unexpected speech timing");
  checkWords(narration, words, durationMs);
  return words;
}
export function measureTake(
  { job, audio, file, durationMs, result },
  env = process.env,
) {
  try {
    return {
      method: "local-whisper",
      words: timedCopy(job, result.wordAnnotations, durationMs),
    };
  } catch (e) {
    if (e.message !== "transcript mismatch" || !reviewedTake(job, audio))
      throw e;
  }
  const { model } = resolveWhisperConfig(env);
  check(model && env.STUDIO_ALIGN_TAKE, "review timer required");
  const pcm = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-ar", "16000", "-ac", "1", "-f", "f32le", "-"],
    { maxBuffer: 2000000 },
  );
  const out = execFileSync(
    env.STUDIO_ALIGN_TAKE,
    [model, job.story.language, job.narration],
    {
      input: pcm,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 240000,
    },
  );
  return {
    method: "listened-whisper-dtw",
    source: sha(audio),
    words: measuredWords(job.narration, out, durationMs),
  };
}
