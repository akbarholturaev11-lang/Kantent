import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {getPlannedEpisode, PROJECT_ROOT} from "./lib.mjs";
import {withLanguage} from "./language-context.mjs";
import {liveEventPreflight} from "./live-event-render.mjs";
import {assertToneContrastClaims, toneContrastClaimErrors} from "./tone-contrast-claims.mjs";

const id = "shuijiao-sleep-order-20261226";
const cases = {
  ru: {last: "ru-RU", quote: "Тоны обоих слогов различаются.", bad: "Один тон — другой смысл."},
  tg: {last: "tg-TJ", quote: "Оҳанги ҳар ду ҳиҷо фарқ мекунад.", bad: "Як оҳанг — маънои дигар."},
  uz: {last: "uz-UZ", quote: "Ikkala bo‘g‘inida ham ton farq qiladi.", bad: "Bitta ton — boshqa ma’no."},
};
const archive = async language => JSON.parse(await readFile(new URL(
  "../content/" + (language === "ru" ? "" : "locales/" + language + "/") + "episodes/" + id + ".json", import.meta.url,
), "utf8"));

for (const [language, {quote}] of Object.entries(cases)) test(`archived ${language} fails actual pre-voice/CLI; corrected copy passes tone gate and stays reviewable`, async () => {
  const archived = await archive(language);
  const intact = JSON.stringify(archived);
  const errors = toneContrastClaimErrors(archived);
  assert.equal(errors.length, 5);
  assert.match(errors.join("\n"), /answer\.narration: claimed 1, but 水饺 3\+3 \/ 睡觉 4\+4 differ in 2 dictionary tones/);
  assert.ok(errors.some(error => error.startsWith("caption:")));
  assert.throws(() => assertToneContrastClaims(archived), /TONE_CONTRAST_MISMATCH/);
  assert.equal(JSON.stringify(archived), intact, "validator must not rewrite archived source");

  const planned = await withLanguage(language, () => getPlannedEpisode("2026-12-26"));
  assert.equal(planned.episode.id, id, "draft read remains usable so the owner can fix it");
  const failed = await withLanguage(language, () => liveEventPreflight(planned.episode));
  assert.equal(failed.stage, "tone-contrast-mismatch");
  assert.equal(failed.ready, false);

  const cli = spawnSync(process.execPath, [fileURLToPath(new URL("./live-event-check.mjs", import.meta.url)), id, "--lang", language], {cwd: PROJECT_ROOT, encoding: "utf8"});
  assert.equal(cli.status, 1, cli.stderr);
  assert.match(cli.stderr, /TONE_CONTRAST_MISMATCH.*\n[\s\S]*differ in 2 dictionary tones/);

  // The actual approved RU and UZ correction phrases are unchanged; synthetic
  // TJ and other presentation fields keep the archived source untouched.
  const modified = structuredClone(archived);
  modified.caption = quote;
  const answer = modified.scenes.find(scene => scene.id === "answer");
  answer.headline = answer.narration = quote;
  for (const beat of answer.motionBeats) if (beat.visual?.title) beat.visual.title = quote;
  assert.doesNotThrow(() => assertToneContrastClaims(modified));
  // A stale post caption alone must still block even with corrected narration.
  modified.caption = archived.caption;
  assert.equal(toneContrastClaimErrors(modified).length, 1);
});

const card = (hanzi, pinyin) => ({hanzi, pinyin});
const twoToneCards = [card("水饺", "shuǐjiǎo"), card("睡觉", "shui\u0300jia\u0300o")];
const episode = (narration, cards = twoToneCards) => ({
  id: "local-fixture", languageCode: "ru-RU",
  scenes: [{id: "answer", kind: "answer", narration, cards}],
});

test("accepts a real one-tone claim, explicit two-tone claim and dictionary 3+3 (not surface sandhi)", () => {
  const text = "Один тон меняет смысл";
  assert.doesNotThrow(() => assertToneContrastClaims(episode(text, [card("买", "mǎi"), card("卖", "mài")])));
  assert.doesNotThrow(() => assertToneContrastClaims(episode("Два тона — разный смысл.")));
  assert.match(toneContrastClaimErrors(episode(text)).join(), /水饺 3\+3 \/ 睡觉 4\+4/);
  assert.match(toneContrastClaimErrors(episode(text, [card("水饺", "shuǐ jiǎo"), card("睡觉", "shuì jiào")])).join(), /differ in 2/);
});

test("does not interpret negation, generic speech, incomplete marks, or unrelated pairs", () => {
  assert.doesNotThrow(() => assertToneContrastClaims(episode("Не один тон — различаются оба слога.")));
  assert.doesNotThrow(() => assertToneContrastClaims(episode("Один тон в китайском можно выучить за минуту.")));
  assert.doesNotThrow(() => assertToneContrastClaims(episode("Тон меняет смысл.")));
  assert.doesNotThrow(() => assertToneContrastClaims(episode("Один тон меняет смысл.", [card("茶", "chá"), card("买", "mǎi")])));
  assert.doesNotThrow(() => assertToneContrastClaims(episode("Один тон меняет смысл.", [card("水饺", "shuǐjiao"), twoToneCards[1]])));
  assert.doesNotThrow(() => assertToneContrastClaims(episode("Один тон меняет смысл.", [card("水饺", "shuǐx’jiǎo"), twoToneCards[1]])));
  assert.doesNotThrow(() => assertToneContrastClaims(episode("Один тон меняет смысл.", [...twoToneCards, card("杯", "bēi")])));
});

test("uses a disambiguating pinyin apostrophe rather than merging syllables", () => {
  const distinct = [card("西安", "Xī'ān"), card("下安", "xià'àn")];
  const matched = [card("西安", "Xī'ān"), card("喜岸", "xǐ'àn")];
  assert.doesNotThrow(() => assertToneContrastClaims(episode("Один тон меняет смысл.", distinct)));
  assert.match(toneContrastClaimErrors(episode("Один тон меняет смысл.", matched)).join(), /西安 1\+1 \/ 喜岸 3\+4 differ in 2/);
});

test("current unrelated archive stays on the normal production path", async () => {
  const planned = await withLanguage("ru", () => getPlannedEpisode("2026-12-27"));
  const result = await withLanguage("ru", () => liveEventPreflight(planned.episode));
  assert.equal(result.ready, true, JSON.stringify(result));
});
