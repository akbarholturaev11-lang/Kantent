import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expertPreflight, validateExpertFoundation, isExpertRequest, expertVoicePreflight, validateExpertVoiceChoice } from "./expert-format.mjs";
const read = f => JSON.parse(readFileSync(new URL("../content/"+f,import.meta.url),"utf8"));
const calendar=read("calendar.json"), policy=read("creative-formats.json").expertPolicy, source=read("expert-videos-20261202.json");
const profiles={ru:read("expert-voice-profile.json"),tg:read("locales/tg/expert-voice-profile.json")};
test("expandable Expert briefs, primary schedule untouched and no date reservation",()=>{
 assert.deepEqual(validateExpertFoundation(calendar,policy,source),[]);
 assert.ok(calendar.expertQueue.items.length>=110);
 assert.equal(calendar.expertQueue.items.length,source.items.length);
 assert.equal(calendar.weeklySchedule.days.length,7);
 assert.deepEqual(calendar.weeklySchedule.days.map(x=>x.contentType),["lesson","advertisement","lesson","advertisement","lesson","series-part","series-part"]);
 assert.ok(calendar.expertQueue.items.every(x=>x.date===null));
});
test("explicit preparation asks for missing choices, no API or publish permission",()=>{
 const r=expertPreflight(calendar,policy,source,"today",["ru","tg"],profiles);
 assert.equal(r.stage,"expert-voice-selection-required");
 assert.equal(r.contentId,source.items[0].id);
 assert.ok(r.question.includes("AI"));
 assert.equal(r.productionEnabled,true); assert.equal(r.publicationEnabled,true);
 assert.equal(expertPreflight(calendar,policy,source,source.items[2].id,["tg"],profiles).contentId,source.items[2].id);
 assert.equal(expertPreflight(calendar,policy,source,"2026-12-08",["ru"],profiles).stage,"expert-slot-unassigned");
 assert.equal(isExpertRequest("today"),false);assert.equal(isExpertRequest("expert"),true);
});
test("reject accidental activation, duplicate identity, premature scheduling and missing localization",()=>{
 const unapproved=structuredClone(policy);delete unapproved.activation.firstPreviewPolicy;
 assert.ok(validateExpertFoundation(calendar,unapproved,source).length);
 const brokenGate={...policy,productionEnabled:false,publicationEnabled:true};
 assert.ok(validateExpertFoundation(calendar,brokenGate,source).length);
 assert.ok(validateExpertFoundation(calendar,{...policy,activation:{...policy.activation,ownerWording:""}},source).length);
 const copy=structuredClone(calendar);copy.expertQueue.items[0].id=copy.items[0].id;assert.ok(validateExpertFoundation(copy,policy,source).length);
 const dated=structuredClone(calendar);dated.expertQueue.items[0].date="2026-12-08";assert.ok(validateExpertFoundation(dated,policy,source).length);
 const bad=structuredClone(source);delete bad.items[0].tg;assert.ok(validateExpertFoundation(calendar,policy,bad).length);
 assert.throws(()=>expertPreflight(calendar,policy,source,"today",["en"]));
});
test("old calendar fixtures remain valid without an expert section",()=>assert.deepEqual(validateExpertFoundation({items:[]},undefined,undefined),[]));

test("saved owner choice is not re-requested; reference and candidate remain blocked",()=>{
 const candidate={...profiles.ru,status:"selected-unverified",voiceName:"owner-selected",provider:"candidate-provider",ttsModel:"candidate-model",ownerDecision:"test fixture"};
 const reference={...profiles.tg,status:"reference-received",reference:"owner-reference",ownerDecision:"test fixture"};
 assert.equal(expertVoicePreflight({ru:candidate,tg:reference},["ru","tg"]).stage,"expert-voice-identification-required");
 const two={ru:candidate,tg:{...candidate,locale:"tg-TJ"}};
 assert.equal(expertVoicePreflight(two,["ru","tg"]).stage,"expert-voice-capability-check-required");
 assert.deepEqual(expertVoicePreflight({ru:candidate,tg:profiles.tg},["ru","tg"]).missingLanguages,["tg"]);
 assert.ok(validateExpertVoiceChoice({...candidate,status:"approved"},"ru").length);
 assert.ok(validateExpertVoiceChoice(candidate,"tg").length);
 assert.ok(validateExpertVoiceChoice({...candidate,approval:{}},"ru").length);
});

test("automatic Expert selection skips existing receipt and exact protected language is reconciled",()=>{
 const records=[{status:"scheduled",content:{type:"expert",id:source.items[0].id,language:"ru"}}];
 const next=expertPreflight(calendar,policy,source,"expert",["ru","tg"],profiles,{records});
 assert.equal(next.contentId,source.items[1].id);
 const exact=expertPreflight(calendar,policy,source,source.items[0].id,["ru"],profiles,{records});
 assert.equal(exact.stage,"expert-publication-reconciliation-required");
 const other=expertPreflight(calendar,policy,source,source.items[0].id,["tg"],profiles,{records});
 assert.equal(other.stage,"expert-voice-selection-required");
});


test("100 exact plan rows, preserved stars, expandable queue and safe authoring gate",()=>{
 const plans=source.items.filter(b=>b.sourceUz?.day!==undefined);
 const first=plans.filter(b=>b.sourceUz.day<=100);
 assert.equal(first.length,100);
 assert.deepEqual(first.map(b=>b.sourceUz.day),Array.from({length:100},(_,i)=>i+1));
 assert.deepEqual(first.filter(b=>b.sourceUz.star).map(b=>b.sourceUz.day),[5,15,25,35,45,55,65,75,85,95]);
 assert.equal(new Set(first.map(b=>b.sourceUz.topic)).size,100);
 const pending=plans.find(b=>b.editorialStatus==="topic-plan");
 assert.ok(pending);
 const result=expertPreflight(calendar,policy,source,pending.id,["ru","tg"],profiles);
 assert.equal(result.stage,"expert-authoring-required");
 assert.deepEqual(result.sourceUz,pending.sourceUz);
 const more=structuredClone(source),next=structuredClone(calendar);
 const extra=structuredClone(pending);extra.id="expert-future-plan-test";extra.order=more.items.length+1;extra.sourceUz.day=Math.max(...plans.map(b=>b.sourceUz.day))+1;
 more.items.push(extra);next.expertQueue.items.push({id:extra.id,order:extra.order,date:null,status:"queued"});
 assert.deepEqual(validateExpertFoundation(next,policy,more),[]);
 assert.ok(validateExpertFoundation(calendar,policy,more).length);
 const broken=structuredClone(more);delete broken.items.at(-1).sourceUz.finalPhrase;
 assert.ok(validateExpertFoundation(next,policy,broken).length);
});
