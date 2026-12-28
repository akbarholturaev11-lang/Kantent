/** A repeated failed paid stage resumes only after its source or code changes. */
import path from "node:path";
import fs from "node:fs/promises";
import {isWhisperSttAvailable} from "./whisper-stt.mjs";
import {digest} from "./ai-operations.mjs";
import {optionalJson,atomicJson,withPublicationLock} from "./publication-control.mjs";

export async function boundedRepair(root,{recipe},work){
  if(!/^[a-f0-9]{64}$/.test(recipe))throw Error("Missing repair recipe");
  const dir=path.join(root,"review/.ai-control/repairs",recipe),file=path.join(dir,"state.json");
  return withPublicationLock(dir,async()=>{
    const old=optionalJson(file);
    if(old?.repeated>=2)throw Error("Repeated paid-stage failure. Fix the source, saved alignment or code before retrying.");
    let value;
    try{value=await work();}catch(error){
      const key=digest([error.name,String(error.message)]);
      try{atomicJson(file,{error:key,repeated:old?.error===key?old.repeated+1:1});}catch{console.error("Repair checkpoint unavailable");}
      throw error;
    }
    try{atomicJson(file,{repeated:0,error:null});}catch{console.error("Repair checkpoint unavailable");}
    return value;
  },{recover:true});
}

export async function voiceRepairRecipe(root,id,language){
  const base=path.join(root,"review",id,language==="ru"?"":language);
  const profilePath=path.join(root,"content",language==="ru"?"":("locales/"+language),id.startsWith("expert-")?"expert-voice-profile.json":"voice-profile.json");
  const profile=JSON.parse(await fs.readFile(profilePath,"utf8"));
  const paid=!profile.ttsModel.endsWith(":free")||!isWhisperSttAvailable()||profile.locale==="tg-TJ";
  if(!paid)return null;
  const read=async name=>{try{return await fs.readFile(name,"utf8");}catch(e){if(e.code==="ENOENT")return null;throw e;}};
  const episode=await read(path.join(base,"episode.json"));
  const scripts=await fs.readdir(path.join(root,"scripts"));
  const code=await Promise.all(scripts.filter(f=>f.endsWith(".mjs")&&!f.endsWith(".test.mjs")).sort().map(f=>read(path.join(root,"scripts",f))));
  const owner=[];
  try{
    const files=await fs.readdir(base,{recursive:true});
    for(const f of files.filter(f=>f.endsWith("owner-span-exceptions.json")).sort())owner.push([f,await read(path.join(base,f))]);
  }catch(e){if(e.code!=="ENOENT")throw e;}
  return digest([id,language,profile,episode,owner,code]);
}
