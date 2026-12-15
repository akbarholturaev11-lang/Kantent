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

test("live-event expert episode uses single-line intriguing hook, open-book stage and matching wrong reaction", async () => {
  const expert = {
    id: "expert-real-conversation", kind: "expert", date: null, languageCode: "ru-RU",
    title: "Слово в разговоре",
    scenes: [{ id: "hook", kind: "hook", headline: "Учи́шь слова, но не можешь говорить?", expertShots: [{ assetPath: "lesson-art/expert-real-conversation/shot-1.jpg" }] }],
  };
  const livePlan = await prepareCoverPlan(expert);
  assert.equal(livePlan.kicker, "Учишь слова, а завтра");
  assert.equal(livePlan.title, "НЕ ВСПОМНИШЬ?");
  assert.deepEqual(livePlan.terms, ["打包", "换一下"]);
  assert.equal(livePlan.background, null);
  assert.equal(livePlan.coverVisual?.objectKind, "open-book");
  assert.equal(livePlan.coverVisual?.stageState, "confused");
  assert.equal(livePlan.pandaMood, "wrong");
  await assert.rejects(() => prepareCoverPlan({ ...expert, id: "expert-missing-art", date: "2026-12-06", scenes: [{ id: "hook", kind: "hook", headline: "Тест", expertShots: [{ assetPath: "lesson-art/expert-missing-art/shot-1.jpg" }] }] }), { code: "ENOENT" });
});

test("live-event lesson cover keeps single-line trap hook, Chinese pills, spilled cup and matching reaction", async () => {
  const cafe = JSON.parse(await fs.readFile(new URL("../content/episodes/duibuqi-meiguanxi-cafe-20261207.json", import.meta.url)));
  const plan = await prepareCoverPlan(cafe);
  assert.equal(plan.kicker, "Сказали 对不起 — 不客气");
  assert.equal(plan.title, "НЕ ПОДОЙДЁТ!");
  assert.deepEqual(plan.terms, ["对不起", "✕ 不客气"]);
  assert.equal(plan.badTermIndex, 1);
  assert.equal(plan.background, null);
  assert.equal(plan.coverVisual?.objectKind, "cup");
  assert.equal(plan.coverVisual?.stageState, "spilled");
  assert.equal(plan.pandaMood, "wrong");
});

test("Tajik lesson and series-part covers follow the exact same single-line intrigue + spilled cup + reaction contract", async () => {
  const tgCafe = JSON.parse(await fs.readFile(new URL("../content/locales/tg/episodes/duibuqi-meiguanxi-cafe-20261207.json", import.meta.url)));
  const tgPlan = await prepareCoverPlan(tgCafe);
  assert.equal(tgPlan.kicker, "Гуфтанд 对不起 — 不客气");
  assert.equal(tgPlan.title, "МУВОФИҚ НЕСТ!");
  assert.deepEqual(tgPlan.terms, ["对不起", "✕ 不客气"]);
  assert.equal(tgPlan.coverVisual?.objectKind, "cup");
  assert.equal(tgPlan.coverVisual?.stageState, "spilled");
  assert.equal(tgPlan.pandaMood, "wrong");
});

test("owner rule 2026-12-15: authored live-event covers never duplicate hanzi cards or fall back to raw video screenshots", async () => {
  for (const rel of [
    "../content/episodes/bu-vs-mei-refusal-20261221.json",
    "../content/locales/uz/episodes/bu-vs-mei-refusal-20261221.json",
    "../content/episodes/shuijiao-sleep-order-20261226.json",
    "../content/locales/uz/episodes/shuijiao-sleep-order-20261226.json",
    "../content/episodes/bushi-shuijiao-fix-20261227.json",
  ]) {
    const ep = JSON.parse(await fs.readFile(new URL(rel, import.meta.url)));
    const plan = await prepareCoverPlan(ep);
    assert.ok(plan.coverVisual || plan.screenCard, `${rel}: must use native coverVisual/screenCard, not raw video frameData`);
    assert.equal(plan.frameData, undefined, `${rel}: no cropped video screenshot fallback`);
    for (const term of plan.terms) {
      const pure = term.replace(/^✕\s*/u, "");
      assert.equal(plan.title.includes(pure), false, `${rel}: title "${plan.title}" should not duplicate hanzi pill "${term}"`);
    }
  }
});
