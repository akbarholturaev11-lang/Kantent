import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";import os from "node:os";import path from "node:path";
import {voiceRuntime} from "./voice-runtime.mjs";
test("producer runtime refuses missing, empty, unreadable or unhealthy local STT before generation",t=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),"runtime-proof-"));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 const bin=path.join(d,"cli"),model=path.join(d,"model");
 fs.writeFileSync(bin,"fixture",{mode:0o700});fs.writeFileSync(model,"model");
 const env={HSK_AI_WHISPER_BIN:bin,HSK_AI_WHISPER_MODEL:model};
 assert.equal(voiceRuntime(env,()=>({status:0})).locales["uz-UZ"],"whisper");
 assert.equal(voiceRuntime(env,()=>({status:1})).locales["uz-UZ"],"blocked-before-tts");
 fs.writeFileSync(model,"");
 const missing=voiceRuntime(env,()=>{throw Error("must not launch");});
 assert.equal(missing.apiCalls,0);assert.equal(missing.locales["uz-UZ"],"blocked-before-tts");
 assert.equal(missing.locales["tg-TJ"],"openrouter");
});
