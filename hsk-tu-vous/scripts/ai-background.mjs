/** Called by the existing local job with its own authenticated provider result.
 * No client, timers, secrets or external writes. A snapshot cannot grant authority.
 */
import path from "node:path";
import {digest,reconcileWeek} from "./ai-operations.mjs";
import {atomicJson,optionalJson,withPublicationLock} from "./publication-control.mjs";

export async function checkpointReadback(root,{source,snapshot,registry,start,now=new Date(),available=true}){
  if(source!=="local-feedback")throw Error("Only the existing local Feedback job may checkpoint");
  if(!available||!snapshot)return {status:"deferred",notify:false};
  const age=now.getTime()-Date.parse(snapshot.asOf);
  if(!Number.isFinite(age)||age<0||age>30*60000)return {status:"stale",notify:false};
  const report=reconcileWeek(registry,snapshot,start);
  const actionable=report.rows.filter(r=>r.reconnect||r.status==="failed"||r.status==="unknown"||r.status==="unresolved");
  const groups=new Map();
  for(const r of actionable){
    const reason=r.reconnect?"reconnect":r.status;
    const key=[r.platform,r.language,reason].join("/");
    groups.set(key,(groups.get(key)??0)+1);
  }
  const state={start,total:report.total,issues:Object.fromEntries([...groups].sort()),
    risk:report.atRisk,identity:digest(actionable.map(r=>[r.id,r.status,r.reconnect]).sort())};
  const dir=path.join(root,"review",".ai-control","feedback");
  const file=path.join(dir,"latest.json");
  return withPublicationLock(dir,async()=>{
    const old=optionalJson(file);
    if(old&&Date.parse(old.asOf)>Date.parse(snapshot.asOf))return {status:"stale",notify:false};
    const key=digest(state);
    if(old?.key===key){
      if(old.asOf!==snapshot.asOf)atomicJson(file,{...old,asOf:snapshot.asOf});
      return {status:"unchanged",notify:false};
    }
    if(old&&Date.parse(old.asOf)===Date.parse(snapshot.asOf))return {status:"conflict",notify:false};
    const notify=actionable.length>0||(old?.start===start&&old.unresolved>0);
    atomicJson(file,{key,start,asOf:snapshot.asOf,unresolved:actionable.length,risk:report.atRisk});
    return {status:"checked",notify,...(notify?{issues:state.issues,risk:state.risk}:{}),externalWrites:0};
  },{recover:true});
}
