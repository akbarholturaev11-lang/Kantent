// Exercise the genuine, fixed MCP entry point without executing any mutating tool.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {spawn} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";
import readline from "node:readline";
import os from "node:os";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EXPECTED=[
"inspect_spoken_scene","inspect_export","check_voice_environment","ai_control",
"recommend_skills","get_weekly_content_plan","get_content_experiments","get_promo_plan",
"preview_semantic_shots","list_planned_dates","get_voice_profile","approve_voice_profile",
"approve_voice_model_for_sample","record_expert_voice_choice","authorize_expert_voice_sample",
"get_expert_voice_sample","approve_expert_voice_sample","get_production_plan","update_production_plan",
"generate_voice","import_voice_artifacts","render_video_package","prepare_expert_video",
"prepare_video_for_date","prepare_today_video","get_video_status","get_platform_cta_status",
"get_cta_learning_status","record_cta_correction","register_cta_experiment","record_cta_analytics",
"promote_cta_pattern","get_hook_learning_status","record_hook_correction","record_hook_analytics",
"approve_expert_video_package","approve_video_package","record_zernio_publication",
].sort();
const home=await fs.mkdtemp(path.join(os.tmpdir(),"kantent-canonical-smoke-"));
const env={
 PATH:process.env.PATH??"/usr/local/bin:/usr/bin:/bin",HOME:home,TMPDIR:home,
 HSK_AI_WHISPER_BIN:process.env.HSK_AI_WHISPER_BIN??"",
 HSK_AI_WHISPER_MODEL:process.env.HSK_AI_WHISPER_MODEL??"",
 HYPERFRAMES_NO_TELEMETRY:"1",HYPERFRAMES_NO_UPDATE_CHECK:"1",
};
const child=spawn(process.execPath,["scripts/mcp-server.mjs"],{cwd:ROOT,env,stdio:["pipe","pipe","pipe"]});
const lines=readline.createInterface({input:child.stdout,crlfDelay:Infinity});
const pending=new Map();
let id=0, fatal;
function rejectPending(error){fatal=error;for(const [,w] of pending){clearTimeout(w.timer);w.reject(error)}pending.clear();}
lines.on("line",(line)=>{
 try {
   const response=JSON.parse(line);
   if(response.id===undefined)return;
   const waiter=pending.get(response.id);
   if(!waiter)throw Error("unexpected response ID");
   clearTimeout(waiter.timer);pending.delete(response.id);
   if(response.error)waiter.reject(Error("canonical MCP error "+response.error.code));else waiter.resolve(response.result);
 } catch(error){rejectPending(error)}
});
child.on("error",rejectPending);
child.on("exit",(code)=>rejectPending(Error("canonical MCP exited "+code)));
let stderr="";
child.stderr.on("data",b=>{if(stderr.length<1600) stderr+=(String(b).slice(0,1600-stderr.length));});
function notify(method,params){child.stdin.write(JSON.stringify({jsonrpc:"2.0",method,params})+"\n");}
function call(method,params){
 if(fatal)return Promise.reject(fatal);
 const requestId=++id;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{pending.delete(requestId);reject(Error("MCP deadline: "+method))},20000);
  pending.set(requestId,{resolve,reject,timer});
  child.stdin.write(JSON.stringify({jsonrpc:"2.0",id:requestId,method,params})+"\n",(error)=>{if(error)rejectPending(error)});
 });
}
function value(result){
 assert.notEqual(result?.isError,true, "canonical read returned an error");
 return result?.structuredContent??JSON.parse(result.content.find(x=>x.type==="text").text);
}
try{
 const init=await call("initialize",{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"kantent-private-image-smoke",version:"1.0.0"}});
 assert.equal(init.serverInfo.name,"hsk-ai-content");
 notify("notifications/initialized");
 let cursor;let tools=[];
 for(let page=0;page<10;page++){
  const list=await call("tools/list",cursor?{cursor}:{});
  tools.push(...list.tools);cursor=list.nextCursor;if(!cursor)break;
 }
 assert.equal(cursor,undefined);
 assert.deepEqual(tools.map(t=>t.name).sort(),EXPECTED);
 for(const tool of tools) assert.equal(tool.inputSchema.type,"object");
 const advisory=value(await call("tools/call",{name:"recommend_skills",arguments:{task:"Create an HSK lesson video with captions",existingEngine:"remotion"}}));
 assert.equal(advisory.engine,"remotion");assert.ok(advisory.skills.some(s=>s.name==="remotion-best-practices"));
 const voice=value(await call("tools/call",{name:"check_voice_environment",arguments:{}}));
 assert.equal(voice.apiCalls,0);
 if(process.argv.includes("--require-runtime")){
  assert.equal(process.version,"v22.24.0");assert.equal(voice.available,true);assert.equal(voice.executable,true);assert.equal(voice.modelBytes,574041195);
 }
 console.log(JSON.stringify({ok:true,toolCount:tools.length,advisory:advisory.engine,voiceRuntime:{available:voice.available,executable:voice.executable,modelBytes:voice.modelBytes},apiCalls:0,mutations:0}));
}catch(error){
 console.error(error.message);
 // Source-only smoke errors may include local import failures; never dump an MCP response or private environment.
 if(stderr)console.error(stderr.slice(0,1200));
 process.exitCode=1;
}finally{
 lines.close();child.stdin.end();child.kill("SIGTERM");
 await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)resolve();else{const timer=setTimeout(()=>{child.kill("SIGKILL");resolve()},2000);child.once("exit",()=>{clearTimeout(timer);resolve()})}});
 await fs.rm(home,{recursive:true,force:true});
}

