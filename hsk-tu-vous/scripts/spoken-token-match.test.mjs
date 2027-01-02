import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  alignSpokenTokens, buildHanziReadings, collectHanziPinyinPairs, createSpokenMatcher,
  foldLocaleToken, pinyinCyrillicCandidates, pinyinSyllables,
} from "./spoken-token-match.mjs";

const words = (text, locale) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).flatMap((word) =>
  /^\p{Script=Han}+$/u.test(word) ? Array.from(word) : [word.toLocaleLowerCase("und")]);
const ms = (value) => Math.round(Number.parseFloat(value) * 1000);
// Real Gemini Transcribe response, TG chunk 1, 2026-11-08 bi-comparison take.
const REAL_TG_STT = [["У","0.400s","0.500s"],["аз","0.500s","0.600s"],["ман","0.600s","1.200s"],["қад","1.200s","1.300s"],["баландтар","1.300s","1.900s"],["аст.","1.900s","2.400s"],["Ба","2.500s","2.600s"],["чини","2.600s","3s"],["чи","3s","3.100s"],["мегӯӣ?","3.100s","3.700s"],["Бо","4s","4.500s"],["би","4.500s","5s"],["ё","5.300s","5.500s"],["бо","5.500s","6s"],["ҳен?","6.100s","6.400s"],["Ду","7.100s","7.200s"],["одам","7.200s","7.500s"],["ро","7.500s","7.600s"],["муқоиса","7.600s","8.200s"],["кун.","8.200s","8.400s"]];
const TG_CHUNK_1 = "Ӯ аз ман қадбаландтар аст. Ба чинӣ чӣ мегӯӣ: бо 比 ё бо 很? Ду одамро муқоиса кун.";
const recognizedFrom = (rows) => rows.flatMap(([text, start, end]) =>
  words(text, "tg-TJ").map((token) => ({ text: token, startMs: ms(start), endMs: ms(end) })));
const expectedFrom = (text, locale) => words(text, locale).map((token) => ({ text: token }));

const corpusReadings = () => {
  const pairs = [];
  for (const dir of ["content/episodes", "content/locales/tg/episodes"])
    for (const file of fs.readdirSync(new URL("../" + dir, import.meta.url)))
      if (file.endsWith(".json"))
        collectHanziPinyinPairs(JSON.parse(fs.readFileSync(new URL(`../${dir}/${file}`, import.meta.url), "utf8")), pairs);
  return buildHanziReadings(pairs);
};

test("real TG take: correct speech with ASR spelling variants now aligns, captions keep the source", () => {
  const readings = corpusReadings();
  assert.deepEqual([...readings.get("比")], ["bi"]);
  assert.ok(readings.get("很").has("hen"), "很 is verified by 我很好 | Wǒ hěn hǎo");
  const match = createSpokenMatcher({ locale: "tg-TJ", readings });
  const expected = expectedFrom(TG_CHUNK_1, "tg-TJ");
  const recognized = recognizedFrom(REAL_TG_STT);
  assert.equal(expected.length, 18);
  assert.equal(recognized.length, 20);
  const result = alignSpokenTokens(expected, recognized, match);
  assert.ok(result.aligned, "aligned");
  assert.equal(result.aligned.length, expected.length);
  const compound = result.aligned[3];
  assert.deepEqual([compound.text, compound.startMs, compound.endMs, compound.mergedParts], ["қадбаландтар", 1200, 1900, 2]);
  assert.deepEqual([result.aligned[10].text, result.aligned[13].text], ["би", "ҳен"], "Hanzi matched by verified reading");
  assert.equal(result.aligned[15].text, "одамро");
});

test("the gate still rejects different words, wrong readings and unverified Hanzi", () => {
  const readings = buildHanziReadings([{ hanzi: "比", pinyin: "bǐ" }, { hanzi: "我很好", pinyin: "Wǒ hěn hǎo" }]);
  const match = createSpokenMatcher({ locale: "tg-TJ", readings });
  assert.equal(match("比", "хен"), false);
  assert.equal(match("很", "би"), false);
  assert.equal(match("冷", "лэн"), false, "no verified reading for 冷 → strict");
  assert.equal(match("чӣ", "чи"), true);
  assert.equal(match("чӣ", "чо"), false);
  assert.equal(match("ҳамин", "хамин"), false, "only long-vowel marks fold, not ҳ/х in Tajik words");
  assert.equal(match("比", "bi"), true, "toneless pinyin output is the same syllable");
  // A dropped word cannot be hidden by merging the next one.
  const expected = expectedFrom("Ду одамро муқоиса кун", "tg-TJ");
  const recognized = recognizedFrom([["Ду","0s","0.1s"],["одам","0.1s","0.3s"],["муқоиса","0.3s","0.8s"],["кун","0.8s","1s"]]);
  assert.deepEqual(alignSpokenTokens(expected, recognized, match), { failedAt: 1 });
  // Extra recognized speech is a mismatch too.
  const extra = recognizedFrom([["Ду","0s","0.1s"],["одамро","0.1s","0.3s"],["муқоиса","0.3s","0.8s"],["кун","0.8s","1s"],["рафт","1s","1.2s"]]);
  assert.deepEqual(alignSpokenTokens(expected, extra, match), { failedAt: 4 });
});

test("Palladius candidates cover the project's existing hand aliases", () => {
  const has = (pinyin, cyrillic) => pinyinCyrillicCandidates(pinyin).has(cyrillic.replace(/ь/g, "").replace(/э/g, "е"));
  for (const [pinyin, cyrillic] of [["zài", "цзай"], ["jiā", "цзя"], ["wǒ", "во"], ["xiǎng", "сян"], ["hē", "хэ"],
    ["chá", "ча"], ["yào", "яо"], ["yī", "и"], ["bēi", "бэй"], ["shuǐ", "шуй"], ["èr", "эр"], ["liǎng", "лян"],
    ["shí", "ши"], ["dì", "ди"], ["xué", "сюэ"], ["xiào", "сяо"], ["zì", "цзы"], ["rì", "жи"], ["guó", "го"],
    ["huì", "хуэй"], ["qù", "цюй"], ["nǚ", "нюй"], ["lüè", "люэ"], ["hěn", "хэнь"], ["zhōng", "чжун"]])
    assert.ok(has(pinyin, cyrillic), pinyin + " → " + cyrillic);
  assert.equal(pinyinCyrillicCandidates("xyz").size, 0);
});

test("readings come only from count-matched author pairs", () => {
  const readings = buildHanziReadings([
    { hanzi: "今天比昨天冷。", pinyin: "Jīntiān bǐ zuótiān lěng." },
    { hanzi: "他比我高。", pinyin: "Tā bǐ wǒ gāo." },
  ]);
  // Real RU one-take 2026-11-08: window heard "признак leng"; the author's
  // "Jīntiān … zuótiān lěng" has exactly one valid syllable split for 6 Hanzi.
  assert.deepEqual(Object.fromEntries([...readings].map(([k, v]) => [k, [...v]])),
    { 今: ["jin"], 天: ["tian"], 比: ["bi"], 昨: ["zuo"], 冷: ["leng"], 他: ["ta"], 我: ["wo"], 高: ["gao"] });
  assert.equal(pinyinSyllables("Xī'ān", 2).join(" "), "xi an");
  assert.equal(pinyinSyllables("xian", 1).join(" "), "xian");
  assert.equal(pinyinSyllables("xian xian", 3), null, "ambiguous split → no reading, never guessed");
  assert.equal(pinyinSyllables("hello", 2), null, "not pinyin → no reading");
  assert.equal(buildHanziReadings([{ hanzi: "冷", pinyin: "lěng lěng" }]).has("冷"), false, "count mismatch → skipped");
  assert.equal(foldLocaleToken("Ещё", "ru-RU"), "еще");
});

test("real RU one-take probe: letter names, B for 比 and a joined word, still strict otherwise", () => {
  const readings = buildHanziReadings([{ hanzi: "他比我高", pinyin: "Tā bǐ wǒ gāo" }, { hanzi: "很", pinyin: "hěn" }]);
  const match = createSpokenMatcher({ locale: "ru-RU", readings });
  // 2026-11-08 Gemini Transcribe of the isolated 0.6 s "比" clip, both providers: "B".
  assert.equal(match("比", "B"), true);
  assert.equal(match("很", "B"), false, "B is bi, never hen");
  assert.equal(match("比", "D"), false);
  assert.equal(match("冷", "B"), false, "no verified reading → strict");
  // Window 5 (ru-RU hint): "A би би плюс признак" for "A 比 B плюс признак".
  const expected = ["a", "比", "b", "плюс", "признак"].map((text) => ({ text }));
  const heard = ["A", "би", "би", "плюс", "признак"].map((text, i) => ({ text: text.toLocaleLowerCase("und"), startMs: i * 100, endMs: i * 100 + 90 }));
  assert.equal(alignSpokenTokens(expected, heard, match).aligned.length, 5);
  assert.equal(match("a", "а"), true, "Cyrillic homoglyph of the variable A");
  assert.equal(match("b", "в"), false, "В is a different letter");
  // Gap 6: "Тоже" for "то же" — both written words get the one measured span.
  const joined = alignSpokenTokens([{ text: "то" }, { text: "же" }, { text: "правило" }],
    [{ text: "тоже", startMs: 0, endMs: 300 }, { text: "правило", startMs: 300, endMs: 700 }], match);
  assert.deepEqual(joined.aligned.map((w) => [w.text, w.startMs, w.endMs]), [["тоже", 0, 300], ["тоже", 0, 300], ["правило", 300, 700]]);
  assert.deepEqual(alignSpokenTokens([{ text: "то" }, { text: "же" }], [{ text: "тожи", startMs: 0, endMs: 300 }], match), { failedAt: 0 });
});

test("erhua 儿 comes only from verified pinyin without a syllable for it (real 2026-11-11 有点儿 takes)", async () => {
  const { buildErhuaBigrams, dropErhua, simplifiedHan } = await import("./spoken-token-match.mjs");
  const bigrams = buildErhuaBigrams([
    { hanzi: "有点儿", pinyin: "yǒudiǎnr" },
    { hanzi: "便宜一点儿，可以吗？", pinyin: "piányi yìdiǎnr, kěyǐ ma?" },
    { hanzi: "这儿", pinyin: "zhèr" },
    { hanzi: "女儿", pinyin: "nǚ’ér" },
    { hanzi: "女儿", pinyin: "nǚér" },
    { hanzi: "儿子", pinyin: "érzi" },
    { hanzi: "哪儿", pinyin: "nǎ" },
  ]);
  assert.deepEqual([...bigrams].sort(), ["点儿", "这儿"]);
  assert.deepEqual(dropErhua([..."这个有点儿贵"], bigrams), [..."这个有点贵"]);
  assert.deepEqual(dropErhua([..."女儿"], bigrams), [..."女儿"], "儿 read as a syllable stays");
  assert.deepEqual(dropErhua([..."儿子"], bigrams), [..."儿子"]);
  assert.equal([..."這個有點貴"].map(simplifiedHan).join(""), "这个有点贵");
  assert.equal(simplifiedHan("贵"), "贵");
  assert.equal(simplifiedHan("龘"), "龘", "an unknown character is compared as written");
});

test("real RU recovery clip: 便宜一点儿 heard as 便宜一点(一点) is confirmed without inventing words", async () => {
  const { buildErhuaBigrams, dropErhua, createSpokenMatcher } = await import("./spoken-token-match.mjs");
  const { selectRecoveredBlocks } = await import("./gemini-word-recovery.mjs");
  const bigrams = buildErhuaBigrams([{ hanzi: "一点儿", pinyin: "yìdiǎnr" }]);
  const tokens = dropErhua([..."便宜一点儿可以吗"], bigrams);
  const heard = ["便", "宜", "一", "点", "一", "点", "可", "以", "吗"]
    .map((text, index) => ({ tokens: [text], text, startMs: 18700 + index * 200, endMs: 18800 + index * 200 }));
  const match = createSpokenMatcher({ locale: "ru-RU" });
  assert.equal(selectRecoveredBlocks(tokens, heard, { match }).length, tokens.length);
  assert.throws(() => selectRecoveredBlocks([..."便宜一点儿可以吗"], heard, { match }), /did not exactly transcribe/,
    "without the verified erhua rule the same good audio is rejected");
  assert.throws(() => selectRecoveredBlocks(tokens, heard.filter((b) => b.text !== "宜"), { match }), /did not exactly transcribe/,
    "a missing syllable still fails closed");
});

test("real OpenRouter 2026-11-23 takes: same-word spellings align, different words still fail", () => {
  const readings = buildHanziReadings([{ hanzi: "看", pinyin: "kàn" }, { hanzi: "我", pinyin: "wǒ" }]);
  const ru = createSpokenMatcher({ locale: "ru-RU", readings });
  const tg = createSpokenMatcher({ locale: "tg-TJ", readings });
  assert.equal(ru("看", "can"), true, "English-style spelling of kàn");
  assert.equal(ru("看", "cat"), false);
  assert.equal(tg("баъд", "бад"), true, "ъ is only a glottal mark");
  assert.equal(tg("бигӯӣ", "бигӯй"), true, "final ӣ/й spelling variant");
  assert.equal(tg("баъд", "бод"), false);
  assert.equal(ru("баъд", "бад"), false, "Tajik-only fold");
  assert.equal(tg("во", "我"), true, "alias of 我 heard as the Hanzi");
  assert.equal(tg("во", "看"), false);
});

test("neutral 了 le heard as Tajik-spelled \"ла\"; other e-finals keep their vowel", () => {
  const readings = buildHanziReadings([{ hanzi: "了", pinyin: "le" }, { hanzi: "的", pinyin: "de" }]);
  const tg = createSpokenMatcher({ locale: "tg-TJ", readings });
  assert.equal(tg("了", "ла"), true);
  assert.equal(tg("的", "да"), false);
});

test("OpenRouter zh-hint spellings: Hangul syllables and digits for verified readings only", () => {
  const readings = buildHanziReadings([{ hanzi: "张", pinyin: "zhāng" }, { hanzi: "票", pinyin: "piào" },
    { hanzi: "一", pinyin: "yī" }, { hanzi: "八", pinyin: "bā" }, { hanzi: "几", pinyin: "jǐ" }]);
  const m = createSpokenMatcher({ locale: "ru-RU", readings });
  assert.equal(m("张", "장"), true);
  assert.equal(m("票", "표"), true);
  assert.equal(m("一", "이"), true);
  assert.equal(m("几", "지"), true);
  assert.equal(m("张", "표"), false);
  assert.equal(m("票", "장"), false);
  assert.equal(m("几", "지진"), false, "two syllables are not one");
  assert.equal(m("八", "8"), true);
  assert.equal(m("八", "8:00"), true);
  assert.equal(m("八", "9"), false);
});

test("Tajik -ng spelled \"нг\" and a Hanzi alias heard as Hangul", () => {
  const readings = buildHanziReadings([{ hanzi: "张", pinyin: "zhāng" }, { hanzi: "一", pinyin: "yī" }]);
  const tg = createSpokenMatcher({ locale: "tg-TJ", readings });
  assert.equal(tg("张", "ҷанг"), true);
  assert.equal(tg("张", "ҷан"), true);
  assert.equal(tg("张", "ҷанго"), false);
  assert.equal(tg("и", "이"), true);
  assert.equal(tg("и", "장"), false);
});

test("Uzbek Whisper alignment handles c->ch orthography, merged Hanzi phrases, and re-split compounds", () => {
  const readings = buildHanziReadings([
    ...collectHanziPinyinPairs({ stage: { type: "hanzi", text: "哭", pinyin: "kū" } }),
    { hanzi: "给", pinyin: "gěi" },
    { hanzi: "我想喝茶", pinyin: "wǒ xiǎng hē chá" },
    { hanzi: "一杯水", pinyin: "yì bēi shuǐ" },
  ]);
  const ru = createSpokenMatcher({ locale: "ru-RU", readings });
  assert.equal(ru("哭", "ку"), true);
  assert.equal(ru("哭", "қу"), true);
  assert.equal(ru("哭", "Q"), true);
  assert.equal(ru("哭", "ма"), false);
  const uz = createSpokenMatcher({ locale: "uz-UZ", readings });
  assert.equal(uz("birinchisi", "Birincisi"), true);
  assert.equal(uz("birinchisi", "ikkinchisi"), false);
  assert.equal(uz("bilasiz-u", "bilasizu"), true);
  assert.equal(uz("kitobga", "kitapke"), true);
  assert.equal(uz("berayotganda", "beriyotkende"), true);
  assert.equal(uz("yigirmata", "yigirmatta"), true);
  assert.equal(uz("jumla", "cümlə"), true);
  assert.equal(uz("bo‘lmadi", "bomadi"), true);
  assert.equal(uz("tashlab", "taşla"), true);
  assert.equal(uz("haydovchi", "хайдаучы"), true);
  assert.equal(uz("haydovchi", "xaydaochi"), true);
  assert.equal(uz("ovoz", "awas"), true);
  assert.equal(uz("ovozsiz", "awasuz"), true);
  assert.equal(uz("emas", "imaz"), true);
  assert.equal(uz("mumkin", "munkun"), true);
  assert.equal(uz("yashil", "yašil"), true);
  assert.equal(uz("yaqinlashyapti", "yaqilashyapdi"), true);
  assert.equal(uz("hsk", "eycheskey"), true);
  assert.equal(uz("voice", "voys"), true);
  assert.equal(uz("javobingni", "Джауабиңні"), true);
  assert.equal(uz("ovoz", "ауаз"), true);
  assert.equal(uz("havolani", "хауаланы"), true);
  assert.equal(uz("retsept", "Recipt"), true);
  assert.equal(uz("retsept", "рецепт"), true);
  assert.equal(uz("ovoz", "oz"), false);
  assert.equal(uz("keldi", "ketdi"), false);
  const tg = createSpokenMatcher({ locale: "tg-TJ" });
  assert.equal(tg("комментария", "комментарий"), true);
  assert.equal(tg("комментария", "комментарии"), true);
  assert.equal(tg("навис", "Navis"), true);
  assert.equal(tg("комментария", "барнома"), false);
  const res = alignSpokenTokens(
    [{ text: "birinchisi" }, { text: "我" }, { text: "想" }, { text: "喝" }, { text: "茶" }, { text: "nima" }, { text: "olishingizni" }, { text: "一" }, { text: "杯" }, { text: "水" }],
    [
      { text: "Birincisi", startMs: 100, endMs: 400 },
      { text: "我想喝茶", startMs: 400, endMs: 900 },
      { text: "Nimaolish", startMs: 900, endMs: 1200 },
      { text: "ingizni", startMs: 1200, endMs: 1500 },
      { text: "yibeishui", startMs: 1500, endMs: 2000 },
    ],
    uz,
  );
  const geidan = alignSpokenTokens(
    [{ text: "给" }, { text: "dan" }, { text: "keyin" }],
    [{ text: "Geidan", startMs: 100, endMs: 400 }, { text: "keyin", startMs: 400, endMs: 700 }],
    uz,
  );
  assert.equal(geidan.failedAt, undefined);
  assert.equal(geidan.aligned.length, 3);
  assert.equal(geidan.aligned[0].sharedBy, 2);
  assert.equal(res.failedAt, undefined);
  assert.equal(res.aligned.length, 10);
  assert.equal(res.aligned[1].sharedBy, 4);
  assert.equal(res.aligned[5].startMs, 900);
  assert.equal(res.aligned[5].endMs, 1500);
  assert.equal(res.aligned[7].sharedBy, 3);
  assert.equal(tg("Гугл", "Google"), true);
  assert.equal(tg("Эппл", "Apple"), true);
  assert.equal(tg("Телеграм", "Telegram"), true);
  assert.equal(tg("Гугл", "Apple"), false);
  // Real 2026-12-27 takes: Uzbek final -uv lenition (tekshiruv -> tek + shiru)
  // and Mandarin homorganic u+wu vowel hiatus (服务员 fúwùyuán -> Fu+yuan / 服+员).
  assert.equal(uz("tekshiruv", "tekshiru"), true);
  assert.equal(uz("tekshiruv", "kitob"), false);
});

test("Mandarin homorganic u+wu hiatus (服务 fúwù -> Fu/服) aligns without accepting unrelated words", async () => {
  const { selectExactBlocks } = await import("./gemini-word-recovery.mjs");
  const readings = buildHanziReadings([
    { hanzi: "服务员", pinyin: "fúwùyuán" },
    { hanzi: "买单", pinyin: "mǎidān" },
  ]);
  const uz = createSpokenMatcher({ locale: "uz-UZ", readings });
  const tg = createSpokenMatcher({ locale: "tg-TJ", readings });
  const expected = [{ text: "服" }, { text: "务" }, { text: "员" }, { text: "买" }, { text: "单" }];
  // UZ Whisper: Fu + yuan + maydan
  const uzBlocks = [
    { text: "Fu", tokens: ["Fu"], startMs: 13220, endMs: 13400 },
    { text: "yuan", tokens: ["yuan"], startMs: 13460, endMs: 13800 },
    { text: "买", tokens: ["买"], startMs: 13840, endMs: 14100 },
    { text: "单", tokens: ["单"], startMs: 14100, endMs: 14520 },
  ];
  const uzMatched = selectExactBlocks(expected, uzBlocks, uz);
  assert.equal(uzMatched.reduce((s, m) => s + (m.to - m.from), 0), 5);
  // TG Gemini: 服 + 员 + 买 + 单
  const tgAligned = alignSpokenTokens(
    expected,
    [
      { text: "服", startMs: 27442, endMs: 27742 },
      { text: "员", startMs: 27742, endMs: 28042 },
      { text: "买", startMs: 28342, endMs: 28542 },
      { text: "单", startMs: 28542, endMs: 28842 },
    ],
    tg,
  );
  assert.equal(tgAligned.failedAt, undefined);
  assert.equal(tgAligned.aligned.length, 5);
  assert.equal(tgAligned.aligned[0].sharedBy, 2);
  // Exact 1:1 still wins when 务 IS heard separately
  const exactAligned = alignSpokenTokens(
    expected,
    [
      { text: "服", startMs: 100, endMs: 200 },
      { text: "务", startMs: 200, endMs: 300 },
      { text: "员", startMs: 300, endMs: 400 },
      { text: "买", startMs: 400, endMs: 500 },
      { text: "单", startMs: 500, endMs: 600 },
    ],
    tg,
  );
  assert.equal(exactAligned.aligned[0].sharedBy, undefined);
  // Unrelated tokens or non-wu second character must still fail closed
  assert.notEqual(alignSpokenTokens([{ text: "买" }, { text: "单" }], [{ text: "mai", startMs: 0, endMs: 300 }], uz).failedAt, undefined);
  assert.notEqual(alignSpokenTokens([{ text: "服" }, { text: "务" }], [{ text: "ma", startMs: 0, endMs: 300 }], uz).failedAt, undefined);
  // Real 2026-12-28 TG takes: -ao heard as -ау and -ian heard as -ен/-эн (电脑 -> дэннау, 几号门 -> Ҷиҳаумен).
  const r2 = buildHanziReadings([{ hanzi: "电脑", pinyin: "diànnǎo" }, { hanzi: "几号门", pinyin: "jǐ hào mén" }]);
  const tg2 = createSpokenMatcher({ locale: "tg-TJ", readings: r2 });
  assert.equal(tg2("电", "дэн"), true);
  assert.equal(tg2("脑", "нау"), true);
  assert.equal(tg2("脑", "ма"), false);
  const jhm = selectExactBlocks([{ text: "几" }, { text: "号" }, { text: "门" }], [{ text: "Ҷиҳаумен", tokens: ["Ҷиҳаумен"], startMs: 10700, endMs: 11800 }], tg2);
  assert.equal(jhm.reduce((s, m) => s + (m.to - m.from), 0), 3);
  const dn = selectExactBlocks([{ text: "电" }, { text: "脑" }], [{ text: "дэннау", tokens: ["дэннау"], startMs: 6500, endMs: 7400 }], tg2);
  assert.equal(dn.reduce((s, m) => s + (m.to - m.from), 0), 2);
  // Real 2026-12-28 RU Expert take: unstressed -ие/-ии and akan'ye "а" -> "о".
  const { timedNearMiss } = await import("./gemini-word-recovery.mjs");
  const ru2 = createSpokenMatcher({ locale: "ru-RU" });
  assert.equal(ru2("выполнение", "выполнении"), true);
  assert.equal(ru2("выполнение", "выполнять"), false);
  assert.equal(timedNearMiss("а", "о"), "letter");
  assert.equal(timedNearMiss("а", "и"), null);
});

test("RU city spelling keeps the observed token interval and does not admit another city or missing word",()=>{
 const match=createSpokenMatcher({locale:"ru-RU"});
 assert.equal(match("Сучжоу","Суджоу"),true);
 assert.equal(match("Сучжоу","Шанхай"),false);
 assert.equal(createSpokenMatcher({locale:"tg-TJ"})("Сучжоу","Суджоу"),false);
 const source=[{text:"в",index:0},{text:"сучжоу",index:1},{text:"сяоюй",index:2},{text:"села",index:3}];
 const heard=[{text:"в",startMs:0,endMs:90},{text:"суджоу",startMs:100,endMs:200},
  {text:"сяо",startMs:300,endMs:400},{text:"юй",startMs:400,endMs:500},{text:"села",startMs:600,endMs:700}];
 const {aligned}=alignSpokenTokens(source,heard,match);
 assert.equal(aligned.length,source.length);
 assert.equal(aligned[1].startMs,100);
 assert.equal(aligned[2].startMs,300);
 assert.equal(aligned[2].endMs,500);
 assert.equal(alignSpokenTokens(source,heard.slice(0,-1),match).aligned,undefined);
 assert.equal(match("девяносто","90"),true);
 assert.equal(match("двенадцать","12"),true);
 assert.equal(match("одну","1"),true);
 assert.equal(match("девяносто","80"),false);
 // Real 2027-01-02 multi-voice Episode 1 V5 Whisper RU spellings & compound numbers.
 assert.equal(match("Чэнь","Чень"),true);
 assert.equal(match("динцзинь","диндзинь"),true);
 assert.equal(match("Чэнь","Фэнь"),false);
 const nums=alignSpokenTokens(
  [{text:"сорок"},{text:"две"},{text:"тысячи"},{text:"сто"},{text:"восемьдесят"}],
  [{text:"42",startMs:0,endMs:500},{text:"тысячи",startMs:500,endMs:900},{text:"180",startMs:1000,endMs:1700}],
  match,
 );
 assert.equal(nums.failedAt,undefined);
 assert.equal(nums.aligned.length,5);
 assert.equal(nums.aligned[0].sharedBy,2);
 assert.equal(nums.aligned[3].sharedBy,2);
 assert.notEqual(alignSpokenTokens([{text:"сорок"},{text:"три"}], [{text:"42",startMs:0,endMs:500}], match).failedAt,undefined);
});
