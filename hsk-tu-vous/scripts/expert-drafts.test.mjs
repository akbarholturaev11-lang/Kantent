import test from "node:test";import assert from "node:assert/strict";import {readFileSync,existsSync} from "node:fs";import {assertExpertSource,assertExpertEditorialReady,assertExpertBriefNarration} from "./expert-source.mjs";import {sourceHash} from "./content-attribution.mjs";import {createHash} from "node:crypto";import {assertLiveEventTrackReady} from "./live-event-render.mjs";
const read=f=>JSON.parse(readFileSync(new URL("../content/"+f,import.meta.url),"utf8"));
test("all ten actual localized editorial drafts preserve original brief identity and shared frames",()=>{
 const {items}=read("calendar.json").expertQueue,briefs=read("expert-videos-20261202.json").items;
 const originals=items.filter(row=>row.order<=10);assert.equal(originals.length,10);
 for(const row of originals){const b=briefs.find(x=>x.id===row.id);assert.notEqual(b.editorialStatus,"topic-plan");const ru=read("episodes/"+row.id+".json"),tg=read("locales/tg/episodes/"+row.id+".json"),art=read("lesson-art/"+row.id+".json");
 assertExpertSource(ru,row,b,"ru");assertExpertSource(tg,row,b,"tg",ru);
 assert.equal(ru.scenes[0].narration,b.ru.hook);assert.equal(tg.scenes[0].narration,b.tg.hook);
 for(const [l,e] of [["ru",ru],["tg",tg]])assert.equal(assertExpertBriefNarration(e,b[l]),true);
 assert.equal(ru.scenes.flatMap(s=>s.expertShots).length,art.assets.length);
 assert.deepEqual(ru.scenes.flatMap(s=>s.expertShots.map(x=>x.assetPath)),tg.scenes.flatMap(s=>s.expertShots.map(x=>x.assetPath)));
 for(const e of [ru,tg]){assert.equal(assertExpertEditorialReady(e),true);assert.throws(()=>assertExpertEditorialReady({...e,title:"tampered"}));assert.equal(e.publishingStatus,"draft");}
 if(b.ru.brandClosing){assert.ok(ru.scenes.at(-1).narration.endsWith(b.ru.brandClosing));assert.ok(tg.scenes.at(-1).narration.endsWith(b.tg.brandClosing));}
 }
});
test("extended Expert editorial sources require exact reviewed narration and current live-event visuals for active locales",async()=>{
 const {items}=read("calendar.json").expertQueue,briefs=read("expert-videos-20261202.json").items;
 const tgPolicy=read("weekly-autopilot.json").fourthFormat.prepareLanguages.tg;
 assert.ok(tgPolicy.active===true||(tgPolicy.active===false&&tgPolicy.status==="paused"&&tgPolicy.reason));
 for(const row of items.filter(row=>row.order>10)){
  const b=briefs.find(x=>x.id===row.id);assert.ok(b);if(b.editorialStatus==="topic-plan")continue;
  const ru=read("episodes/"+row.id+".json");
  const tgPath="locales/tg/episodes/"+row.id+".json";
  const tgExists=existsSync(new URL("../content/"+tgPath,import.meta.url));
  if(!tgPolicy.active)assert.ok(!(row.reservation?.targets??[]).some(t=>t.language==="tg"),row.id+": paused TG must not have a reservation target");
  if(tgPolicy.active)assert.ok(tgExists,row.id+": active TG needs localized source");
  const sources=[["ru",ru],...(tgExists?[["tg",read(tgPath)]]:[])];
  for(const [language,e] of sources){
   assertExpertSource(e,row,b,language,ru);
   assert.equal(e.scenes[0].narration,b[language].hook);
   assert.equal(assertExpertBriefNarration(e,b[language]),true);
   assert.equal(assertExpertEditorialReady(e),true);
   assert.throws(()=>assertExpertEditorialReady({...e,title:"tampered"}));
   assert.equal(e.publishingStatus,"draft");
   if(b[language].brandClosing)assert.ok(e.scenes.at(-1).narration.endsWith(b[language].brandClosing));
   // Live-event motion is the current production visual route for extended
   // Expert sources; the exact narration-bound track is required, not fake legacy art.
   const track=await assertLiveEventTrackReady(e);
   assert.ok(track,row.id+": current visual track must not be disabled");
   assert.ok(track.cover?.title&&Object.keys(track.scenes??{}).length,row.id+": authored cover and visual scenes required");
  }
 }
});
test("editorial review is bound to exact source, never inferred from draft",()=>{
 const e=read("episodes/expert-real-conversation.json");delete e.editorialReview;e.editorialStatus="reviewed";e.learningFactSources=[{url:"https://example.invalid",title:"fixture",supports:"fixture",checkedAt:"2026-12-02"}];
 e.editorialReview={sourceHash:sourceHash(e),reviewer:"test fixture",checkedAt:"2026-12-02",languageChecked:true,claimsChecked:true};
 assert.equal(assertExpertEditorialReady(e),true);e.title="changed";assert.throws(()=>assertExpertEditorialReady(e));
});

test("original owner-delivered Markdown file is preserved byte-for-byte",()=>{const bytes=readFileSync(new URL("../content/HSK_AI_10_rolik.md",import.meta.url));assert.equal(createHash("sha256").update(bytes).digest("hex"),"5054aa3a347c111c3ca2be8b340f9af9bad199f5759fa24df7c9ec34678b9269");});

test("current brief stays exact, while useful Expert additions have no word or scene-count cap",()=>{
 const e=read("episodes/expert-real-conversation.json"),b=read("expert-videos-20261202.json").items[0].ru;
 const added={id:"example",kind:"expert-addition",additionReason:"practical-example",narration:"Например, используй новое слово в простом вопросе."};
 const copy=structuredClone(e);copy.scenes.splice(2,0,added);
 assert.equal(assertExpertBriefNarration(copy,b),true);
 const changed=structuredClone(copy);changed.scenes[1].narration+=" Лишний текст.";assert.throws(()=>assertExpertBriefNarration(changed,b));
 const long=structuredClone(copy);long.scenes[2].narration="Попробуй составить вопрос, ответь самостоятельно и проверь значение в словаре. Потом представь другой разговор, в котором это слово подходит, и составь новый пример без подсказки. На следующий день повтори оба предложения и сравни ответы.";assert.equal(assertExpertBriefNarration(long,b),true);
 const multiple=structuredClone(copy);multiple.scenes.splice(2,0,{...added,id:"example-2"},{...added,id:"example-3"});assert.equal(assertExpertBriefNarration(multiple,b),true);
 const revised=structuredClone(e);revised.scenes[1].narration+=" Например, попробуй сказать 我要水.";const revisedBrief={...b,body:revised.scenes.slice(1).map(s=>s.narration).join(" ")};assert.equal(assertExpertBriefNarration(revised,revisedBrief),true);assert.throws(()=>assertExpertBriefNarration(revised,b));
 const cta=structuredClone(copy);cta.scenes[2].narration="Подпишись и скачай.";assert.throws(()=>assertExpertBriefNarration(cta,b));
 const bad=structuredClone(copy);bad.scenes[2].additionReason="filler";assert.throws(()=>assertExpertBriefNarration(bad,b));
 const brand=read("episodes/expert-error-notebook.json"),bb=read("expert-videos-20261202.json").items[7].ru;brand.scenes.push(added);assert.throws(()=>assertExpertBriefNarration(brand,bb));
});

 test("topic-only briefs cannot bypass editorial authoring",()=>{
 const b=read("expert-videos-20261202.json").items.find(x=>x.editorialStatus==="topic-plan");
 assert.ok(b);const row=read("calendar.json").expertQueue.items.find(x=>x.id===b.id);
 assert.throws(()=>assertExpertSource({},row,b,"ru"),/requires localized editorial authoring/);
 });
