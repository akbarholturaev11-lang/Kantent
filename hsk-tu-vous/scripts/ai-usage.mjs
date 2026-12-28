import fs from "node:fs";
import path from "node:path";
import {digest} from "./ai-operations.mjs";

const file=root=>path.join(root,"review",".ai-control","usage.jsonl");
const count=n=>Number.isFinite(n)&&n>=0?n:null;
const providerFile=root=>path.join(root,"review/.ai-control/provider-usage.jsonl");
const token=(...values)=>values.find(v=>Number.isSafeInteger(v)&&v>=0)??null;

export function providerUsage(value){
  return {inputTokens:token(value?.input_tokens,value?.prompt_tokens,value?.promptTokenCount),
    outputTokens:token(value?.output_tokens,value?.completion_tokens,value?.candidatesTokenCount),
    cachedTokens:token(value?.input_tokens_details?.cached_tokens,value?.prompt_tokens_details?.cached_tokens,value?.cachedContentTokenCount),
    costCredits:count(value?.cost)};
}
export function recordProviderUsage(root,{id,language,stage,provider,status,durationMs,usage:raw}){
  if(!["ru","tg","uz"].includes(language)||!["tts","stt"].includes(stage)||!["openrouter","gemini-direct"].includes(provider))return;
  const metrics=providerUsage(raw);
  if(provider!=="openrouter")metrics.costCredits=null;
  const row={at:new Date().toISOString(),job:digest([id,language]),language,stage,provider,
    status:Number.isSafeInteger(status)?status:null,durationMs:count(durationMs),...metrics};
  try{
    fs.mkdirSync(path.dirname(providerFile(root)),{recursive:true});
    fs.appendFileSync(providerFile(root),JSON.stringify(row)+"\n",{mode:0o600});
  }catch{console.error("Provider usage unavailable");}
}

// Never store prompts, raw logs, user identifiers, media paths or tokens themselves.
export async function measured(root,{operation,id,language},work){
  const start=performance.now(),at=new Date().toISOString();
  let ok=false,reused=false;
  try{
    const value=await work();
    ok=true;reused=value?.reuse===true;
    return value;
  }finally{
    const entry={at,operation,language,job:digest([operation,id,language]),ok,reused,
      durationMs:Math.round(performance.now()-start),ownerMs:null,questions:null,waitMs:null,
      inputTokens:null,cachedTokens:null,outputTokens:null,spend:null};
    // A logging failure cannot invalidate a completed paid action or cause a retry.
    try{
      fs.mkdirSync(path.dirname(file(root)),{recursive:true});
      fs.appendFileSync(file(root),JSON.stringify(entry)+"\n",{mode:0o600});
    }catch{console.error("AI operation timing unavailable");}
  }
}
export function usage(root,language="all",asOf=new Date()){
  let rows;
  try{
    rows=fs.readFileSync(file(root),"utf8").trim().split("\n").filter(Boolean).map(JSON.parse)
      .filter(e=>Date.parse(e.at)<=asOf.valueOf()&&Date.parse(e.at)>asOf.valueOf()-7*86400000&&(language==="all"||e.language===language));
  }catch{rows=[];}
  let calls=[];
  try{calls=fs.readFileSync(providerFile(root),"utf8").trim().split("\n").filter(Boolean).map(JSON.parse)
    .filter(e=>Date.parse(e.at)<=asOf.valueOf()&&Date.parse(e.at)>asOf.valueOf()-7*86400000&&(language==="all"||e.language===language));}catch{}
  if(!rows.length&&!calls.length)return null;
  const sum=key=>rows.every(e=>count(e[key])!==null)?rows.reduce((n,e)=>n+e[key],0):null;
  const providerSum=key=>calls.length&&calls.every(e=>count(e[key])!==null)?calls.reduce((n,e)=>n+e[key],0):null;
  return {days:7,jobs:rows.length,errors:rows.filter(e=>!e.ok).length,reused:rows.filter(e=>e.reused).length,
    voiceRuns:rows.filter(e=>e.operation==="generate-voice-gemini.mjs").length,
    renderRuns:rows.filter(e=>e.operation.startsWith("render-")).length,
    ...Object.fromEntries(["durationMs","ownerMs","questions","waitMs","inputTokens","outputTokens","cachedTokens","spend"].map(k=>[k,rows.length?sum(k):null])),
    providerCalls:calls.length,providerMs:providerSum("durationMs"),
    ttsCalls:calls.filter(c=>c.stage==="tts").length,sttCalls:calls.filter(c=>c.stage==="stt").length,
    ...(calls.length?{inputTokens:providerSum("inputTokens"),outputTokens:providerSum("outputTokens"),cachedTokens:providerSum("cachedTokens"),costCredits:providerSum("costCredits")}:{}),
    byLanguage:Object.fromEntries(["ru","tg","uz"].map(l=>[l,calls.filter(c=>c.language===l).length]))};
}
