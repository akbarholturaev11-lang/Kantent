import test from "node:test";
import assert from "node:assert/strict";
import {selectExactBlocks,buildRecoveryPlan,selectRecoveredBlocks,mergeRecoveredBlocks} from "./gemini-word-recovery.mjs";

const expected=(...pairs)=>pairs.map(([text,language])=>({text,language}));
const block=(text,tokens,startMs,endMs)=>({text,tokens,startMs,endMs});

test("recover suffix Mandarin only with real source audio boundaries",()=>{
  const words=expected(["представьте","locale"],["как","locale"],["这","zh"],["个","zh"],["贵","zh"]);
  const original=[block("Представьте",["представьте"],100,500),block("как",["как"],600,900)];
  const plan=buildRecoveryPlan(words,original,2800);
  assert.equal(plan.gaps.length,1);
  assert.deepEqual(plan.gaps[0],{from:2,to:5,startMs:900,endMs:2800,language:"zh",tokens:["这","个","贵"]});
  const clip=[block("这个贵",["这","个","贵"],1100,2300)];
  const recovered=selectRecoveredBlocks(plan.gaps[0].tokens,clip);
  const merged=mergeRecoveredBlocks(words,original,plan,[recovered]);
  assert.equal(merged.length,3);
  assert.deepEqual(merged.map(x=>x.text),["Представьте","как","这个贵"]);
});
test("recover Tajik prefix using measured next word start, not estimated position",()=>{
  const words=expected(["дар","locale"],["бозор","locale"],["这","zh"],["个","zh"]);
  const original=[block("这",["这"],1200,1400),block("个",["个"],1400,1600)];
  const plan=buildRecoveryPlan(words,original,1900);
  assert.deepEqual(plan.gaps[0],{from:0,to:2,startMs:0,endMs:1200,language:"locale",tokens:["дар","бозор"]});
  const recovered=selectRecoveredBlocks(plan.gaps[0].tokens,[block("Дар",["дар"],100,420),block("бозор",["бозор"],450,950)]);
  const merged=mergeRecoveredBlocks(words,original,plan,[recovered]);
  assert.deepEqual(merged.map(x=>x.text),["Дар","бозор","这","个"]);
});
test("recover internal Mandarin span with two real provider anchors",()=>{
  const words=expected(["это","locale"],["有","zh"],["点","zh"],["贵","zh"],["дальше","locale"]);
  const original=[block("это",["это"],100,390),block("дальше",["дальше"],1750,2150)];
  const p=buildRecoveryPlan(words,original,2450);
  assert.deepEqual([p.gaps[0].startMs,p.gaps[0].endMs],[390,1750]);
  const good=selectRecoveredBlocks(p.gaps[0].tokens,[block("有点贵",["有","点","贵"],400,1700)]);
  assert.equal(mergeRecoveredBlocks(words,original,p,[good]).length,3);
});
test("do not invent or interpolate a word when model omits one",()=>{
  assert.throws(()=>selectRecoveredBlocks(["有","点","儿","贵"],[
    block("有",["有"],100,230),block("点",["点"],230,400),block("贵",["贵"],430,600),
  ]),/did not exactly/);
});
test("do not accept a recovered clip out of time sequence",()=>{
  const words=expected(["a","locale"],["b","locale"]);
  const orig=[];
  const p=buildRecoveryPlan(words,orig,2000);
  assert.throws(()=>selectRecoveredBlocks(p.gaps[0].tokens,[
    block("a",["a"],900,1100),block("b",["b"],200,500),
  ]),/moves backwards/);
});
test("an interleaved locale+Mandarin gap is one mixed clip; unknown language mixes still fail",()=>{
  // Real 2026-11-08 RU take: "с 比 или с 很" dropped between verified words.
  const words=expected(["по","locale"],["с","locale"],["比","zh"],["или","locale"],["с","locale"],["很","zh"],["посмотрите","locale"]);
  const original=[block("по",["по"],2500,3400),block("посмотрите",["посмотрите"],5900,6500)];
  const plan=buildRecoveryPlan(words,original,8000);
  assert.deepEqual(plan.gaps.map(g=>[g.language,g.startMs,g.endMs,g.tokens]),[["mixed",3400,5900,["с","比","или","с","很"]]]);
  assert.throws(()=>buildRecoveryPlan([{text:"x",language:"en"},{text:"有",language:"zh"}],[],2000),/mixes languages/);
});
test("a provided matcher accepts verified spellings in original and recovered blocks",()=>{
  const words=expected(["бо","locale"],["比","zh"]);
  const match=(wanted,heard)=>wanted===heard||(wanted==="比"&&heard==="би");
  const plan=buildRecoveryPlan(words,[block("бо",["бо"],0,300),block("би",["би"],300,600)],1000,{match});
  assert.equal(plan.gaps.length,0);
  assert.equal(buildRecoveryPlan(words,[block("бо",["бо"],0,300),block("би",["би"],300,600)],1000).gaps.length,1,
    "without a matcher the default stays strict");
  assert.deepEqual(selectRecoveredBlocks(["比"],[block("би",["би"],10,200)],{match}).map(b=>b.text),["би"]);
});
test("discard extra unverified words, never use them to fill missing tokens",()=>{
  const words=expected(["а","locale"],["这","zh"],["贵","zh"]);
  const original=[block("а",["а"],100,300),block("hallucinated",["hallucinated"],350,450)];
  const p=buildRecoveryPlan(words,original,1800);
  assert.equal(p.matches.length,1);
  assert.deepEqual(p.gaps[0].tokens,["这","贵"]);
});
test("split recognizer words cover one written word, as one merged annotation",()=>{
  const words=expected(["ман","locale"],["қадбаландтар","locale"],["аст","locale"]);
  const original=[block("ман",["ман"],0,500),block("қад",["қад"],500,700),block("баландтар",["баландтар"],700,1300),block("аст",["аст"],1300,1600)];
  const plan=buildRecoveryPlan(words,original,2000);
  assert.equal(plan.gaps.length,0);
  assert.deepEqual(plan.matches.map(m=>[m.from,m.to,m.blockCount]),[[0,1,1],[1,2,2],[2,3,1]]);
  const merged=mergeRecoveredBlocks(words,original,plan,[]);
  assert.deepEqual(merged.map(b=>[b.text,b.startMs,b.endMs]),[["ман",0,500],["қадбаландтар",500,1300],["аст",1300,1600]]);
  // Concatenation must be exact: a different second half is not accepted.
  const wrong=[block("ман",["ман"],0,500),block("қад",["қад"],500,700),block("баланд",["баланд"],700,1300),block("аст",["аст"],1300,1600)];
  assert.equal(buildRecoveryPlan(words,wrong,2000).gaps.length,1);
});
test("X-10: single-hint language passes over the same audio fill what the mixed pass dropped",()=>{
  // Real TG chunk 2 shape: the mixed-hint pass returned only the Mandarin.
  const words=expected(["дуруст","locale"],["他","zh"],["比","zh"],["我","zh"],["高","zh"],["ӯ","locale"],["аз","locale"],["ман","locale"]);
  const mixedPass=[block("他",["他"],900,1100),block("比",["比"],1100,1300),block("我",["我"],1300,1500),block("高",["高"],1500,1800)];
  const localePass=[block("Дуруст",["дуруст"],200,800),block("би",["би"],1100,1300),block("Ӯ",["ӯ"],2000,2200),block("аз",["аз"],2200,2400),block("ман",["ман"],2400,2800)];
  const zhPass=[block("他",["他"],900,1100),block("比",["比"],1100,1300),block("我",["我"],1300,1500),block("高",["高"],1500,1800)];
  assert.ok(buildRecoveryPlan(words,mixedPass,3000).gaps.length>0,"the mixed pass alone has gaps");
  const combined=[...mixedPass,...localePass,...zhPass].sort((a,b)=>a.startMs-b.startMs||a.endMs-b.endMs);
  const plan=buildRecoveryPlan(words,combined,3000);
  assert.equal(plan.gaps.length,0);
  const merged=mergeRecoveredBlocks(words,combined,plan,[]);
  assert.deepEqual(merged.map(b=>b.text),["Дуруст","他","比","我","高","Ӯ","аз","ман"]);
  assert.ok(merged.every((b,i)=>i===0||b.startMs>=merged[i-1].startMs),"time ordered");
});
test("one recognized word covering two written words keeps one measured span", () => {
  const words = expected(["то","locale"],["же","locale"],["правило","locale"]);
  const plan = buildRecoveryPlan(words, [block("Тоже",["тоже"],0,300), block("правило",["правило"],300,700)], 1000);
  assert.equal(plan.gaps.length, 0);
  const merged = mergeRecoveredBlocks(words, [block("Тоже",["тоже"],0,300), block("правило",["правило"],300,700)], plan, []);
  assert.deepEqual(merged.map((b) => [b.text, b.covers ?? 1]), [["Тоже",2],["правило",1]]);
  const gapPlan = buildRecoveryPlan(words, [block("правило",["правило"],500,900)], 1000);
  const got = selectRecoveredBlocks(gapPlan.gaps[0].tokens, [block("Тоже",["тоже"],100,400)]);
  assert.deepEqual(mergeRecoveredBlocks(words, [block("правило",["правило"],500,900)], gapPlan, [got.map((b) => ({ ...b }))]).map((b) => b.text), ["Тоже","правило"]);
});
test("a missing word between touching verified neighbours is marked, not fatal for other gaps", () => {
  const words = expected(["a","locale"],["b","locale"],["c","locale"],["d","locale"],["e","locale"]);
  const plan = buildRecoveryPlan(words, [block("a",["a"],0,300), block("c",["c"],300,600), block("e",["e"],900,1200)], 1500);
  assert.deepEqual(plan.gaps.map((g) => [g.tokens.join(" "), g.startMs, g.endMs, Boolean(g.noAudio)]),
    [["b",300,300,true],["d",600,900,false]]);
});

test("exact one-to-one pairing wins over a merged span (clean words are never merged)",()=>{
  const words=expected(["дар","locale"],["бозор","locale"]);
  const blocks=[block("Дар",["дар"],100,420),block("бозор",["бозор"],450,950)];
  const picked=selectRecoveredBlocks(["дар","бозор"],blocks);
  assert.deepEqual(picked.map(x=>x.text),["Дар","бозор"]);
});
test("a boundary shifted between two adjacent locale words keeps its measured spans (real TG 2026-11-11 «чинӣ чӣ» heard «чи ничи»)",()=>{
  const words=expected(["ба","locale"],["чинӣ","locale"],["чӣ","locale"]);
  const original=[block("Ба",["ба"],100,300)];
  const plan=buildRecoveryPlan(words,original,2000);
  const recovered=selectRecoveredBlocks(["чинӣ","чӣ"],[block("чи",["чи"],400,600),block("ничи",["ничи"],650,1100)],
    {match:(wanted,heard)=>wanted===heard||wanted.replaceAll("ӣ","и")===heard});
  assert.equal(recovered.length,1,"the two expected words are covered by one merged measured span");
  const merged=mergeRecoveredBlocks(words,original,plan,[recovered]);
  assert.deepEqual(merged.map(x=>x.startMs),[100,400]);
  assert.deepEqual(merged[1].tokens,["чинӣ","чӣ"],"source token boundaries are restored for the whole-narration alignment");
  assert.equal(merged[1].endMs,1100);
});

test("the same spoken word from two passes is one block (real RU 2026-11-28 negative gap)", async () => {
  const { dedupeSameWordBlocks } = await import("./gemini-word-recovery.mjs");
  const blocks = [
    { text: "и", tokens: ["и"], startMs: 24754, endMs: 24954 },
    { text: "и", tokens: ["и"], startMs: 24850, endMs: 24950 },
    { text: "получает", tokens: ["получает"], startMs: 24954, endMs: 25454 },
    { text: "и", tokens: ["и"], startMs: 30000, endMs: 30100 },
  ];
  const kept = dedupeSameWordBlocks(blocks);
  assert.deepEqual(kept.map((b) => b.startMs), [24754, 24954, 30000]);
});

test("owner 2026-11-23: timed translation or one-letter miss takes the script form at the provider slot", async () => {
  const { selectTimedSubstitution, timedNearMiss } = await import("./gemini-word-recovery.mjs");
  assert.equal(timedNearMiss("个", "г"), "translation");
  assert.equal(timedNearMiss("харидӣ", "хариде"), "letter");
  assert.equal(timedNearMiss("и", "в"), null);
  assert.equal(timedNearMiss("купить", "продать"), null);
  const gap = { startMs: 1000, endMs: 2000 };
  const blocks = [
    { text: "калимаи", tokens: ["калимаи"], startMs: 1000, endMs: 1400 },
    { text: "г", tokens: ["г"], startMs: 1420, endMs: 1600 },
    { text: "нагӯ", tokens: ["нагӯ"], startMs: 1620, endMs: 1990 },
  ];
  const result = selectTimedSubstitution(["калимаи", "个", "нагӯ"], blocks, { gap });
  assert.deepEqual(result.blocks.map((b) => [b.text, b.startMs, b.endMs]),
    [["калимаи", 1000, 1400], ["个", 1420, 1600], ["нагӯ", 1620, 1990]]);
  assert.equal(result.blocks[1].ownerTimedSubstitution, "translation");
  // Count mismatch, too many substitutions, or an unrelated word stay blockers.
  assert.equal(selectTimedSubstitution(["калимаи", "个", "нагӯ"], blocks.slice(0, 2), { gap }), null);
  assert.equal(selectTimedSubstitution(["a", "个", "b"], blocks, { gap }), null);
  assert.equal(selectTimedSubstitution(["калимаи", "个", "бигӯ"], blocks, { gap }), null);
  assert.equal(selectTimedSubstitution(["калимаи", "个", "нагӯ"], blocks, { gap: { startMs: 1500, endMs: 2000 } }), null);
});

test("pure Hanzi phrase matches one provider-timed phonetic transliteration block inside verified gap", async () => {
  const { selectTimedSubstitution } = await import("./gemini-word-recovery.mjs");
  const gap = { startMs: 1170, endMs: 1790 };
  const blocks = [
    { text: "Говорят,", tokens: ["говорят"], startMs: 470, endMs: 1100 },
    { text: "сессия,", tokens: ["сессия"], startMs: 1100, endMs: 1790 },
    { text: "ты", tokens: ["ты"], startMs: 1790, endMs: 1800 },
  ];
  const result = selectTimedSubstitution(["谢", "谢"], blocks, { gap });
  assert.equal(result.blocks.length, 1);
  assert.equal(result.blocks[0].text, "谢谢");
  assert.equal(result.blocks[0].covers, 2);
  assert.equal(result.blocks[0].startMs, 1100);
  assert.equal(result.blocks[0].endMs, 1790);
});

test("multi-Hanzi zh recovery block covers contiguous missing Hanzi prefix when tail is already anchored", () => {
  const words = expected(
    ["uzatadi", "locale"], ["我", "zh"], ["给", "zh"], ["你", "zh"], ["一", "zh"], ["本", "zh"], ["书", "zh"], ["men", "locale"],
  );
  const original = [
    block("uzatadi", ["uzatadi"], 2710, 3600),
    block("shu", ["书"], 4630, 5210),
    block("men", ["men"], 5210, 5920),
  ];
  const plan = buildRecoveryPlan(words, original, 6500);
  assert.deepEqual(plan.gaps[0].tokens, ["我", "给", "你", "一", "本"]);
  const recovered = selectRecoveredBlocks(plan.gaps[0].tokens, [
    block("我给你一本书", ["我", "给", "你", "一", "本", "书"], 3600, 4630),
  ]);
  assert.equal(recovered[0].covers, 5);
  const merged = mergeRecoveredBlocks(words, original, plan, [recovered]);
  assert.deepEqual(merged.map((b) => b.tokens), [["uzatadi"], ["我", "给", "你", "一", "本"], ["书"], ["men"]]);
  // Reject matching a single char against a long unrelated 6-Hanzi prompt hallucination.
  assert.throws(() => selectRecoveredBlocks(["给"], [
    block("我给你一本书", ["我", "给", "你", "一", "本", "书"], 8000, 8210),
  ]), /did not exactly/);
  // Accept an exact 3+ char contiguous Hanzi sub-slice inside a full recovered sentence.
  const mid = selectRecoveredBlocks(["的", "汉", "语"], [
    block("你的汉语课怎么样", ["你", "的", "汉", "语", "课", "怎", "么", "样"], 15120, 15480),
  ]);
  assert.equal(mid.length, 1);
  assert.equal(mid[0].covers, 3);
  // Also works when RU transcription aliases map 我->во / 一->и inside a pure-Hanzi zh block.
  const aliased = selectRecoveredBlocks(["во", "给", "你", "и", "本"], [
    block("我给你一本书", ["во", "给", "你", "и", "本", "书"], 4410, 5400),
  ]);
  assert.equal(aliased.length, 1);
  assert.equal(aliased[0].covers, 5);
});

test("recovery matches verified Hanzi plus Uzbek suffix joined into one spoken token", async () => {
  const { createSpokenMatcher } = await import("./spoken-token-match.mjs");
  const match = createSpokenMatcher({ locale: "uz-UZ", readings: new Map([["给", new Set(["gei"])]]) });
  const recovered = selectRecoveredBlocks(["给", "dan"], [block("Geidan", ["geidan"], 8000, 8420)], { match });
  assert.equal(recovered.length, 1);
  assert.equal(recovered[0].covers, 2);
  const gaydan = selectRecoveredBlocks(["给", "dan"], [block("Gaydan", ["gaydan"], 10920, 11330)], { match });
  assert.equal(gaydan.length, 1);
  assert.equal(gaydan[0].covers, 2);
  const kuMatch = createSpokenMatcher({ locale: "uz-UZ", readings: new Map([["哭", new Set(["ku"])]]) });
  const kunu = selectRecoveredBlocks(["哭", "ni"], [block("ku'nu", ["ku'nu"], 22100, 22440)], { match: kuMatch });
  assert.equal(kunu.length, 1);
  assert.equal(kunu[0].covers, 2);
  assert.throws(() => selectRecoveredBlocks(["哭", "ni"], [block("kuxx", ["kuxx"], 22100, 22440)], { match: kuMatch }));
});

test("clamped context pass resolves 1-of-3 cross-script Hanzi transliteration inside verified gap", async () => {
  const { selectTimedSubstitution } = await import("./gemini-word-recovery.mjs");
  const { createSpokenMatcher } = await import("./spoken-token-match.mjs");
  const match = createSpokenMatcher({
    locale: "ru-RU",
    readings: new Map([["等", new Set(["deng"])], ["下", new Set(["xia"])]]),
  });
  const gap = { startMs: 5260, endMs: 5830 };
  const clamped = [
    { text: "дам", tokens: ["дам"], startMs: 5260, endMs: 5590, clampedToVerifiedGap: true },
    { text: "и", tokens: ["и"], startMs: 5590, endMs: 5730 },
    { text: "ся", tokens: ["ся"], startMs: 5730, endMs: 5830, clampedToVerifiedGap: true },
  ];
  const result = selectTimedSubstitution(["等", "и", "下"], clamped, { match, gap });
  assert.ok(result);
  assert.deepEqual(result.blocks.map((b) => [b.text, b.startMs, b.endMs]),
    [["等", 5260, 5590], ["и", 5590, 5730], ["ся", 5730, 5830]]);
  assert.equal(result.pairs.filter((p) => p.kind !== "exact").length, 1);
});

test("buildRecoveryPlan does not partially consume a misrecognized multi-Hanzi token into a noAudio gap", () => {
  const words = expected(
    ["способом", "locale"], ["怎", "zh"], ["么", "zh"], ["样", "zh"], ["каково", "locale"],
  );
  const original = [
    block("способом,", ["способом"], 1890, 2710),
    block("怎么眼,", ["怎", "么", "眼"], 2710, 3110),
    block("каково", ["каково"], 3110, 3650),
  ];
  const plan = buildRecoveryPlan(words, original, 5000);
  assert.equal(plan.gaps.length, 1);
  assert.deepEqual(plan.gaps[0].tokens, ["怎", "么", "样"]);
  assert.equal(plan.gaps[0].startMs, 2710);
  assert.equal(plan.gaps[0].endMs, 3110);
  assert.equal(Boolean(plan.gaps[0].noAudio), false);
});

test("single hyphenated transliteration block inside verified gap resolves 1-of-3 substitution", async () => {
  const { selectTimedSubstitution } = await import("./gemini-word-recovery.mjs");
  const { createSpokenMatcher } = await import("./spoken-token-match.mjs");
  const match = createSpokenMatcher({
    locale: "ru-RU",
    readings: new Map([["等", new Set(["deng"])], ["下", new Set(["xia"])]]),
  });
  const gap = { startMs: 10161, endMs: 10870 };
  const ok = selectTimedSubstitution(
    ["等", "и", "下"],
    [{ text: "«дан-и-ся»", tokens: ["дан-и-ся"], startMs: 10160, endMs: 10870 }],
    { match, gap },
  );
  assert.ok(ok);
  assert.equal(ok.blocks.length, 1);
  assert.equal(ok.blocks[0].covers, 3);
  assert.equal(ok.pairs.filter((p) => p.kind !== "exact").length, 1);
  // Still fails closed if > half the sub-tokens do not match.
  const bad = selectTimedSubstitution(
    ["等", "и", "下"],
    [{ text: "«дан-а-дом»", tokens: ["дан-а-дом"], startMs: 10160, endMs: 10870 }],
    { match, gap },
  );
  assert.equal(bad, null);
});
