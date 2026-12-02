import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compileExpertShots,validateExpertPresentation} from "./expert-presentation.mjs";
import {cueTimelineSource} from "./cue-timeline.mjs";
const policy=JSON.parse(readFileSync(new URL("../content/visual-system.json",import.meta.url),"utf8")).expertPresentation;
const episode={id:"expert-fixture",kind:"expert",languageCode:"ru-RU",motionDesignStyle:policy.styleId,captionSource:"gemini-word-timestamps",captions:[{text:"Первый",startMs:0,endMs:250},{text:"Второй",startMs:2500,endMs:2750}],scenes:[{id:"hook",kind:"hook",narration:"Первый Второй",startMs:0,endMs:5000,durationFrames:150,expertShots:[{id:"a",cueText:"Первый",assetPath:"lesson-art/expert-fixture/a.jpg",action:"first",focalSubject:"student"},{id:"b",cueText:"Второй",assetPath:"lesson-art/expert-fixture/b.jpg",action:"second",focalSubject:"book"}]}]};
test("expert shots use actual spoken cue, not evenly guessed timing",()=>{assert.equal(validateExpertPresentation(policy),true);assert.deepEqual(compileExpertShots(episode,policy).get("hook").map(x=>x.startFrame),[0,75]);});
test("bad cue, CTA, wrong asset and excessive hold fail closed",()=>{
 for(const mutate of [e=>e.scenes[0].expertShots[1].cueText="missing",e=>e.scenes[0].kind="cta",e=>e.scenes[0].expertShots[0].assetPath="../wrong.jpg",e=>e.scenes[0].durationFrames=400,e=>delete e.captionSource]){const e=structuredClone(episode);mutate(e);assert.throws(()=>compileExpertShots(e,policy));}
});
test("legacy snapshots have no added fields, expert shot edits change source",()=>{
 const legacy={scenes:[{id:"old",kind:"hook"}]};assert.equal(compileExpertShots(legacy,undefined),null);assert.equal(Object.hasOwn(cueTimelineSource(legacy).scenes[0],"expertShots"),false);
 const edit=structuredClone(episode);edit.scenes[0].expertShots[0].headline="new";assert.notDeepEqual(cueTimelineSource(episode),cueTimelineSource(edit));
});
