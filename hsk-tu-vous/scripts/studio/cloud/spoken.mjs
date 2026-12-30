import {
  alignSpokenTokens,
  buildHanziReadings,
  createSpokenMatcher,
} from "../../spoken-token-match.mjs";
import { locales } from "./keys.mjs";
import { check, norm, checkWords } from "../base.mjs";
// Preserve the measured interval of each source word. An unrelated transcript,
// omitted syllable or extra token cannot be filled with an estimated time.
export function timedCopy(job, annotations, duration) {
  const expected = job.narration.split(/\s+/).filter((x) => norm(x));
  const heard = annotations.map((w) => ({
    text: norm(w.text),
    startMs: Math.round(parseFloat(w.startOffset) * 1000),
    endMs: Math.round(parseFloat(w.endOffset) * 1000),
  }));
  const readings = buildHanziReadings(
    job.story.shots
      .filter((s) => s.say?.[1])
      .map((s) => ({ hanzi: s.say[0], pinyin: s.say[1] })),
  );
  const tokens = expected.flatMap((text, index) => {
    const token = norm(text);
    return (/^\p{Script=Han}+$/u.test(token) ? Array.from(token) : [token]).map(
      (text) => ({ text, index }),
    );
  });
  const { aligned } = alignSpokenTokens(
    tokens,
    heard,
    createSpokenMatcher({
      locale: locales[job.story.language ?? "ru"],
      readings,
    }),
  );
  check(aligned?.length === tokens.length, "transcript mismatch");
  const words = expected.map((text, index) => {
    const group = aligned.filter((_, i) => tokens[i].index === index);
    return { text, startMs: group[0].startMs, endMs: group.at(-1).endMs };
  });
  checkWords(job.narration, words, duration);
  return words;
}
