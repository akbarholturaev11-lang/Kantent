import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expertPreflight, validateExpertFoundation, isExpertRequest } from "./expert-format.mjs";
const read = f => JSON.parse(readFileSync(new URL("../content/"+f,import.meta.url),"utf8"));
const calendar=read("calendar.json"), policy=read("creative-formats.json").expertPolicy, source=read("expert-videos-20261202.json");
test("ten additional briefs, primary schedule untouched and no date reservation",()=>{
 assert.deepEqual(validateExpertFoundation(calendar,policy,source),[]);
 assert.equal(calendar.expertQueue.items.length,10);
 assert.equal(calendar.weeklySchedule.days.length,7);
 assert.deepEqual(calendar.weeklySchedule.days.map(x=>x.contentType),["lesson","advertisement","lesson","advertisement","lesson","series-part","series-part"]);
 assert.ok(calendar.expertQueue.items.every(x=>x.date===null));
});
test("explicit preparation asks once per batch, no API or publish permission",()=>{
 const r=expertPreflight(calendar,policy,source,"today",["ru","tg"]);
 assert.equal(r.stage,"expert-voice-selection-required");
 assert.equal(r.contentId,source.items[0].id);
 assert.ok(r.question.includes("AI"));
 assert.equal(r.productionEnabled,false); assert.equal(r.publicationEnabled,false);
 assert.equal(expertPreflight(calendar,policy,source,source.items[2].id,["tg"]).contentId,source.items[2].id);
 assert.equal(expertPreflight(calendar,policy,source,"2026-12-08",["ru"]).stage,"expert-slot-unassigned");
 assert.equal(isExpertRequest("today"),false);assert.equal(isExpertRequest("expert"),true);
});
test("reject accidental activation, duplicate identity, premature scheduling and missing localization",()=>{
 assert.ok(validateExpertFoundation(calendar,{...policy,productionEnabled:true},source).length);
 const copy=structuredClone(calendar);copy.expertQueue.items[0].id=copy.items[0].id;assert.ok(validateExpertFoundation(copy,policy,source).length);
 const dated=structuredClone(calendar);dated.expertQueue.items[0].date="2026-12-08";assert.ok(validateExpertFoundation(dated,policy,source).length);
 const bad=structuredClone(source);delete bad.items[0].tg;assert.ok(validateExpertFoundation(calendar,policy,bad).length);
 assert.throws(()=>expertPreflight(calendar,policy,source,"today",["en"]));
});
test("old calendar fixtures remain valid without an expert section",()=>assert.deepEqual(validateExpertFoundation({items:[]},undefined,undefined),[]));
