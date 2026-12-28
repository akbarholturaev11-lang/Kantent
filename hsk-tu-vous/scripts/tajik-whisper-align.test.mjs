import assert from "node:assert/strict";
import test from "node:test";
import {
  alignScriptToWhisperWords,
  buildSilenceChunks,
  isHanziToken,
  normalizeTajikAlignToken,
  tokenSimilarity,
} from "./tajik-whisper-align.mjs";

test("normalizeTajikAlignToken folds Tajik diacritics without breaking Cyrillic or Hanzi", () => {
  assert.equal(normalizeTajikAlignToken("Дафтарҳои оддӣ"), "дафтархоиодди");
  assert.equal(normalizeTajikAlignToken("қаҳвахона"), "кахвахона");
  assert.equal(normalizeTajikAlignToken("каҷ"), "кач");
  assert.equal(normalizeTajikAlignToken("кадж"), "кач");
  assert.equal(normalizeTajikAlignToken("两杯茶."), "两杯茶");
  assert.equal(isHanziToken("两杯茶."), true);
  assert.equal(isHanziToken("дафтар"), false);
});

test("tokenSimilarity isolates Hanzi from Cyrillic and folds Tajik numbers like 10<->даҳ and А5<->а панҷ", () => {
  assert.equal(tokenSimilarity("二", "мехохи", true, false), 0);
  assert.equal(tokenSimilarity("дафтари", "дафтари", false, false), 1);
  assert.ok(tokenSimilarity("иероглифхо", "иероглифу", false, false) >= 0.8);
  assert.ok(tokenSimilarity("10", normalizeTajikAlignToken("даҳ"), false, false) >= 0.94);
  assert.ok(tokenSimilarity(normalizeTajikAlignToken("А5"), normalizeTajikAlignToken("а панҷ"), false, false) >= 0.94);
});

test("alignScriptToWhisperWords maps Tajik clitic splits, preserves canonical spelling, and catches fake/missing words", () => {
  const script = ["Чаро", "дар", "дафтари", "оддӣ", "иероглифҳо", "каҷ", "мебароянд?"];
  const whisper = [
    { text: "чаро", startMs: 0, endMs: 320 },
    { text: "дар", startMs: 350, endMs: 500 },
    { text: "дафтарі", startMs: 520, endMs: 960 },
    { text: "одді", startMs: 1170, endMs: 1440 },
    { text: "іероглифу", startMs: 1500, endMs: 2200 },
    { text: "качме", startMs: 2290, endMs: 2720 },
    { text: "баройанд.", startMs: 2830, endMs: 3440 },
  ];
  const aligned = alignScriptToWhisperWords(script, whisper);
  assert.equal(aligned.filter(Boolean).length, 7);
  assert.equal(aligned[0].startMs, 0);
  assert.equal(aligned[2].heard, "дафтарі");

  // Tamper check: replace 2 real words with unspoken fake words -> MUST stay null!
  const tampered = ["Чаро", "дар", "китобхона", "оддӣ", "телефон", "каҷ", "мебароянд?"];
  const bad = alignScriptToWhisperWords(tampered, whisper);
  assert.equal(bad[2], null);
  assert.equal(bad[4], null);
});

test("buildSilenceChunks keeps short audio in 1 chunk and splits long audio on silence pauses", () => {
  assert.deepEqual(buildSilenceChunks([3.5, 8.2], 12.0), [[0, 12.0]]);
  const chunks = buildSilenceChunks([9.5, 19.8, 31.2, 41.0, 56.5], 65.0, { maxChunkSec: 22, minChunkSec: 8 });
  assert.equal(chunks.length, 4);
  assert.equal(chunks[0][0], 0);
  assert.equal(chunks[0][1], 19.8);
  assert.equal(chunks[chunks.length - 1][1], 65.0);
});
