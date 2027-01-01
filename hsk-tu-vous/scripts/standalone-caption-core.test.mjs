import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {alignSpokenTokens, createSpokenMatcher, buildHanziReadings} from "./spoken-token-match.mjs";
import {alignSpokenTokens as standalone} from "./vendor/cue-span-align/core.mjs";
const expected = (...tokens)=>tokens.map(text=>({text}));
const heard = (...tokens)=>tokens.map((text,i)=>({text,startMs:100*i,endMs:100*i+90,marker:i}));
const eq=(a,b)=>a===b;
test("vendor is byte-identical to the reviewed MIT source",()=>{
  const text=readFileSync(new URL("./vendor/cue-span-align/core.mjs",import.meta.url));
  assert.equal(createHash("sha1").update("blob "+text.length+"\0").update(text).digest("hex"),"45e8c57cb074d2a665a94e5f3b818df2d73f17b7");
});
test("same generic matcher and output properties for split/shared/resegmented cues",()=>{
  for (const [e,h,match] of [
    [expected("abc"),heard("ab","c"),eq],
    [expected("то","же"),heard("тоже"),createSpokenMatcher({locale:"ru-RU"})],
    [expected("Ӯ","чӣ"),heard("У","чи"),createSpokenMatcher({locale:"tg-TJ"})],
    [expected("bir","oz"),heard("bi","roz"),createSpokenMatcher({locale:"uz-UZ"})],
    [expected("abc","def"),heard("abc"),eq],
    [expected("abc"),heard("abc","extra"),eq],
  ]) assert.deepEqual(alignSpokenTokens(e,h,match),standalone(e,h,match));
  const result=alignSpokenTokens(expected("abc"),heard("ab","c"),eq);
  assert.deepEqual(result.aligned,[{text:"abc",startMs:0,endMs:190,marker:0,mergedParts:2}]);
  assert.deepEqual(alignSpokenTokens(expected("a","b"),heard("ab"),eq,{maxMergeParts:1}),{failedAt:0});
});
test("verified Hanzi readings keep their preexisting behavior",()=>{
  const e=expected("你","好"),h=heard("你好");
  const readings=buildHanziReadings([{hanzi:"你好",pinyin:"nǐ hǎo"}]);
  const match=createSpokenMatcher({locale:"tg-TJ",readings});
  const result=alignSpokenTokens(e,h,match);
  assert.deepEqual(result.aligned,[{...h[0],sharedBy:2},{...h[0],sharedBy:2}]);
});

test("generator's actual pure alignment, timing checks and VTT writer work with the shared core",async()=>{
  // Load only the existing pure function bodies, not the top-level provider runner.
  // Empty synthetic Hanzi glossary; locale matcher and tokenizer are the real ones.
  const source=readFileSync(new URL("./generate-voice-gemini.mjs",import.meta.url),"utf8");
  const section=(start,end)=>{
    const a=source.indexOf(start),b=source.indexOf(end,a+1);
    assert.ok(a>=0&&b>a); return source.slice(a,b);
  };
  const make=new Function("alignSpokenTokens","normalizeVoiceToken","voiceProfile","EPISODE_ID","erhuaBigrams","spokenMatch","dropErhua","simplifiedHan",
    section("function parseOffsetMs(","// Hanzi readings and erhua come only")+section("function captionsFromAligned(","async function resolveFfmpegRuntime(")+"\nreturn {alignWords,writeVtt};");
  const {normalizeVoiceToken}=await import("./voice-language.mjs");
  const {dropErhua,simplifiedHan}=await import("./spoken-token-match.mjs");
  const stt=(rows)=>rows.map(([text,start,end])=>({text,startOffset:start/1000,endOffset:end/1000}));
  for (const [locale,text,rows,gold] of [
    ["tg-TJ","Ӯ китоб хонд.",[["У",0,110],["кит",180,270],["об",280,370],["хонд",430,650]],[
      {text:"Ӯ",startMs:0,endMs:110},{text:"китоб",startMs:180,endMs:370},{text:"хонд.",startMs:430,endMs:650}]],
    ["ru-RU","Это то же самое.",[["Это",0,150],["тоже",170,380],["самое",450,600]],[
      {text:"Это",startMs:0,endMs:150},{text:"то",startMs:170,endMs:380},{text:"же",startMs:170,endMs:380},{text:"самое.",startMs:450,endMs:600}]],
    ["uz-UZ","Men bir oz kutdim.",[["Men",0,120],["bi",130,240],["roz",250,390],["kutdim",410,650]],[
      {text:"Men",startMs:0,endMs:120},{text:"bir",startMs:130,endMs:390},{text:"oz",startMs:130,endMs:390},{text:"kutdim.",startMs:410,endMs:650}]],
  ]){
    const matcher=createSpokenMatcher({locale});
    const {alignWords,writeVtt}=make(alignSpokenTokens,normalizeVoiceToken,{locale},"synthetic-caption-fixture",()=>new Set(),()=>matcher,dropErhua,simplifiedHan);
    const result=alignWords(text,stt(rows),700);
    assert.deepEqual(result,{captions:gold,mismatches:[],timingRepairs:[]});
    assert.ok(writeVtt(result.captions).startsWith("WEBVTT\n\n"));
    assert.ok(writeVtt(result.captions).includes(gold[1].text));
    const missing=alignWords(text,stt(rows.slice(0,-1)),700);
    assert.ok(missing.mismatches.length>0);
    assert.throws(()=>alignWords(text,stt([[rows[0][0],0,900]]),700),/invalid word timing/);
  }
});
