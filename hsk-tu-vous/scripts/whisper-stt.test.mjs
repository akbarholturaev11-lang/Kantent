import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  extractWhisperWordAnnotations,
  needsTrailingSilencePad,
  parseWhisperTimestampMs,
  resolveWhisperConfig,
  shouldUseWhisperStt,
  whisperLanguageCode,
} from "./whisper-stt.mjs";
import { normalizeVoiceToken } from "./voice-language.mjs";

test("parseWhisperTimestampMs parses comma and dot milliseconds", () => {
  assert.equal(parseWhisperTimestampMs("00:00:00,050"), 50);
  assert.equal(parseWhisperTimestampMs("00:01:05.250"), 65250);
  assert.equal(Number.isNaN(parseWhisperTimestampMs("bad")), true);
});

test("extractWhisperWordAnnotations filters punctuation-only tokens and clamps 0ms words", () => {
  const annotations = extractWhisperWordAnnotations({
    transcription: [
      { text: "", timestamps: { from: "00:00:00,000", to: "00:00:00,050" } },
      { text: " — ", timestamps: { from: "00:00:08,590", to: "00:00:08,710" } },
      { text: " Тебе", timestamps: { from: "00:00:00,050", to: "00:00:00,330" } },
      { text: " А", timestamps: { from: "00:00:03,940", to: "00:00:03,940" } },
      { text: " 谢谢", timestamps: { from: "00:00:00,940", to: "00:00:01,680" } },
    ],
  });
  assert.deepEqual(annotations, [
    { text: "Тебе", startOffset: "0.050s", endOffset: "0.330s" },
    { text: "А", startOffset: "3.940s", endOffset: "3.941s" },
    { text: "谢谢", startOffset: "0.940s", endOffset: "1.680s" },
  ]);
});

test("shouldUseWhisperStt prioritizes RU when installed and keeps TG on Gemini by default", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "hsk-whisper-cfg-"));
  const bin = path.join(dir, "whisper-cli");
  const model = path.join(dir, "ggml-large-v3-turbo-q5_0.bin");
  await fs.writeFile(bin, "");
  await fs.writeFile(model, "");
  try {
    const env = { HSK_AI_WHISPER_BIN: bin, HSK_AI_WHISPER_MODEL: model, PATH: "" };
    assert.deepEqual(resolveWhisperConfig(env), { bin, model });
    assert.equal(shouldUseWhisperStt({ locale: "ru-RU", env }), true);
    assert.equal(shouldUseWhisperStt({ locale: "ru-RU", env: { ...env, HSK_AI_RU_STT_PROVIDER: "gemini" } }), false);
    assert.equal(shouldUseWhisperStt({ locale: "tg-TJ", env }), false);
    assert.equal(shouldUseWhisperStt({ locale: "tg-TJ", env: { ...env, HSK_AI_TG_STT_PROVIDER: "whisper" } }), true);
    assert.equal(shouldUseWhisperStt({ locale: "ru-RU", env: { HSK_AI_WHISPER_BIN: "/nonexistent/bin", HSK_AI_WHISPER_MODEL: model } }), false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("whisperLanguageCode maps Mandarin, Russian and Tajik locales", () => {
  assert.equal(whisperLanguageCode("cmn-Hans-CN"), "zh");
  assert.equal(whisperLanguageCode("zh-CN"), "zh");
  assert.equal(whisperLanguageCode("ru-RU"), "ru");
  assert.equal(whisperLanguageCode("tg-TJ"), "tg");
  assert.equal(normalizeVoiceToken("Учи́шь", "ru-RU"), "учишь");
});

test("needsTrailingSilencePad catches short clips and <1s chunk tails crossing 30s boundaries", () => {
  assert.equal(needsTrailingSilencePad(0.45), true);
  assert.equal(needsTrailingSilencePad(30.16), true);
  assert.equal(needsTrailingSilencePad(60.25), true);
  assert.equal(needsTrailingSilencePad(30.0), false);
  assert.equal(needsTrailingSilencePad(31.5), false);
  assert.equal(needsTrailingSilencePad(12.4), false);
});

test("extractWhisperWordAnnotations drops padded/hallucinated tokens starting at or past maxStartMs", () => {
  const annotations = extractWhisperWordAnnotations({
    transcription: [
      { text: " нужен.", timestamps: { from: "00:00:28,890", to: "00:00:29,780" } },
      { text: " Редактор", timestamps: { from: "00:00:30,160", to: "00:00:38,860" } },
    ],
  }, { maxStartMs: 30160 });
  assert.deepEqual(annotations, [
    { text: "нужен.", startOffset: "28.890s", endOffset: "29.780s" },
  ]);
});
