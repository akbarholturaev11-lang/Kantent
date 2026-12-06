import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderMotionComparisonPair, motionComparisonFormat, promoComparisonAssets, loadComparisonMotionKit, saveMotionComparisonReport, loadRegisteredReviewVoice, parseRenderPeakRss, comparisonDestination, comparisonRenderAssets, comparisonSourceIdentity, requiresReviewedLessonArt } from "./render-platform-videos.mjs";
import { cameraFor } from "./illustrated-layout.mjs";
import { cueTimelineSource } from "./cue-timeline.mjs";
import { resolveMotionBeats } from "./motion-design-plan.mjs";
import {
  PRO_SFX, assertProMotionV2Review, promoMotionWindow, expertZoomTarget, cueTransitionFrames, cameraAt, cardTokens, diffGraphicNodes, distinctCardBeats, formulaChips, lerpGraphicAttrs, lessonFocus,
  planProSfx, planSceneTransitions, planShots, planSlideThemes, planVisualModes, proMotionActive, slideFrameRanges, springProgress,
} from "./pro-motion-plan.mjs";

const visual = JSON.parse(fs.readFileSync(new URL("../content/visual-system.json", import.meta.url)));
const config = visual.proMotion;
const anchors = { a: { x: 0.14, y: 0.29, w: 0.34, h: 0.64 }, b: { x: 0.55, y: 0.19, w: 0.34, h: 0.75 } };
const cast = (mood) => [{ id: "panda", mood, x: 0.78, y: 0.88, h: 0.3 }];
const beat = (id, localFrame, illustration, hanzi = "比", extra = {}) =>
  ({ id, localFrame, visual: { hanzi, pinyin: "bǐ", illustration: { images: ["shop"], anchors, ...illustration } }, ...extra });
const scene = (focus, mood = "talk") => ({ layout: "scene", focus, cast: cast(mood), label: "比" });

test("pro motion starts on its effective date for illustrated explain-actions lessons only", () => {
  const episode = { date: config.effectiveFromDate, motionDesignStyle: "explain-actions-v1",
    scenes: [{ motionBeats: [beat("x", 0, scene("a"))] }] };
  assert.equal(proMotionActive(episode, config), true);
  assert.equal(proMotionActive({ ...episode, date: "2026-11-14" }, config), false, "earlier lessons keep their look");
  assert.equal(proMotionActive({ ...episode, motionDesignStyle: "le-context-v1" }, config), false);
  assert.equal(proMotionActive(episode, { ...config, enabled: false }), false);
});

test("the spring settles on its target with only a small overshoot", () => {
  const values = Array.from({ length: 40 }, (_, frame) => springProgress(frame, 30, config.camera));
  assert.equal(values[0], 0);
  assert.ok(Math.max(...values) < 1.06, "overshoot stays small");
  assert.ok(Math.abs(values.at(-1) - 1) < 0.01, "settled after ~1.3 s");
});

test("shots: subject changes whip, same subject punches, wide-to-close glides, other art cross-zooms", () => {
  const beats = [beat("w", 0, { layout: "scene" }), beat("a", 30, scene("a")), beat("b", 60, scene("b")),
    beat("b2", 90, scene("b")), beat("board", 120, { layout: "board", images: ["board"] })];
  assert.deepEqual(planShots(beats, config).map((shot) => shot.transition), ["enter", "glide", "whip", "punch", "cross-zoom"]);
  const holds = planShots(beats, config).map((shot) => shot.hold);
  for (let i = 1; i < 4; i++) if (beats[i].visual.illustration.focus) assert.notEqual(holds[i], holds[i - 1]);
});

test("the camera is continuous at every cue and settles on the subtitle-safe pose", () => {
  const beats = [beat("a", 0, scene("a")), beat("b", 40, scene("b")), beat("a2", 90, scene("a"))];
  let previous = cameraAt({ beats, frame: 0, config });
  for (let frame = 1; frame < 150; frame++) {
    const now = cameraAt({ beats, frame, config });
    assert.ok(Math.abs(now.cx - previous.cx) < 0.12 && Math.abs(now.scale - previous.scale) < 0.03,
      "no jump at frame " + frame);
    assert.ok(now.blurX <= config.camera.motionBlurMaxPx);
    previous = now;
  }
  const settled = cameraAt({ beats, frame: 89, config }), target = cameraFor(beats[1].visual.illustration);
  assert.ok(Math.abs(settled.cx - target.cx) < 0.002 && Math.abs(settled.cy - target.cy) < 0.002);
  assert.ok(settled.scale >= target.scale && settled.scale <= target.scale * (1 + config.camera.holdMaxPush) + 1e-9);
  assert.ok(Math.abs(settled.tx) <= config.camera.holdDrift * 1080 + 1e-9);
  assert.ok(cameraAt({ beats, frame: 49, config }).blurX > 0, "mid-whip has motion blur");
  assert.equal(cameraAt({ beats, frame: 80, config }).blurX, 0, "a settled shot is sharp");
});

test("scene transitions vary, never repeat back to back, and the CTA always gets the light leak", () => {
  const ill = (layout) => ({ layout, images: [layout] });
  const scenes = [["scene", "scene"], ["scene", "scene"], ["board", "board"], ["pair", "pair"], ["board", "board"], [null, null]]
    .map(([first, last], index) => ({ kind: index === 5 ? "cta" : "example", firstIll: first && ill(first), lastIll: last && ill(last) }));
  const types = planSceneTransitions(scenes, config);
  assert.deepEqual(types, [null, "zoom-through", "wipe", "whip-up", "zoom-through", "light-leak"]);
  for (let i = 2; i < types.length - 1; i++) assert.notEqual(types[i], types[i - 1]);
});

test("the kinetic card marks the lesson focus only inside multi-character forms", () => {
  const beats = [beat("one", 0, scene("a"), "比"), beat("two", 30, scene("b"), "他比我高。")];
  beats[1].visual.pinyin = "Tā bǐ wǒ gāo.";
  const focus = lessonFocus(beats);
  assert.deepEqual(focus, { hanzi: "比", pinyin: "bǐ" });
  assert.deepEqual(cardTokens(beats[0].visual, focus).chars.map((c) => c.focus), [false]);
  const tokens = cardTokens(beats[1].visual, focus);
  assert.deepEqual(tokens.chars.filter((c) => c.focus).map((c) => c.ch), ["比"]);
  assert.deepEqual(tokens.words.filter((w) => w.focus).map((w) => w.word), ["bǐ"]);
  assert.deepEqual(distinctCardBeats([...beats, beat("dup", 60, scene("a"), "他比我高")], 2).map((b) => b.id), ["one", "two"]);
});

test("graphics keep identical nodes, morph moved ones, draw new ones and retire removed ones", () => {
  const previous = { width: 600, height: 400, tracks: [], nodes: [
    { id: "g", type: "g", attrs: {} },
    { id: "head", parentId: "g", type: "circle", attrs: { cx: 100, cy: 100, r: 20, fill: "teal" } },
    { id: "arrow", parentId: "g", type: "path", attrs: { d: "M 0 0 L 10 10", stroke: "gold", strokeWidth: 4 } },
    { id: "old", parentId: "g", type: "rect", attrs: { x: 0, y: 0, width: 5, height: 5, fill: "red" } }] };
  const current = { ...previous, nodes: [previous.nodes[0], previous.nodes[1],
    { ...previous.nodes[2], attrs: { ...previous.nodes[2].attrs, d: "M 0 0 L 30 50" } },
    { id: "new", parentId: "g", type: "line", attrs: { x1: 0, y1: 0, x2: 9, y2: 9, stroke: "red", strokeWidth: 3 } }] };
  const diff = diffGraphicNodes(previous, current);
  assert.deepEqual(Object.fromEntries(diff.status), { g: "same", head: "same", arrow: "morph", new: "enter" });
  assert.deepEqual(diff.exiting, ["old"]);
  assert.equal(lerpGraphicAttrs(previous.nodes[2].attrs, current.nodes[2].attrs, 0.5).d, "M 0 0 L 20 30");
  const reshaped = { ...previous, nodes: [{ ...previous.nodes[2], attrs: { d: "M 0 0 C 1 1 2 2 3 3", stroke: "gold" } }] };
  assert.equal(diffGraphicNodes(previous, reshaped).status.get("arrow"), "enter", "different path structure is redrawn");
});

test("sound design: cue-bound, spaced, no opening cue and every file exists", () => {
  const scenes = [
    { id: "hook", kind: "hook", from: 0, beats: [beat("h1", 0, scene("a")), beat("h2", 60, scene("b", "correct"), "他比我高")] },
    { id: "rule", kind: "context", from: 200, beats: [beat("r1", 0, { layout: "board", images: ["b"], overlay: "compare" }),
      beat("r2", 50, { layout: "board", images: ["b"], overlay: "stamp" }, "很")] },
    { id: "cta", kind: "cta", from: 400, beats: [] },
  ];
  const events = planProSfx({ scenes, config });
  assert.ok(events.every((event) => event.frame > 0), "nothing on the very first beat");
  assert.ok(events.some((event) => event.id === "chime" && event.frame === 60), "positive reaction gets the chime");
  assert.ok(events.some((event) => event.id === "impact" && event.reason === "r2:stamp"));
  assert.ok(events.some((event) => event.id === "shimmer" && event.frame === 400), "CTA light leak");
  for (let i = 1; i < events.length; i++)
    assert.ok(events[i].frame - events[i - 1].frame >= config.sound.minGapFrames, "events keep their gap");
  for (const sound of Object.values(PRO_SFX))
    assert.ok(fs.existsSync(new URL("../public/" + sound.file, import.meta.url)), sound.file);
  assert.deepEqual(planProSfx({ scenes, config: { ...config, sound: { ...config.sound, enabled: false } } }), []);
});

test("formula chips pair each pinyin word with its characters, or fall back to single characters", () => {
  assert.deepEqual(formulaChips({ hanzi: "今天比昨天冷。", pinyin: "Jīntiān bǐ zuótiān lěng." }),
    [{ hanzi: "今天", pinyin: "Jīntiān" }, { hanzi: "比", pinyin: "bǐ" }, { hanzi: "昨天", pinyin: "zuótiān" }, { hanzi: "冷", pinyin: "lěng" }]);
  assert.deepEqual(formulaChips({ hanzi: "他比我高", pinyin: "tā bǐ" }).map((chip) => chip.pinyin), [null, null, null, null],
    "a pinyin line that does not cover every character is not guessed");
});

test("visual modes: art establishes, a sentence becomes a formula that lights its spoken words, contrast and wrong forms get slides", () => {
  const plain = (id, at, hanzi, pinyin, overlay) => {
    const b = beat(id, at, scene("a"), hanzi);
    b.visual.pinyin = pinyin;
    if (overlay) b.visual.illustration.overlay = overlay;
    return b;
  };
  const beats = [plain("open", 0, "高", "gāo"), plain("rule", 30, "他比我高。", "Tā bǐ wǒ gāo."),
    plain("him", 60, "他", "tā"), plain("bi", 90, "比", "bǐ"), plain("bad", 120, "他比我很高", "tā bǐ wǒ hěn gāo", "stamp"),
    plain("pair", 150, "今天 · 昨天", "jīntiān · zuótiān")];
  const focus = lessonFocus(beats);
  const modes = planVisualModes(beats, focus);
  assert.equal(modes[0].mode, "art", "the first beat establishes the art");
  assert.deepEqual([modes[1].template, modes[1].highlight], ["formula", null]);
  assert.deepEqual(modes.slice(2, 4).map((mode) => [mode.mode, mode.template, mode.formulaBeat, mode.highlight]),
    [["slide", "formula", 1, "他"], ["slide", "formula", 1, "比"]], "named words light up on the same formula");
  assert.equal(modes[2].content, modes[1].content, "the same formula slide stays on screen");
  assert.equal(modes[4].wrong, true);
  assert.equal(modes[4].mode, "slide");
  assert.deepEqual([modes[5].mode, modes[5].template], ["slide", "contrast"]);
  const board = planVisualModes([beat("b", 0, { layout: "board", images: ["board"] }, "比")], focus);
  assert.equal(board[0].mode, "slide", "a board scene is told in slides from its first beat");
});

test("slide themes vary by scene, a wrong-form scene turns ember, and slide frames are reported for the subtitle", () => {
  const wrongBeat = beat("w", 0, { ...scene("a"), overlay: "stamp" });
  const scenes = [{ beats: [beat("a", 0, scene("a"))] }, { beats: [beat("b", 0, scene("a"))] }, { beats: [wrongBeat] },
    { beats: [beat("c", 0, scene("a"))] }, { beats: [beat("d", 0, scene("a"))] }];
  const themes = planSlideThemes(scenes, config);
  assert.equal(themes[2], config.slide.wrongTheme);
  for (let i = 1; i < themes.length; i++) assert.notEqual(themes[i], themes[i - 1]);
  const lesson = [beat("h1", 0, scene("a"), "高"), beat("h2", 40, scene("b"), "比"), beat("h3", 80, scene("b"), "比较")];
  const ranges = slideFrameRanges([{ kind: "hook", from: 100, durationFrames: 120, beats: lesson },
    { kind: "cta", from: 220, durationFrames: 60, beats: lesson }], lessonFocus(lesson));
  assert.deepEqual(ranges, [{ from: 140, to: 220 }], "back-to-back slides merge up to the scene end; the CTA never has slides");
});


test("V2 camera follows authored focus, removes arbitrary holds and preserves V1 default", () => {
  const beats = [beat("wide", 0, {layout:"scene"}), beat("focus", 60, scene("a")),
    beat("repeat", 120, scene("a")), beat("other", 180, scene("b")),
    beat("short", 184, scene("a")), beat("accent", 250, {...scene("a"),overlay:"stamp"})];
  const before = JSON.stringify(beats);
  const v2 = planShots(beats, config, 2);
  assert.deepEqual(planShots(beats, config), planShots(beats, config, 1));
  assert.deepEqual(v2.map(s=>s.transition), ["enter","glide","glide","glide","glide","punch"]);
  assert.deepEqual(v2.map(s=>s.hold), ["none","push-in","none","none","none","none"]);
  const renamed = beats.map((b,i)=>({...b,id:"renamed-"+i}));
  assert.deepEqual(planShots(renamed,config,2).map(({transition,hold})=>({transition,hold})),
    v2.map(({transition,hold})=>({transition,hold})));
  assert.equal(JSON.stringify(beats), before);
  const at = cameraAt({beats, shots:v2, frame:0, config});
  assert.equal(at.scale, cameraFor(beats[0].visual.illustration).scale);
  assert.equal(cameraAt({beats, shots:v2, frame:40, config}).scale, at.scale);
  for(let f=1;f<300;f++){
    const pose=cameraAt({beats,shots:v2,frame:f,config});
    assert.ok([pose.scale,pose.cx,pose.cy,pose.tx,pose.ty,pose.blurX,pose.blurY].every(Number.isFinite));
    assert.ok(pose.blurX<=config.camera.motionBlurMaxPx && pose.blurY<=config.camera.motionBlurMaxPx);
  }
  assert.throws(()=>planShots(beats,config,3),/Unsupported/);
});

test("V2 SFX shares the camera's short-cue decision and V1 is unchanged",()=>{
  // Non-focus card stays in artwork mode; a focus card would intentionally become a slide.
  const beats=[beat("one",0,scene("a"),"高"),beat("other",80,scene("b"),"高"),beat("return",84,scene("a"),"高")];
  const scenes=[{id:"hook",kind:"hook",from:0,durationFrames:150,beats}];
  assert.equal(planShots(beats,config)[1].transition,"whip");
  assert.equal(planShots(beats,config,2)[1].transition,"glide");
  const legacy=planProSfx({scenes,config});
  assert.deepEqual(legacy,planProSfx({scenes,config,motionVersion:1}));
  assert.ok(legacy.some(effect=>effect.reason==="other:whip"));
  assert.ok(!planProSfx({scenes,config,motionVersion:2}).some(effect=>effect.reason.endsWith(":whip")));
});

function comparisonFixture(){
  const authored={...beat("one",0,scene("a")),kind:"phrase",cueText:"слово"};
  delete authored.localFrame;
  const episode={id:"review",date:config.effectiveFromDate,languageCode:"ru-RU",
    publishingStatus:"pending-owner-review",motionDesign:true,motionDesignStyle:"explain-actions-v1",
    captionSource:"gemini-word-timestamps",audioSha256:"a".repeat(64),audioSrc:"generated/review/voice.mp3",
    voiceTextHash:"b".repeat(64),captions:[{text:"слово",startMs:100,endMs:400}],
    scenes:[{id:"hook",kind:"hook",narration:"слово",startMs:0,endMs:1000,durationFrames:30,motionBeats:[authored]}]};
  const timeline={schemaVersion:1,episodeId:episode.id,languageCode:episode.languageCode,fps:30,
    voiceTextHash:episode.voiceTextHash,audioSha256:episode.audioSha256,wordCues:episode.captions,
    cueSource:cueTimelineSource(episode),scenes:[{sceneId:"hook",startMs:0,endMs:1000,
      motionBeats:resolveMotionBeats(episode.scenes[0],episode.captions,30,episode.languageCode)}]};
  return {episode,timeline};
}

test("V2 composition guard requires current imported cues and unapproved source",()=>{
  const {episode,timeline}=comparisonFixture();
  assert.equal(assertProMotionV2Review(episode,timeline,config),true);
  assert.throws(()=>assertProMotionV2Review({...episode,publishingStatus:"approved"},timeline,config),/unapproved/);
  assert.throws(()=>assertProMotionV2Review(episode,undefined,config),/imported voice/);
  const changed=structuredClone(timeline);changed.scenes[0].motionBeats[0].localFrame+=1;
  assert.throws(()=>assertProMotionV2Review(episode,changed,config),/exact authored/);
  assert.throws(()=>assertProMotionV2Review({...episode,audioSha256:"c".repeat(64)},timeline,config),/does not match/);
});


test("V2 scene transitions preserve same-art continuity and share quiet dissolve with SFX",()=>{
  const make=(layout,images)=>({layout,images});
  const art=make("scene",["shop"]), other=make("scene",["street"]), board=make("board",["board"]);
  const scenes=[art,art,art,other,board,null].map((ill,index)=>({
    kind:index===5?"cta":"example",firstIll:ill,lastIll:ill,
    id:"s"+index,from:index*150,durationFrames:150,
    beats:ill?[beat("b"+index,0,ill,"高")]:[]
  }));
  assert.deepEqual(planSceneTransitions(scenes,config),planSceneTransitions(scenes,config,1));
  assert.deepEqual(planSceneTransitions(scenes,config,2),[null,"dissolve","dissolve","zoom-through","wipe","light-leak"]);
  const v2=planProSfx({scenes,config,motionVersion:2});
  const sceneSfx=v2.filter(e=>e.group==="scene");
  assert.deepEqual(sceneSfx.map(e=>e.reason),["scene:zoom-through","scene:wipe","scene:light-leak"]);
  assert.deepEqual(planProSfx({scenes,config}),planProSfx({scenes,config,motionVersion:1}));
  assert.throws(()=>planSceneTransitions(scenes,config,3),/Unsupported/);
});


test("isolated comparison uses identical source and encoding for V1/V2",async()=>{
  const {episode,timeline}=comparisonFixture();
  const workDir=fs.mkdtempSync(path.join(os.tmpdir(),"hsk-motion-pair-"));
  const calls=[];
  const measured=[];
  const measureMix=(file,ceiling)=>{measured.push({file,ceiling});return {file,maxTruePeakDbtp:ceiling,integratedLufs:-17,loudnessRangeLu:3,truePeakDbtp:file.endsWith("v2.mp4")?-0.5:-2,ok:!file.endsWith("v2.mp4")};};
  const decoded=[];
  const execute=async(args,options)=>{
    if(args[0]==="ffmpeg"){decoded.push(args);return "";}
    if(args[0]==="ffprobe")return JSON.stringify({streams:[
      {codec_type:"video",codec_name:"h264",width:1080,height:1920,pix_fmt:"yuv420p",color_space:"bt709",r_frame_rate:"30/1",nb_frames:"30",duration:"1"},
      {codec_type:"audio",codec_name:"aac",duration:"1"}]});
    calls.push({options:args.slice(6),props:JSON.parse(fs.readFileSync(args[5],"utf8"))});
    fs.writeFileSync(args[3],"fixture-not-a-real-video");
    assert.equal(options?.measurePeakRss,true);
    return {peakRssBytes:calls.length*1024,peakRssMethod:"synthetic fixture only"};
  };
  try{
    const result=await renderMotionComparisonPair({episode,cueTimeline:timeline,workDir,execute,measureMix});
    assert.deepEqual(result.map(r=>r.audioMix.ok),[true,false]);
    assert.deepEqual(result.map(r=>r.peakRssBytes),[1024,2048]);
    assert.equal(decoded.length,2);
    assert.ok(decoded.every(args=>args.includes("-xerror")));
    assert.deepEqual(measured.map(m=>m.ceiling),[config.sound.maxTruePeakDbtp,config.sound.maxTruePeakDbtp]);
    assert.deepEqual(result.map(r=>r.motionVersion),[1,2]);
    assert.deepEqual(calls.map(c=>c.props.motionVersion),[1,2]);
    assert.deepEqual(calls[0].options,calls[1].options);
    const strip=({motionVersion,...rest})=>rest;
    assert.deepEqual(strip(calls[0].props),strip(calls[1].props));
    await assert.rejects(renderMotionComparisonPair({episode,cueTimeline:timeline,workDir,execute}),/EEXIST/);
    await assert.rejects(renderMotionComparisonPair({episode:{...episode,publishingStatus:"approved"},cueTimeline:timeline,workDir,execute}),/unapproved/);
    assert.equal(calls.length,2);
  }finally{fs.rmSync(workDir,{recursive:true,force:true});}
});


test("V2 promo movement starts on the cue and reserves a readable hold",()=>{
 assert.deepEqual(promoMotionWindow("swipe-focus",20,90,20),{start:20,enterEnd:40,focusEnd:60});
 assert.deepEqual(promoMotionWindow("entry",28,30,20),{start:28,enterEnd:28,focusEnd:28});
 assert.throws(()=>promoMotionWindow("entry",30,30,20),/Invalid/);
 const p=visual.expertPresentation;
 assert.equal(expertZoomTarget(p.shotTargetSec[0]*30-1,false,p),1);
 assert.equal(expertZoomTarget(150,true,p),1);
 assert.equal(expertZoomTarget(150,false,p),p.zoomEnd);
});

test("V2 review validates actual promo and expert cues without changing their format",()=>{
 const base=comparisonFixture().episode;
 const promo={...base,kind:"advertisement",motionDesignStyle:"minimalist-promo-v1",
   scenes:[{id:"hook",kind:"hook",narration:"слово",startMs:0,endMs:1000,durationFrames:30,
     promoVisual:{type:"illustration",cueText:"слово",assetPath:"public/promo-art/example.jpg"}}]};
 const makeTimeline=e=>({...comparisonFixture().timeline,episodeId:e.id,languageCode:e.languageCode,
   cueSource:cueTimelineSource(e),scenes:[{sceneId:"hook",startMs:0,endMs:1000,motionBeats:[]}]});
 const pt=makeTimeline(promo);
 pt.scenes[0].promoCue=resolveMotionBeats({...promo.scenes[0],motionBeats:[{id:"promo-action",kind:"question",cueText:"слово"}]},promo.captions,30,promo.languageCode)[0];
 assert.equal(assertProMotionV2Review(promo,pt,config,visual.expertPresentation),true);
 const wrong=structuredClone(pt);wrong.scenes[0].promoCue.localFrame+=1;
 assert.throws(()=>assertProMotionV2Review(promo,wrong,config,visual.expertPresentation),/promo cue/);
 const expert={...base,id:"expert-fixture",kind:"expert",motionDesign:false,motionDesignStyle:"expert-editorial-v1",
   scenes:[{id:"hook",kind:"hook",narration:"слово",startMs:0,endMs:1000,durationFrames:30,
     expertShots:[{id:"one",cueText:"слово",assetPath:"lesson-art/expert-fixture/a.jpg",focalSubject:"student",action:"reading"}]}]};
 const et=makeTimeline(expert);
 et.scenes[0].expertShots=[{id:"one",assetPath:"lesson-art/expert-fixture/a.jpg",headline:undefined,startFrame:0}];
 assert.equal(assertProMotionV2Review(expert,et,config,visual.expertPresentation),true);
 const bad=structuredClone(et);bad.scenes[0].expertShots[0].startFrame=1;
 assert.throws(()=>assertProMotionV2Review(expert,bad,config,visual.expertPresentation),/expert shot binding/);
 assert.throws(()=>assertProMotionV2Review({...expert,cta:"HSK"},et,config,visual.expertPresentation),/CTA-free/);
});


test("comparison routes use existing four-format identity and series reuses illustrated motion",()=>{
 const {episode,timeline}=comparisonFixture();
 const identity=(type,id=episode.id,language="ru")=>({id,type,language,sourceHash:"a".repeat(64),
   ...(type==="series-part"?{series:{id:"story",part:1,totalParts:2}}:{})});
 const lesson={...episode,contentIdentity:identity("lesson")};
 const series={...episode,contentIdentity:identity("series-part")};
 assert.equal(motionComparisonFormat(lesson),"lesson");
 assert.equal(motionComparisonFormat(series),"series-part");
 assert.equal(assertProMotionV2Review(series,timeline,config),true);
 assert.equal(motionComparisonFormat({...episode,kind:"advertisement",motionDesignStyle:"minimalist-promo-v1",
   contentIdentity:identity("advertisement")}),"advertisement");
 assert.equal(motionComparisonFormat({...episode,id:"expert-fixture",kind:"expert",motionDesignStyle:"expert-editorial-v1",
   contentIdentity:identity("expert","expert-fixture")}),"expert");
 assert.throws(()=>motionComparisonFormat({...series,contentIdentity:identity("series-part",episode.id,"tg")}),/identity/);
 assert.throws(()=>motionComparisonFormat({...series,motionDesignStyle:"unsupported"}),/route/);
 assert.throws(()=>motionComparisonFormat({...series,contentIdentity:{...series.contentIdentity,series:null}}),/identity/);
 assert.deepEqual(promoComparisonAssets({scenes:[{promoVisual:{assetPath:"public/lesson-art/ad/a.jpg",
   backdropPath:"public/lesson-art/ad/a.jpg",screenImage:"captures/current.png",
   screenMotion:{leadInPath:"public/lesson-art/ad/b.jpg",previous:{screenImage:"captures/previous.png"}}}},{kind:"cta"}]}),
   ["lesson-art/ad/a.jpg","lesson-art/ad/b.jpg","captures/current.png","captures/previous.png"]);
});


test("comparison refuses ambiguous or missing saved MotionKit identity",async()=>{
 const {episode,timeline:cueTimeline}=comparisonFixture();
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"hsk-motion-kit-identity-"));
 try{
   assert.equal(await loadComparisonMotionKit({root,status:{},episode,cueTimeline}),null);
   assert.equal(await loadComparisonMotionKit({root,status:{motionKitPlanSha256:null},episode,cueTimeline}),null);
   await assert.rejects(loadComparisonMotionKit({root,status:{motionKitPlanSha256:"a".repeat(64)},episode,cueTimeline}),/missing recorded/);
   fs.writeFileSync(path.join(root,"motion-kit-cue-plan.json"),"{}");
   await assert.rejects(loadComparisonMotionKit({root,status:{},episode,cueTimeline}),/cannot establish/);
   await assert.rejects(loadComparisonMotionKit({root,status:{motionKitPlanSha256:null},episode,cueTimeline}),/cannot establish/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});


test("comparison parses OS RSS units without inventing missing measurements",()=>{
 assert.equal(parseRenderPeakRss("HSK_RENDER_MAX_RSS_KIB=123456\n","linux"),123456*1024);
 assert.equal(parseRenderPeakRss("  123456789  maximum resident set size\n","darwin"),123456789);
 assert.equal(parseRenderPeakRss("HSK_RENDER_MAX_RSS_KIB=0","linux"),null);
 assert.equal(parseRenderPeakRss("missing output","darwin"),null);
 assert.equal(parseRenderPeakRss("HSK_RENDER_MAX_RSS_KIB=123","win32"),null);
 assert.equal(parseRenderPeakRss("HSK_RENDER_MAX_RSS_KIB=999999999999999999999999","linux"),null);
});


test("comparison uses the existing separate TikTok voice only for non-Expert formats",()=>{
 for(const kind of ["lesson","advertisement","series-part","expert"]){
   for(const languageCode of ["ru-RU","tg-TJ"]){
     const episode={kind,languageCode};
     for(const platform of ["instagram","youtube","facebook","tiktok"])
       assert.deepEqual(comparisonDestination(episode,platform),{
         separateVoice:platform==="tiktok"&&kind!=="expert",variant:platform!=="instagram"
       });
   }
 }
 assert.throws(()=>comparisonDestination({kind:"lesson"},"unknown"),/Unsupported/);
});

test("comparison fingerprints CTA assets and the existing motion sound inventory",()=>{
 const episode={scenes:[{visualBeats:[{screenImage:"cta/profile.png",aiAssistantLogos:true},
   {screenImage:"cta/profile.png"}]}]};
 const lesson=comparisonRenderAssets(episode,"lesson");
 assert.ok(lesson.includes("branding/hsk-ai-logo-1024.png"));
 assert.equal(lesson.filter(file=>file==="cta/profile.png").length,1);
 assert.ok(lesson.includes("branding/ai-assistants/chatgpt.svg"));
 assert.ok(Object.values(PRO_SFX).every(effect=>lesson.includes(effect.file)));
 const ad=comparisonRenderAssets({scenes:[{promoVisual:{screenImage:"captures/current.png",
   screenMotion:{previous:{screenImage:"captures/previous.png"}}}}]},"advertisement");
 assert.ok(ad.includes("captures/current.png"));
 assert.ok(ad.includes("captures/previous.png"));
 assert.ok(ad.includes("sfx/soft-cut.wav"));
 assert.ok(!ad.some(file=>file.startsWith("sfx/pro/")));
});
test("comparison identifies actual checkout without fetching or mutating it",()=>{
 const calls=[];
 const runGit=(command,args)=>{
   calls.push([command,args]);
   if(args[0]==="rev-parse")return {status:0,stdout:"a".repeat(40)+"\n"};
   if(args[0]==="status")return {status:0,stdout:""};
   throw Error("Unexpected git call");
 };
 // A newline is intentionally supplied by git, not part of the commit.
 assert.deepEqual(comparisonSourceIdentity({runGit}),{commit:"a".repeat(40),sourceTreeClean:true});
 assert.deepEqual(calls.map(([,args])=>args[0]),["rev-parse","status"]);
 assert.throws(()=>comparisonSourceIdentity({runGit:()=>({status:1,stdout:""})}),/verifiable local Git commit/);
});

test("V2 transition windows finish before the next cue or scene end",()=>{
 const beats=[{localFrame:5},{localFrame:30},{localFrame:31},{localFrame:34}];
 assert.deepEqual(beats.map((_,i)=>cueTransitionFrames(beats,i,12,39)),[12,0,2,4]);
 assert.equal(cueTransitionFrames(beats,3,12,35),0);
 assert.equal(cueTransitionFrames(beats,3,12,34),0);
 assert.equal(cueTransitionFrames(beats,0,12,20),12);
 assert.equal(cueTransitionFrames(beats,0,12,8),2);
 assert.equal(cueTransitionFrames(beats,9,12,39),0);
});

test("active common private-message QA resolves one exact voice owner for both platforms",()=>{
 const base={languageCode:"ru-RU",contentIdentity:{type:"lesson"}};
 const shared={sharedMediaOwner:"instagram"};
 const route={separateVoice:true,variant:true,mediaOwner:"instagram",sharedPrivateMessage:true};
 assert.deepEqual(comparisonDestination(base,"instagram",shared),route);
 assert.deepEqual(comparisonDestination(base,"facebook",shared),route);
 assert.throws(()=>comparisonDestination(base,"youtube",shared),/Invalid common/);
 assert.equal(comparisonDestination(base,"threads").separateVoice,true);
 assert.throws(()=>comparisonDestination({...base,languageCode:"tg-TJ"},"threads"),/Unsupported/);
});


test("motion comparison preserves failed peak diagnostics and rejects stale root review",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"hsk-motion-peak-"));
 try{
   const failed={objectiveAudioPeakPassed:false,ownerApproved:false};
   await assert.rejects(saveMotionComparisonReport(dir,failed),/objective true-peak check failed/);
   assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,"comparison-report.json"),"utf8")),failed);
   await assert.rejects(saveMotionComparisonReport(dir,{objectiveAudioPeakPassed:true}),{code:"EEXIST"});
   const next=fs.mkdtempSync(path.join(dir,"attempt-"));
   const passed={objectiveAudioPeakPassed:true,ownerApproved:false};
   assert.deepEqual(await saveMotionComparisonReport(next,passed),passed);
   await assert.rejects(loadRegisteredReviewVoice({id:"test"},{stage:"approved"},"instagram"),/pending root review identity/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test("motion comparison requires lesson-art only for lesson and series-part formats",()=>{
 assert.equal(requiresReviewedLessonArt("lesson"),true);
 assert.equal(requiresReviewedLessonArt("series-part"),true);
 assert.equal(requiresReviewedLessonArt("advertisement"),false);
 assert.equal(requiresReviewedLessonArt("expert"),false);
});
