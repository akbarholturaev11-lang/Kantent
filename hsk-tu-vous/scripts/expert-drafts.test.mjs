import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {assertExpertSource,assertExpertEditorialReady} from "./expert-source.mjs";import {sourceHash} from "./content-attribution.mjs";
const read=f=>JSON.parse(readFileSync(new URL("../content/"+f,import.meta.url),"utf8"));
test("all ten actual localized editorial drafts preserve original brief identity and shared frames",()=>{
 const {items}=read("calendar.json").expertQueue,briefs=read("expert-videos-20261202.json").items;
 for(const row of items){const b=briefs.find(x=>x.id===row.id),ru=read("episodes/"+row.id+".json"),tg=read("locales/tg/episodes/"+row.id+".json"),art=read("lesson-art/"+row.id+".json");
 assertExpertSource(ru,row,b,"ru");assertExpertSource(tg,row,b,"tg",ru);
 assert.equal(ru.scenes[0].narration,b.ru.hook);assert.equal(tg.scenes[0].narration,b.tg.hook);
 assert.equal(ru.scenes.flatMap(s=>s.expertShots).length,art.assets.length);
 assert.deepEqual(ru.scenes.flatMap(s=>s.expertShots.map(x=>x.assetPath)),tg.scenes.flatMap(s=>s.expertShots.map(x=>x.assetPath)));
 for(const e of [ru,tg]){assert.throws(()=>assertExpertEditorialReady(e));assert.equal(e.publishingStatus,"draft");}
 if(b.ru.brandClosing){assert.ok(ru.scenes.at(-1).narration.endsWith(b.ru.brandClosing));assert.ok(tg.scenes.at(-1).narration.endsWith(b.tg.brandClosing));}
 }
});
test("editorial review is bound to exact source, never inferred from draft",()=>{
 const e=read("episodes/expert-real-conversation.json");e.editorialStatus="reviewed";e.learningFactSources=[{url:"https://example.invalid",title:"fixture",supports:"fixture",checkedAt:"2026-12-02"}];
 e.editorialReview={sourceHash:sourceHash(e),reviewer:"test fixture",checkedAt:"2026-12-02",languageChecked:true,claimsChecked:true};
 assert.equal(assertExpertEditorialReady(e),true);e.title="changed";assert.throws(()=>assertExpertEditorialReady(e));
});
