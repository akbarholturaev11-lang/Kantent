import test from "node:test";import assert from "node:assert/strict";
import fs from "node:fs";import path from "node:path";import os from "node:os";
import {providerUsage,recordProviderUsage,usage} from "./ai-usage.mjs";
import {boundedRepair,voiceRepairRecipe} from "./ai-repair-budget.mjs";
import {digest} from "./ai-operations.mjs";
test("provider tokens keep known zeros, missing costs and locale boundaries without storing prompts",t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"meter-proof-"));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 assert.deepEqual(providerUsage({prompt_tokens:12,completion_tokens:0,prompt_tokens_details:{cached_tokens:4},cost:0}),{inputTokens:12,outputTokens:0,cachedTokens:4,costCredits:0});
 const context={id:"private",language:"tg",stage:"stt",provider:"openrouter",status:200,durationMs:5};
 recordProviderUsage(root,{...context,usage:{prompt_tokens:12,completion_tokens:0,prompt_tokens_details:{cached_tokens:4},cost:0,text:"secret"}});
 assert.equal(usage(root).inputTokens,12);assert.equal(usage(root).costCredits,0);
 recordProviderUsage(root,{...context,usage:null,status:429});
 assert.equal(usage(root).inputTokens,null);assert.equal(usage(root).providerCalls,2);assert.equal(usage(root,"uz"),null);
 assert.doesNotMatch(fs.readFileSync(path.join(root,"review/.ai-control/provider-usage.jsonl"),"utf8"),/secret|private/);
});
test("identical failed paid stages stop across resumes and changed source permits repair",async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"repair-proof-"));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 let calls=0;const work=()=>{calls++;throw Error("unmatched spoken word");};
 const recipe=digest("first");
 await assert.rejects(boundedRepair(root,{recipe},work));
 await assert.rejects(boundedRepair(root,{recipe},work));
 await assert.rejects(boundedRepair(root,{recipe},work),/Repeated paid-stage/);assert.equal(calls,2);
 await boundedRepair(root,{recipe:digest("fixed source")},async()=>42);
 const name=path.join(root,"review/.ai-control/repairs",recipe,"state.json");
 assert.doesNotMatch(fs.readFileSync(name,"utf8"),/unmatched|spoken/);
});
