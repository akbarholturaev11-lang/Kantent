import fs from "node:fs";
import path from "node:path";
import {digest} from "./ai-operations.mjs";

const file=root=>path.join(root,"review",".ai-control","usage.jsonl");
const count=n=>Number.isFinite(n)&&n>=0?n:null;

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
  }catch{return null;}
  if(!rows.length)return null;
  const sum=key=>rows.every(e=>count(e[key])!==null)?rows.reduce((n,e)=>n+e[key],0):null;
  return {days:7,jobs:rows.length,errors:rows.filter(e=>!e.ok).length,reused:rows.filter(e=>e.reused).length,
    voiceRuns:rows.filter(e=>e.operation==="generate-voice-gemini.mjs").length,
    renderRuns:rows.filter(e=>e.operation.startsWith("render-")).length,
    ...Object.fromEntries(["durationMs","ownerMs","questions","waitMs","inputTokens","outputTokens","cachedTokens","spend"].map(k=>[k,sum(k)]))};
}
