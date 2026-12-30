import { check } from "../base.mjs";

// Reuse a measured Mandarin take with a small guard in the adjacent gaps.
// The clock is an editorial pause. No word is stretched to fill that pause.
export function replyClip(question, plan, pcm) {
  const words = plan.track.flatMap((s) => s.words);
  const matching = words.filter((w) => w.text === question.hanzi + "！");
  check(matching.length === 1, "missing or ambiguous answer");
  const source = matching[0],
    index = words.indexOf(source);
  const start = source.startMs,
    end = source.endMs;
  const left = Math.min(130, start - (words[index - 1]?.endMs ?? 0));
  const right = Math.min(
    150,
    (words[index + 1]?.startMs ?? pcm.length / 96) - end,
  );
  const reveal = 120,
    frames = 210;
  const audio = Buffer.alloc(frames * 3200);
  const offset = reveal * 3200;
  const a = (start - left) * 96,
    b = (end + right) * 96;
  check(
    left >= 0 &&
      right >= 0 &&
      a >= 0 &&
      b <= pcm.length &&
      b > a &&
      b - a <= audio.length - offset,
    "answer outside source",
  );
  pcm.copy(audio, offset, a, b);
  const from = (reveal * 1000) / 30 + left;
  const word = {
    text: source.text,
    startMs: from,
    endMs: from + end - start,
    frame: Math.round((from * 30) / 1000),
  };
  return {
    audio,
    frames,
    reveal,
    track: [
      {
        id: "reply",
        from: 0,
        to: frames,
        at: reveal,
        review: [0, reveal, frames - 1],
        pages: [{ from: reveal, to: frames }],
        words: [word],
        say: [question.hanzi, question.pinyin],
        source: { chapter: question.source, startMs: start, endMs: end },
      },
    ],
  };
}
