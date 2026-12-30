import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { alignScriptToWhisperWords } from "../../tajik-whisper-align.mjs";
import { check, checkWords, hash, sha } from "../base.mjs";

// At 16 kHz mono, one millisecond is 32 bytes. Locate actual quiet
// intervals, never place a cue by scaling a script or dividing its length.
function pauses(pcm) {
  const result = [];
  let begin = 0;
  for (let byte = 0; byte + 320 <= pcm.length; byte += 320) {
    let power = 0;
    for (let k = byte; k < byte + 320; k += 2) power += pcm.readInt16LE(k) ** 2;
    if (power <= 160 * 350 ** 2) continue;
    const end = byte / 32;
    if (end - begin >= 150)
      result.push({ at: (begin + end) / 2, width: end - begin });
    begin = end + 10;
  }
  return result;
}

// The rough decode only proposes a split. Each slice must subsequently
// pass a fresh, complete recognition against its own audio.
export function speechWindows(job, annotations, pcm) {
  const script = job.narration.split(" ");
  const anchors = alignScriptToWhisperWords(
    script,
    annotations.map((w) => ({
      text: w.text,
      startMs: Math.round(parseFloat(w.startOffset) * 1000),
      endMs: Math.round(parseFloat(w.endOffset) * 1000),
    })),
  )
    .map((a, i) => a && { ...a, i })
    .filter((a) => a && !a.heard.includes("[") && Number.isInteger(a.startMs));
  const seams = new Set();
  let index = 0;
  for (const c of job.chapters ?? []) {
    index += c.narration.split(" ").length;
    seams.add(index);
  }
  const candidates = [];
  for (const { at, width } of pauses(pcm)) {
    const j = anchors.findIndex((a) => a.startMs > at);
    if (j < 1) continue;
    const a = anchors[j - 1],
      b = anchors[j];
    if (at - a.startMs > 1200 || b.startMs - at > 1200 || b.i - a.i > 5)
      continue;
    const splits = [];
    for (let i = a.i + 1; i <= b.i; i++)
      if (seams.has(i) || /[.!?。！？]$/u.test(script[i - 1])) splits.push(i);
    if (!splits.length && b.i === a.i + 1) splits.push(b.i);
    if (splits.length !== 1) continue;
    const word = splits[0];
    // A repeated question/answer may collapse to one ASR token. If
    // the preceding anchor still overlaps the pause there is no room
    // for any unrecognized word between that anchor and the cut.
    if (word > a.i + 1 && a.endMs >= at) continue;
    candidates.push({
      at,
      word,
      width,
      priority: seams.has(word)
        ? 2
        : /[.!?。！？]$/u.test(script[word - 1])
          ? 1
          : 0,
    });
  }
  const duration = pcm.length / 32;
  // Plan from the end so an attractive pause cannot strand a later
  // window without a safe break. Allow a longer final slice below 30s.
  const start = { at: 0, word: 0 };
  const end = { at: duration, word: script.length };
  const next = new Map();
  for (const prev of [start, ...candidates].reverse()) {
    const remaining = duration - prev.at;
    if (remaining < 30000) next.set(prev, end);
    if (remaining <= 24000) continue;
    const score = (c) =>
      c.priority * 30000 +
      2 * Math.min(c.width, 600) -
      Math.abs(c.at - prev.at - 15000);
    const choice = candidates
      .filter(
        (c) =>
          next.has(c) &&
          c.at - prev.at >= 8000 &&
          c.at - prev.at <= 25000 &&
          duration - c.at >= 5000 &&
          c.word > prev.word,
      )
      .sort((a, b) => score(b) - score(a))[0];
    if (choice) next.set(prev, choice);
  }
  check(next.has(start), "no supported speech break");
  const cuts = [start];
  while (cuts.at(-1) !== end) cuts.push(next.get(cuts.at(-1)));
  return cuts.slice(1).map(({ at, word }, i) => ({
    from: cuts[i].at,
    to: at,
    narration: script.slice(cuts[i].word, word).join(" "),
  }));
}

export async function inspectWindows(
  { job, file, audio, durationMs, result },
  inspect,
) {
  const pcm = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-ar", "16000", "-ac", "1", "-f", "s16le", "-"],
    { maxBuffer: Math.ceil(durationMs + 1000) * 32 },
  );
  check(
    Math.abs(pcm.length / 32 - durationMs) < 150,
    "recording duration changed",
  );
  const windows = speechWindows(job, result.wordAnnotations, pcm);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-speech-"));
  try {
    const words = [],
      spans = [];
    for (const { from, to, narration } of windows) {
      const part = path.join(dir, "part.wav");
      execFileSync(
        "ffmpeg",
        [
          "-y",
          "-v",
          "error",
          "-f",
          "s16le",
          "-ar",
          "16000",
          "-ac",
          "1",
          "-i",
          "-",
          "-c:a",
          "pcm_s16le",
          part,
        ],
        { input: pcm.subarray(from * 32, to * 32) },
      );
      const shots =
        job.story.shots ?? job.chapters.flatMap((c) => c.story.shots);
      const segment = {
        ...job,
        narration,
        story: { ...job.story, shots, scriptHash: hash(narration) },
      };
      const evidence = await inspect({
        job: segment,
        file: part,
        audio: fs.readFileSync(part),
        durationMs: to - from,
        automaticOnly: true,
      });
      checkWords(narration, evidence.words, to - from);
      words.push(
        ...evidence.words.map((w) => ({
          ...w,
          startMs: w.startMs + from,
          endMs: w.endMs + from,
        })),
      );
      spans.push({
        from,
        to,
        method: evidence.method,
        count: evidence.words.length,
      });
    }
    checkWords(job.narration, words, durationMs);
    return { method: "windowed-whisper-dtw", source: sha(audio), spans, words };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
