import {test} from "node:test";
import assert from "node:assert/strict";
import {drift,inspectPackage} from "./ai-media-audit.mjs";
import {cueTimelineSource} from "./cue-timeline.mjs";
test("archived cast drift stays stale and never hides other timing or audio changes",()=>{
 const episode={id:"demo",languageCode:"uz",scenes:[],storytelling:{cast:["a"]},voiceTextHash:"t",audioSha256:"v"};
 const actual={schemaVersion:1,episodeId:"demo",languageCode:"uz",fps:30,wordCues:[],voiceTextHash:"t",audioSha256:"v",scenes:[],cueSource:cueTimelineSource(episode)};
 const saved=structuredClone(actual);
 assert.deepEqual(drift(episode,saved,actual),[]);
 delete saved.cueSource.storytelling.cast;
 assert.deepEqual(drift(episode,saved,actual),["cast"]);
 saved.wordCues.push({text:"new"});saved.voiceTextHash="other";saved.audioSha256="bad";
 assert.deepEqual(drift(episode,saved,actual),["cast","audio","text","timing"]);
 assert.deepEqual(actual.cueSource.storytelling.cast,["a"]);
 assert.deepEqual(saved.cueSource.storytelling,{});
});
test("MCP and CLI never route outside an allowed media package",async()=>{
 for(const args of [["../outside","uz"],["x","tg","../"],["x","any"]])
  await assert.rejects(inspectPackage(".",...args),/Invalid/);
});
