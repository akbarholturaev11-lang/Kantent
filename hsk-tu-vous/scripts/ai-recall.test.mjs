import {test} from "node:test";
import assert from "node:assert/strict";
import {recallPlan} from "./ai-recall.mjs";
const fixture=()=>({
  summary:{id:"expert-spaced-review",language:"uz",stale:[]},
  saved:{fps:30,wordCues:["Boshqa","bugun,","ertaga","uch","yetti","tarjimaga","o‘zing"].map((text,i)=>({
    text,startMs:(i+1)*1000,endMs:(i+1)*1000+300,
  }))},events:[{id:"first",sceneId:"takeaway",from:28,to:178,cueFrame:30,stage:{type:"icons"}},
    {id:"second",sceneId:"takeaway",from:178,to:270,cueFrame:180,stage:{type:"book"}},
    {id:"last",sceneId:"takeaway",from:270,to:301,cueFrame:272,stage:{type:"chat"}}]
});
test("two review events use the UZ voice and include their neighbors exactly once",()=>{
 const p=recallPlan(fixture());
 assert.deepEqual(p.input.cues,[30,60,90,120,150,180,210]);
 assert.ok(p.from<30&&p.to>270&&p.to<p.input.total);
 for(const f of p.input.cues)for(const d of [-1,0,1])assert.ok(p.frames.includes(f+d));
 assert.equal(new Set(p.frames).size,p.frames.length);
});
test("block missing, repeated, stale or foreign cues before rendering",()=>{
 for(const edit of [m=>m.saved.wordCues.pop(),m=>m.saved.wordCues.push(m.saved.wordCues[3]),
  m=>m.summary.language="ru",m=>m.summary.stale.push("cast"),m=>m.events[1].from++,
  m=>m.saved.wordCues[2].startMs=3850]){
    const m=fixture();edit(m);assert.throws(()=>recallPlan(m));
 }
});
