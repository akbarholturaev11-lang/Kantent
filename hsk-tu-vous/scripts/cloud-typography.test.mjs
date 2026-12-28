import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {CLOUD_TYPOGRAPHY,validateTypographyProfile,fitHeadlineDash,loadCloudFonts,collectTypographyText} from "./cloud-typography.mjs";
const opts={maxLines:3,lineHeight:1.08,room:258};
const token=text=>({text,frame:0,highlight:false});
const route=["Способ","или","дорога","—","怎么"].map(token);
const measure=(t,size)=>({"Способ":3.9,"или":1.9,"дорога":4, "—":.95,"怎么":2.32}[t.text]??1)*size;
test("explicit candidate accepts only live-event review, not reusable production drafts",()=>{
  assert.doesNotThrow(()=>validateTypographyProfile(undefined,1,true));
  assert.doesNotThrow(()=>validateTypographyProfile(CLOUD_TYPOGRAPHY,3,false));
  for(const x of [[CLOUD_TYPOGRAPHY,1,false],[CLOUD_TYPOGRAPHY,3,true],["typo",3,false],[null,3,false]])
    assert.throws(()=>validateTypographyProfile(...x),/explicit live-event review/);
});
test("measured orphan dash only, maintains original tokens and timing",()=>{
  const before=structuredClone(route);
  const result=fitHeadlineDash(route,78,816,measure,opts);
  assert.deepEqual(result.pairs,[2]); assert.ok(result.size<78&&result.size>=70.2);
  assert.deepEqual(route,before);
  assert.deepEqual(fitHeadlineDash(route.slice(0,2),78,816,measure,opts),{size:78,pairs:[]});
});
test("no unbounded shrink, overflow or icon/dash pairing; editorial HOLD",()=>{
  assert.throws(()=>fitHeadlineDash(route,78,600,measure,opts),/more than 10%|exceeds/);
  assert.throws(()=>fitHeadlineDash([token("X")],78,20,measure,opts),/exceeds/);
  assert.throws(()=>fitHeadlineDash([{text:"",icon:"a"},token("—")],78,100,(_,size)=>size,opts),/preceding word/);
});
test("font gate fails closed on empty/failed/mismatched faces and missing API",async()=>{
  for(const faces of [[],[{status:"error",family:"Inter Variable"}],[{status:"loaded",family:"System Sans"}]])
    await assert.rejects(loadCloudFonts({load:async()=>faces,check:()=>true,ready:Promise.resolve()},"公开"),/unavailable/);
  await assert.rejects(loadCloudFonts({}, ""),/missing/);
  await assert.rejects(loadCloudFonts({load:async()=>{throw Error("fetch failed")},check:()=>true},""),/fetch failed/);
  const loaded=[]; await loadCloudFonts({load:async(q,t)=>{loaded.push([q,t]);return [{status:"loaded",family:q.match(/"([^"]+)"/)[1]}]},check:()=>true,ready:Promise.resolve()},"公开");
  assert.equal(loaded.length,10); assert.ok(loaded.every(([,text])=>text.includes("公开")));
  assert.equal(collectTypographyText({x:"a",y:["a","b"]}),"a b");
  assert.throws(()=>collectTypographyText("x".repeat(500001)),/bounded/);
});
const read=p=>fs.readFileSync(new URL(p,import.meta.url),"utf8");
test("actual live caption and phrase inherit scoped pinned fonts; original timing, weights and punctuation reserve intact",()=>{
  const tr=read("../src/live-event/LiveEventTrack.tsx"), stage=read("../src/live-event/Stages.tsx"), theme=read("../src/live-event/theme.tsx"), gate=read("../src/live-event/CloudTypographyGate.tsx"), comp=read("../src/EpisodeComposition.tsx"), runner=read("./render-platform-videos.mjs");
  assert.match(tr,/const age = f - token.frame/); assert.match(tr,/const age = f - w.frame/);
  assert.match(tr,/fontFamily: CJK.test\(w.text\) \? HANZI_FONT : FONT, fontWeight: 650/);
  assert.match(tr,/cloudFontStyle/); assert.match(tr,/useCloudHeadline\(event\)/);
  assert.match(stage,/PUNCT.test\(ch\) \? \.5 : 1/); assert.match(stage,/hanziStyle\(PUNCT.test\(ch\) \? size \* \.7 : size/);
  assert.match(stage,/fontFamily: FONT, fontWeight: 600, fontSize: Math.min\(58, size \* \.32\)/);
  assert.match(theme,/fontWeight: 700, fontSize: size/); assert.match(theme,/--kantent-live-font, \$\{LIVE.fontFamily\}/);
  assert.match(gate,/await loadCloudFonts\(document.fonts/); assert.match(gate,/if\(layouts\)continueRender\(handle\)/); assert.match(gate,/cancelRender/);
  assert.match(comp,/typographyProfile=\{typographyProfile\}/); assert.match(comp,/defaultProps=\{\{ episode: seedEpisode/);
  assert.match(runner,/validateTypographyProfile\(typographyProfile,3,Boolean\(draft\)\)/);
  assert.match(runner,/validateTypographyProfile\(typographyProfile,live.motionVersion\)/);
});
