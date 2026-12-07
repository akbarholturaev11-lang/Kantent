import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { planVideoCover, prepareCoverPlan } from "./video-cover.mjs";

const id = "haishi-vs-huozhe-tea-20261113";
const lesson = async prefix => JSON.parse(await fs.readFile(
  new URL(`../content/${prefix}episodes/${id}.json`, import.meta.url),
));

test("the café cover uses the taught contrast, matching pictures and an original panda pose in both languages", async () => {
  const ru = planVideoCover(await lesson(""));
  const tg = planVideoCover(await lesson("locales/tg/"));
  assert.equal(ru.title, "ЧАЙ ИЛИ КОФЕ?");
  assert.match(tg.title, /чой.*қаҳва/iu);
  for (const plan of [ru, tg]) {
    assert.deepEqual(plan.terms, ["还是", "或者"]);
    assert.deepEqual(plan.images.map(src => src.split("/").at(-1)), ["tea-choice.jpg", "coffee-choice.jpg"]);
    assert.equal(plan.pandaMood, "dismissive");
  }
});

test("a promo uses its own art and copy, with no inferred panda or teaching labels", () => {
  assert.deepEqual(planVideoCover({
    id: "sample-promo", kind: "advertisement", title: "Репетиция перед разговором",
    scenes: [
      { kind: "hook", headline: "Internal visual direction", promoVisual: { assetPath: "public/promo-art/sample-promo/cafe.jpg" } },
      { kind: "cta", cards: [{ hanzi: "中文" }] },
    ],
  }), { title: "Репетиция перед разговором", terms: [], images: [], background: "promo-art/sample-promo/cafe.jpg", pandaMood: null });
});

test("live-event expert episode prefers short cover title without stress marks and resolves clean vector stage", async () => {
  const expert = {
    id: "expert-real-conversation", kind: "expert", date: null, languageCode: "ru-RU",
    title: "Слово в разговоре",
    scenes: [{ id: "hook", kind: "hook", headline: "Учи́шь слова, но не можешь говорить?", expertShots: [{ assetPath: "lesson-art/expert-real-conversation/shot-1.jpg" }] }],
  };
  const livePlan = await prepareCoverPlan(expert);
  assert.equal(livePlan.title, "Слово в разговоре");
  assert.equal(livePlan.background, null);
  assert.equal(livePlan.coverVisual?.hanziBubble, "你好！");
  assert.equal(livePlan.pandaMood, "proud");
  await assert.rejects(() => prepareCoverPlan({ ...expert, id: "expert-missing-art", date: "2026-12-06", scenes: [{ id: "hook", kind: "hook", headline: "Тест", expertShots: [{ assetPath: "lesson-art/expert-missing-art/shot-1.jpg" }] }] }), { code: "ENOENT" });
});

test("live-event lesson cover keeps comparison Hanzi terms and pulls stage object cleanly", async () => {
  const cafe = JSON.parse(await fs.readFile(new URL("../content/episodes/duibuqi-meiguanxi-cafe-20261207.json", import.meta.url)));
  const plan = await prepareCoverPlan(cafe);
  assert.equal(plan.title, "Два разных ответа");
  assert.deepEqual(plan.terms, ["不客气", "对不起"]);
  assert.equal(plan.background, null);
  assert.equal(plan.coverVisual?.objectKind, "cup");
  assert.equal(plan.pandaMood, "proud");
});
