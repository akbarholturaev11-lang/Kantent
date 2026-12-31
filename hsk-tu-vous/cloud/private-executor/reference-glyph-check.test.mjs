import test from "node:test";
import assert from "node:assert/strict";
import {
  SAFE_BAND,
  analyzeGlyphInspection,
  buildReferenceTypographyHtml,
  findChromeBinary,
  runCdpGlyphCheck,
} from "./reference-glyph-check.mjs";

test("analyzeGlyphInspection passes valid Hanzi/pinyin/Cyrillic/Latin inside safe band and keeps visualVerdict HOLD", () => {
  const result = analyzeGlyphInspection({
    nodes: [
      {
        id: "hanzi-main",
        text: "这是什么？",
        fonts: [{ familyName: "Noto Sans CJK SC", glyphCount: 5, isCustomFont: false }],
        rect: { x: 100, y: 420, width: 880, height: 96 },
        scrollWidth: 880,
        clientWidth: 880,
        scrollHeight: 96,
        clientHeight: 96,
      },
      {
        id: "pinyin-sub",
        text: "zhè shì shénme?",
        fonts: [{ familyName: "Noto Sans", glyphCount: 15, isCustomFont: false }],
        rect: { x: 100, y: 540, width: 880, height: 64 },
        scrollWidth: 880,
        clientWidth: 880,
        scrollHeight: 64,
        clientHeight: 64,
      },
      {
        id: "ru-caption",
        text: "Что это? Как спросить про такси?",
        fonts: [{ familyName: "Noto Sans", glyphCount: 30, isCustomFont: false }],
        rect: { x: 80, y: 1380, width: 920, height: 80 },
        scrollWidth: 920,
        clientWidth: 920,
        scrollHeight: 80,
        clientHeight: 80,
      },
    ],
  });
  assert.equal(result.technicalGlyphVerdict, "PASS");
  assert.equal(result.visualVerdict, "HOLD");
  assert.deepEqual(result.failures, []);
  assert.equal(result.scriptCoverage.hanzi, 1);
  assert.equal(result.scriptCoverage.pinyin, 1);
  assert.equal(result.scriptCoverage.cyrillic, 1);
  assert.equal(result.platformFonts["Noto Sans CJK SC"], 5);
});

test("analyzeGlyphInspection fails closed on tofu, missing glyphs, clipping overflow, and safe-band violation", () => {
  const result = analyzeGlyphInspection({
    nodes: [
      {
        id: "tofu-node",
        text: "什么\uFFFD",
        fonts: [],
        rect: { x: 100, y: 120, width: 900, height: 80 },
        scrollWidth: 1120,
        clientWidth: 900,
        scrollHeight: 80,
        clientHeight: 80,
      },
    ],
  });
  assert.equal(result.technicalGlyphVerdict, "HOLD");
  assert.equal(result.visualVerdict, "HOLD");
  const reasons = new Set(result.failures.map((f) => f.reason));
  assert.ok(reasons.has("replacement-char-tofu"));
  assert.ok(reasons.has("missing-platform-font-glyphs"));
  assert.ok(reasons.has("outside-safe-band"));
  assert.ok(reasons.has("horizontal-overflow-clipped"));
});

const chromeBin = findChromeBinary();

test(
  "Task 3.3 live CDP font/glyph/geometry check inspects real Hanzi, pinyin, RU, TG, UZ frames via CSS.getPlatformFontsForNode",
  { skip: !chromeBin },
  async () => {
    const goodHtml = buildReferenceTypographyHtml([
      { id: "hanzi-hero", text: "这是什么？出租车 · 火车站", top: 360, fontSize: 64 },
      { id: "pinyin-line", text: "zhè shì shénme? chūzūchē · huǒchēzhàn", top: 540, fontSize: 44 },
      { id: "ru-line", text: "Что это? Как сказать «такси» по-китайски?", top: 760, fontSize: 42 },
      { id: "tg-line", text: "Ин чист? Барои «таксӣ» чӣ мегӯянд?", top: 980, fontSize: 42 },
      { id: "uz-line", text: "Bu nima? Xitoychada taksi qanday aytiladi?", top: 1200, fontSize: 42 },
    ]);
    const pass = await runCdpGlyphCheck({ html: goodHtml, chromePath: chromeBin });
    assert.equal(pass.technicalGlyphVerdict, "PASS", JSON.stringify(pass.failures));
    assert.equal(pass.visualVerdict, "HOLD");
    assert.equal(pass.nodeCount, 5);
    assert.ok(Object.keys(pass.platformFonts).length >= 1);
    assert.equal(pass.scriptCoverage.hanzi, 1);
    assert.equal(pass.scriptCoverage.pinyin, 1);
    assert.equal(pass.scriptCoverage.cyrillic, 2);
    assert.equal(pass.scriptCoverage.latin, 2);

    // Deliberate safe-band & overflow breach MUST fail closed!
    const badHtml = buildReferenceTypographyHtml([
      {
        id: "unsafe-clipped",
        text: "这是什么？这是什么？这是什么？这是什么？这是什么？这是什么？",
        left: 80,
        top: SAFE_BAND.top - 120,
        width: 300,
        maxHeight: 50,
        fontSize: 72,
      },
    ]);
    const fail = await runCdpGlyphCheck({ html: badHtml, chromePath: chromeBin });
    assert.equal(fail.technicalGlyphVerdict, "HOLD");
    const reasons = new Set(fail.failures.map((f) => f.reason));
    assert.ok(reasons.has("outside-safe-band"));
    assert.ok(reasons.has("vertical-overflow-clipped"));
  },
);

test("runCdpGlyphCheck exits cleanly without hanging when Chrome binary terminates early", async () => {
  await assert.rejects(
    runCdpGlyphCheck({
      html: "<div>test</div>",
      chromePath: process.execPath,
      timeoutMs: 3000,
    }),
    /chrome_exited_early/,
  );
});
