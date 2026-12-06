import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { suggestSemanticShots } from "./semantic-shot-adviser.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=(file)=>JSON.parse(fs.readFileSync(path.join(root,"content",file),"utf8"));
const pool=()=>read("episodes/hui-vs-neng-pool-20261028.json");

test("pool distinction proposes the authored location and closed access, not imaginary swimming motions",()=>{
  const before=pool();
  const raw=JSON.stringify(before);
  const plan=suggestSemanticShots(before);
  assert.equal(JSON.stringify(before),raw);
  assert.equal(plan.mode,"suggestions-only");
  assert.equal(plan.productionEnabled,false);
  assert.equal(plan.autoApplied,false);
  assert.equal(plan.scenes.length,5);
  const hook=plan.scenes.find(s=>s.sceneId==="hook");
  assert.equal(hook.proposedShot.environmentId,"pool");
  assert.deepEqual(hook.proposedShot.actorIds,[]);
  assert.ok(hook.actionCandidates.some(a=>a.proposedAction==="show-blocked" && a.proposedCueText==="закрыт"));
  assert.ok(hook.actionCandidates.every(a=>a.status==="proposal-only-unverified-by-transcript"));
  const skill=plan.scenes.find(s=>s.sceneId==="skill");
  assert.ok(skill.unsupportedConcepts.some(x=>x.includes("Swimming")));
  assert.ok(plan.scenes.every(s=>s.requiresOwnerReview));
});

test("direction verbs produce opposite physical motion proposals, grounded in narration and correct Hanzi",()=>{
  const episode={id:"test-lai-qu",date:"2026-11-02",topic:"Как идти",scenes:[{
    id:"movement",kind:"example",narration:"На улице человек приходит и уходит.",
    headline:"来 и 去",
    visualBeats:[{hero:"来"},{hero:"去"}]
  }]};
  const plan=suggestSemanticShots(episode);
  const scene=plan.scenes[0];
  assert.equal(scene.proposedShot.environmentId,"street");
  assert.deepEqual(scene.proposedShot.actorIds,["traveler"]);
  assert.equal(scene.proposedShot.cameraStyle,"follow");
  assert.deepEqual(scene.actionCandidates.map(x=>[x.proposedAction,x.proposedCueText,x.suggestedBeatIndex]),
   [["approach-camera","приходит",0],["move-away","уходит",1]]);
  assert.equal(scene.actionCandidates.every(x=>x.reviewRequired.some(t=>t.includes("Gemini"))),true);
});

test("no action is invented for a negated direction",()=>{
 const episode={id:"test-negative",scenes:[{id:"one",kind:"example",narration:"Он не приходит домой.",visualBeats:[{hero:"来"}]}]};
 const plan=suggestSemanticShots(episode);
 assert.deepEqual(plan.scenes[0].actionCandidates,[]);
 assert.match(plan.scenes[0].warnings.join(" "),/Negated/);
});

test("no student is added to text-only or abstract grammar shot",()=>{
 const lesson={id:"test-abstract",scenes:[{id:"one",kind:"context",narration:"Эта частица меняет грамматический смысл.",visualBeats:[{hero:"了"}]},
 {id:"two",kind:"example",narration:"Сравните два предложения.",visualBeats:[{hero:"了"}]}]};
 const plan=suggestSemanticShots(lesson);
 assert.deepEqual(plan.scenes.map(x=>x.proposedShot.actorIds),[[],[]]);
 assert.equal(plan.scenes[0].proposedShot.environmentId,"neutral");
 assert.notEqual(plan.scenes[0].proposedShot.shotType,plan.scenes[1].proposedShot.shotType);
});

test("ambiguous repeated spoken words stay review-only; never invent timing",()=>{
 const lesson={id:"test-repeat",scenes:[{id:"one",kind:"example",narration:"Он приходит, ещё приходит.",
 visualBeats:[{hero:"来"}]}]};
 const action=suggestSemanticShots(lesson).scenes[0].actionCandidates;
 assert.equal(action.length,2);
 assert.ok(action.every(a=>a.cueOccurrenceNeedsReview));
 assert.ok(action.every(a=>a.proposedCueText==="приходит"));
 assert.ok(action.every(a=>a.status.includes("unverified")));
});

test("CTA is always excluded from proposals",()=>{
 const episode=pool();episode.scenes.push({id:"cta",kind:"cta",narration:"Скачайте HSK AI.",headline:"HSK",visualBeats:[{hero:"HSK"}]});
 assert.ok(suggestSemanticShots(episode).scenes.every(s=>s.kind!=="cta"));
});

test("published or approved episodes return no proposals, including when otherwise planned",()=>{
 const episode=pool();
 for(const state of ["owner-approved-for-zernio-publishing","zernio-published","rendered-pending-owner-approval"]){
  const plan=suggestSemanticShots(episode,{eligibility:state});
  assert.equal(plan.eligible,false);assert.deepEqual(plan.scenes,[]);
 }
 episode.publishingStatus="published";
 assert.equal(suggestSemanticShots(episode).eligible,false);
});

test("canonical CLI reads planned lesson without mutating sources",()=>{
 const id="hui-vs-neng-pool-20261028";
 const sourcePath=path.join(root,"content/episodes/"+id+".json");
 const before=fs.readFileSync(sourcePath,"utf8");
 const result=JSON.parse(execFileSync(process.execPath,[path.join(root,"scripts/preview-semantic-shots.mjs"),id],
  {cwd:root,encoding:"utf8"}));
 assert.equal(result.episodeId,id);
 const statusFile=path.join(root,'review',id,'status.json');
 const stage=fs.existsSync(statusFile)?JSON.parse(fs.readFileSync(statusFile,'utf8')).stage:'planned';
 assert.equal(result.eligible,['planned','plan-ready'].includes(stage));
 if(result.eligible)assert.equal(result.scenes[0].proposedShot.environmentId,"pool");
 else {assert.deepEqual(result.scenes,[]);assert.match(result.reason,/Protected/);}
 assert.equal(fs.readFileSync(sourcePath,"utf8"),before);
});

test("motion V2 preview frames actual intent, not scene position or identifiers",()=>{
 const action={id:"walk",kind:"example",narration:"На улице человек приходит и уходит.",headline:"来 и 去",visualBeats:[{hero:"来"},{hero:"去"}]};
 const repeated={...action,id:"contrast-unrelated-id"};
 const noSubject={id:"cafe",kind:"context",narration:"В кафе можно учить слова.",visualBeats:[{hero:"茶"}]};
 const contrast={id:"comparison",kind:"example",narration:"Сравните два предложения."};
 const closed={id:"closed",kind:"context",narration:"Бассейн закрыт.",visualBeats:[{hero:"不能"}]};
 const sceneList=[action,noSubject,repeated,contrast,closed];
 const episode={id:"motion-v2",scenes:sceneList};
 const before=JSON.stringify(episode);
 const plan=suggestSemanticShots(episode,{motionVersion:2});
 assert.equal(plan.motionVersion,2);
 assert.equal(plan.autoApplied,false);
 assert.equal(plan.productionEnabled,false);
 assert.deepEqual(plan.scenes.map(x=>x.proposedShot.shotType),["medium","medium","medium","split-contrast","object-focus"]);
 assert.deepEqual(plan.scenes[0].proposedShot,plan.scenes[2].proposedShot);
 assert.deepEqual(plan.scenes[1].proposedShot.objectIds,[]);
 assert.equal(plan.scenes[0].proposedShot.cameraStyle,"follow");
 assert.equal(plan.scenes[4].proposedShot.cameraStyle,"static");
 assert.ok(plan.scenes.flatMap(x=>x.actionCandidates).every(x=>x.status==="proposal-only-unverified-by-transcript"));
 assert.equal(JSON.stringify(episode),before);
});

test("motion V2 fallback is static and existing V1 selection remains the default",()=>{
 const episode={id:"fallback",topic:"Бассейн",scenes:[
 {id:"hook",kind:"hook",narration:"Учите новые слова."},
 {id:"negated",kind:"example",narration:"Он не приходит домой.",visualBeats:[{hero:"来"}]},
 {id:"cta",kind:"cta",narration:"HSK AI"}]};
 assert.deepEqual(suggestSemanticShots(episode),suggestSemanticShots(episode,{motionVersion:1}));
 const v2=suggestSemanticShots(episode,{motionVersion:2});
 assert.equal(v2.scenes.length,2);
 assert.equal(v2.scenes[0].proposedShot.shotType,"closeup");
 assert.ok(v2.scenes.every(x=>x.proposedShot.cameraStyle==="static"));
 assert.ok(v2.scenes.every(x=>x.actionCandidates.length===0));
 const protectedPlan=suggestSemanticShots(episode,{eligibility:"scheduled",motionVersion:2});
 assert.equal(protectedPlan.eligible,false);
 assert.equal(protectedPlan.motionVersion,2);
 assert.deepEqual(protectedPlan.scenes,[]);
 assert.throws(()=>suggestSemanticShots(episode,{motionVersion:3}),/Unsupported/);
});

test("existing CLI supports an explicit read-only V2 review without rewriting source",()=>{
 const id="hui-vs-neng-pool-20261028";
 const sourcePath=path.join(root,"content/episodes/"+id+".json");
 const before=fs.readFileSync(sourcePath,"utf8");
 const result=JSON.parse(execFileSync(process.execPath,[path.join(root,"scripts/preview-semantic-shots.mjs"),id,"--motion-v2"],
  {cwd:root,encoding:"utf8"}));
 assert.equal(result.episodeId,id);
 assert.equal(result.motionVersion,2);
 if(result.eligible)assert.equal(result.autoApplied,false);
 else assert.deepEqual(result.scenes,[]);
 assert.equal(fs.readFileSync(sourcePath,"utf8"),before);
});

test("motion V2 keeps unsupported asset suggestions for review without placing the object",()=>{
 const episode={id:"unsupported-gate",topic:"Бассейн",scenes:[{id:"one",kind:"example",narration:"Сегодня закрыли.",visualBeats:[{hero:"不能"}]}]};
 const v1=suggestSemanticShots(episode).scenes[0];
 const v2=suggestSemanticShots(episode,{motionVersion:2}).scenes[0];
 assert.equal(v2.actionCandidates.length,1);
 assert.equal(v2.actionCandidates[0].assetSupported,false);
 assert.deepEqual(v1.proposedShot.objectIds,["pool-gate"]);
 assert.deepEqual(v2.proposedShot.objectIds,[]);
 assert.equal(v2.proposedShot.cameraStyle,"static");
 assert.equal(v2.proposedShot.shotType,"closeup");
 assert.match(v2.warnings.join(" "),/Unsupported asset excluded/);
});

test("V2 Tajik exact cues, negative forms and repeated or unbound actions remain conservative",()=>{
 const episode={id:"tg-shot-test",languageCode:"tg-TJ",scenes:[
 {id:"movement",kind:"example",narration:"Дар кӯча ӯ меояд ва меравад.",visualBeats:[{hero:"来"},{hero:"去"}]},
 {id:"negative",kind:"example",narration:"Ӯ ба хона намеояд.",visualBeats:[{hero:"来"}]},
 {id:"repeat",kind:"example",narration:"Ӯ меояд, боз меояд.",visualBeats:[{hero:"来"}]},
 {id:"unbound",kind:"example",narration:"Ӯ мебарояд.",visualBeats:[]},
 {id:"blocked",kind:"example",narration:"Ҳавз баста аст.",visualBeats:[{hero:"不能"}]},
 {id:"not-blocked",kind:"example",narration:"Ҳавз баста нест.",visualBeats:[{hero:"不能"}]}
 ]};
 const p=suggestSemanticShots(episode,{motionVersion:2}).scenes;
 assert.deepEqual(p[0].actionCandidates.map(x=>x.proposedCueText),["меояд","меравад"]);
 assert.equal(p[0].proposedShot.cameraStyle,"follow");
 for(const i of [1,2,3,5])assert.equal(p[i].proposedShot.cameraStyle,"static");
 assert.equal(p[4].proposedShot.environmentId,"pool");
 assert.deepEqual(p[4].proposedShot.objectIds,["pool-gate"]);
 assert.deepEqual(p[5].proposedShot.objectIds,[]);
});
test("V2 rejects incidental substrings in context evidence while V1 is unchanged",()=>{
 const episode={id:"ru-substring",languageCode:"ru-RU",scenes:[{id:"scene",kind:"example",narration:"Рассмотрим этот случай."}]};
 assert.equal(suggestSemanticShots(episode).scenes[0].proposedShot.environmentId,"cafe");
 assert.equal(suggestSemanticShots(episode,{motionVersion:2}).scenes[0].proposedShot.environmentId,"neutral");
});
test("explicit CLI Tajik V2 reads the exact localized planned source",()=>{
 const id="hui-vs-neng-pool-20261028";
 const localized=path.join(root,"content/locales/tg/episodes/"+id+".json");
 if(!fs.existsSync(localized))return;
 const before=fs.readFileSync(localized,"utf8");
 const result=JSON.parse(execFileSync(process.execPath,[path.join(root,"scripts/preview-semantic-shots.mjs"),id,"--motion-v2","--language=tg"],{cwd:root,encoding:"utf8"}));
 assert.equal(result.episodeId,id);assert.equal(result.motionVersion,2);
 assert.equal(fs.readFileSync(localized,"utf8"),before);
});
