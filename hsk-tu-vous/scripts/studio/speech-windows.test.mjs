import assert from "node:assert/strict";
import test from "node:test";
import { speechWindows, inspectWindows } from "./cloud/speech-windows.mjs";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function fixture(n) {
  const pcm = Buffer.alloc(15000 * 32 * n, 16);
  const text = [
    "Avval",
    "ayting.",
    "Keyin",
    "so‘rang.",
    "Endi",
    "o‘qing.",
    "Hozir",
    "tinglang.",
    "Choy",
    "bering.",
    "Uyga",
    "qayting.",
    "So‘ng",
    "yozing.",
    "Birga",
    "takrorlang.",
  ].slice(0, n * 2);
  const job = {
    narration: text.join(" "),
    publication: false,
    story: { language: "uz", shots: [] },
  };
  const annotations = [];
  for (let i = 0; i < n; i++) {
    if (i) pcm.fill(0, (i * 15000 - 110) * 32, (i * 15000 + 110) * 32);
    for (const j of [0, 1]) {
      const start = i * 15 + (j ? 14.4 : 0.4);
      annotations.push({
        text: text[2 * i + j],
        startOffset: start + "s",
        endOffset: start + 0.2 + "s",
      });
    }
  }
  return { job, pcm, annotations };
}

test("measured breaks cover exactly 30s, 90s and 120s with no omitted or duplicated text", () => {
  for (const n of [2, 6, 8]) {
    const { job, pcm, annotations } = fixture(n);
    const windows = speechWindows(job, annotations, pcm);
    assert.equal(windows.map((w) => w.narration).join(" "), job.narration);
    assert.deepEqual(
      windows.map((w) => [w.from, w.to]),
      Array.from({ length: n }, (_, i) => [i * 15000, (i + 1) * 15000]),
    );
    assert.throws(() => speechWindows(job, [], pcm), /no supported/);
    assert.throws(
      () => speechWindows(job, annotations, pcm.fill(16)),
      /no supported/,
    );
  }
});
test("an actual PCM cut offsets fresh local cues and rejects a partial transcript", async () => {
  const { job, pcm, annotations } = fixture(2);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "test-windows-"));
  try {
    const file = path.join(dir, "test.wav");
    execFileSync(
      "ffmpeg",
      [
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
        file,
      ],
      { input: pcm },
    );
    const args = {
      job,
      pcm,
      file,
      durationMs: 30000,
      audio: fs.readFileSync(file),
      result: { wordAnnotations: annotations },
    };
    const replay = async ({ job, automaticOnly, durationMs }) => {
      assert.equal(automaticOnly, true);
      assert.equal(durationMs, 15000);
      return {
        method: "test",
        words: job.narration.split(" ").map((text, i) => ({
          text,
          startMs: i * 500 + 17,
          endMs: i * 500 + 300,
        })),
      };
    };
    const result = await inspectWindows(args, replay);
    assert.equal(result.words[2].startMs, 15017);
    assert.equal(result.words.at(-1).endMs, 15800);
    await assert.rejects(
      inspectWindows(args, async (opt) => {
        const result = await replay(opt);
        if (opt.job.narration.startsWith("Keyin")) result.words.pop();
        return result;
      }),
      /mismatch/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an overlapping ASR anchor cannot support an omitted word before the cut", () => {
  const { pcm, annotations, job } = fixture(2);
  job.narration = "Avval ayting albatta! Keyin so‘rang.";
  annotations[1].text = "ayting";
  assert.equal(
    speechWindows(job, annotations, pcm)[0].narration,
    "Avval ayting albatta!",
  );
  annotations[1].endOffset = "15.085s";
  assert.throws(() => speechWindows(job, annotations, pcm), /no supported/);
});
