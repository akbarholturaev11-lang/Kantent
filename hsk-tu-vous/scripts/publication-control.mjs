/** Local publication control. No new service, DB or provider credentials. */
import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";

const folder=root=>path.join(root,"review");
const pausedFile=root=>path.join(folder(root),".publication-paused");
export const batchFile=root=>path.join(folder(root),".publication-batch.json");
export function readJson(file){return JSON.parse(fs.readFileSync(file,"utf8"));}
export function optionalJson(file){try{return readJson(file);}catch(e){if(e.code==="ENOENT")return null;throw e;}}
export function atomicJson(file,value){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const tmp=file+"."+randomUUID()+".tmp";
  try{fs.writeFileSync(tmp,JSON.stringify(value,null,2)+"\n",{mode:0o600,flag:"wx"});fs.renameSync(tmp,file);}
  finally{fs.rmSync(tmp,{force:true});}
}
export function isPublicationPaused(root){
  try{fs.statSync(pausedFile(root));return true;}catch(e){if(e.code==="ENOENT")return false;throw e;}
}
export class PublicationPaused extends Error {
  constructor(){super("Publication paused: no new local post dispatch.");this.name="PublicationPaused";}
}
export function assertPublicationRunning(root){if(isPublicationPaused(root))throw new PublicationPaused();}
export function pausePublication(root){
  fs.mkdirSync(folder(root),{recursive:true});
  fs.writeFileSync(pausedFile(root),"paused\n",{mode:0o600});
}
export function resumePublication(root){fs.rmSync(pausedFile(root),{force:true});}
function alive(pid){if(!Number.isSafeInteger(pid)||pid<1)throw Error("Invalid publication lock; inspect before recovery.");try{process.kill(pid,0);return true;}catch(e){if(e.code==="ESRCH")return false;if(e.code==="EPERM")return true;throw e;}}
/** Serialize local publishers. A dead PID can be recovered on explicit resume;
 * malformed or uncertain locks fail closed. */
export async function withPublicationLock(root,work,{recover=false}={}){
  fs.mkdirSync(folder(root),{recursive:true});
  const lock=path.join(folder(root),".publication-lock"),guard=lock+".recovery";
  const take=()=>{fs.mkdirSync(lock);try{atomicJson(path.join(lock,"owner.json"),{pid:process.pid});}catch(e){fs.rmSync(lock,{recursive:true,force:true});throw e;}};
  try{take();}catch(e){
    if(e.code!=="EEXIST")throw e;
    if(!recover)throw Error("Publication already running or interrupted; use resume after it stops.");
    fs.mkdirSync(guard);
    try{
      const owner=optionalJson(path.join(lock,"owner.json"));
      if(!owner||alive(owner.pid))throw Error("Publication still running or lock owner uncertain; do not start another.");
      fs.rmSync(lock,{recursive:true,force:true});
      take();
    }finally{fs.rmdirSync(guard);}
  }
  try{return await work();}finally{fs.rmSync(lock,{recursive:true,force:true});}
}
