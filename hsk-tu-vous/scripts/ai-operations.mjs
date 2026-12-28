/** Local control state. Never a source of publishing or spending authority. */
import path from "node:path";
import {createHash} from "node:crypto";
import {atomicJson,optionalJson,withPublicationLock,PublicationPaused} from "./publication-control.mjs";

const dir=root=>path.join(root,"review",".ai-control");
const file=root=>path.join(dir(root),"state.json");
export const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function current(root) {
  const state=optionalJson(file(root))??{version:1,paused:[],jobs:{},generation:0};
  if(state.version!==1||!Array.isArray(state.paused)||state.paused.some(l=>!languages.includes(l))||
    !state.jobs||Array.isArray(state.jobs)||typeof state.jobs!=="object"||!Number.isSafeInteger(state.generation))
    throw Error("AI control state invalid");
  return state;
}
const languages=["ru","tg","uz"];
export function stopped(state,lang) {
  return state.paused.includes(lang);
}
export function assertActive(root,lang) {
  if(stopped(current(root),lang))throw new PublicationPaused();
}
async function update(root,fn){
  return withPublicationLock(dir(root),async()=>{
    const state=current(root),before=digest(state),result=fn(state);
    if(before!==digest(state))atomicJson(file(root),state);
    return result;
  },{recover:true});
}
export function commandIntent({source,command}){
  if(source!=="owner"||typeof command!=="string"||command.length>180)throw Error("Direct owner command required");
  let text=command.trim().toLowerCase().replace(/[‘’ʻʼ`]/g,"'").replace(/[.?!]$/,"").replace(/ +/g," ");
  const scope=text.match(/^(uz|tj|tg|ru)(?:'ni|ni| ishlarini)? /);
  if(scope)text=text.slice(scope[0].length);
  const rules=[
    ["pause",/^to'xtat$/],["resume",/^davom et$/],
    ["week",/^(?:keyingi )?haftani tayyorla$/],
    ["status",/^(?:holat(?: va sarf)?|sarf|xarajat|faqat tekshir)$/],
    ["shop",/^(?:faqat )?shop(?:'ni|ni| uchun savdoni)? (?:tekshir|tahlil qil)$/],
    ["learning",/^(?:qaysi video pro olib keldi|hsk ai(?:'ni|ni)? tekshir)$/],
    ["analytics",/^(?:faqat tahlil qil|nima foyda berdi|qaysi kontent pul olib keldi)$/],
  ];
  const action=rules.find(([,pattern])=>pattern.test(text))?.[0];
  if(!action)throw Error("Unrecognized or compound request. No action taken.");
  const language=scope?.[1]==="tj"?"tg":scope?.[1]??"all";
  return {action,language,project:action==="shop"?"shop":action==="learning"?"hsk-ai":action==="analytics"?"all":"kantent",
    readOnly:!["pause","resume","week"].includes(action),budget:0,publicationAuthorized:false};
}
export async function setPause(root,intent){
  const {action,language}=intent;
  if(!["pause","resume"].includes(action)||![...languages,"all"].includes(language))throw Error("Invalid scope");
  return update(root,state=>{
    const scope=language==="all"?(action==="resume"?state.lastPause??[]:languages):[language];
    if(action==="pause"){
      const added=scope.filter(l=>!state.paused.includes(l));
      if(added.length)state.lastPause=added;
    }else state.lastPause=(state.lastPause??[]).filter(l=>!scope.includes(l));
    const paused=new Set(state.paused);
    for(const lang of scope)action==="pause"?paused.add(lang):paused.delete(lang);
    state.paused=[...paused];
    for(const job of Object.values(state.jobs)){
      if(scope.includes(job.language)&&job.status==="running"&&action==="pause")job.status="interrupted";
    }
    return {...intent,paused:state.paused,remotePostsChanged:false};
  });
}

// A claim is fenced by its generation. No credentials or raw chat enter the journal.
export async function claim(root,{id,language,input,now=Date.now(),ttl=60000}){
  if(!languages.includes(language)||!id||!input)throw Error("Missing job identity");
  const key=digest([id,language]),fingerprint=digest(input);
  return update(root,state=>{
    const old=state.jobs[key];
    if(stopped(state,language))return {status:"paused"};
    if(old?.status==="running"&&old.until>now)return {status:"busy"};
    const same=old?.fingerprint===fingerprint;
    if(same&&old.status==="done")return {status:"reused",result:old.result};
    const generation=++state.generation;
    state.jobs[key]={generation,language,fingerprint,until:now+ttl,status:"running",checkpoint:same?old.checkpoint:null};
    return {status:"claimed",key,generation,checkpoint:state.jobs[key].checkpoint};
  });
}
export async function checkpoint(root,lease,step,result=null,now=Date.now()){
  return update(root,state=>{
    const job=state.jobs[lease.key];
    if(!job||job.generation!==lease.generation||job.status!=="running"||job.until<=now||stopped(state,job.language))
      throw Error("Stale or paused job");
    job.checkpoint=step;
    if(result!==null){job.status="done";job.result=result;}
    return result;
  });
}

const day=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);
export function reconcileWeek(registry,snapshot,start){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(Date.parse(snapshot.asOf)))throw Error("Invalid readback");
  if(!Number.isFinite(Date.parse(start))||day(Date.parse(start))!==start||
      !Array.isArray(snapshot.accounts)||!Array.isArray(snapshot.posts))throw Error("Invalid weekly snapshot");
  const end=day(Date.parse(start)+7*86400000);
  const alerts=snapshot.accounts.filter(a=>a.needsReconnect===true||a.needsReconnection===true||a.isActive===false||
    [a.status,a.platformStatus].some(s=>["error","disconnected","inactive","needs_reconnection"].includes(s))).map(a=>({
    id:a.id,platform:a.platform,username:a.username,count:0}));
  const rows=[],exceptions=[];
  for(const r of registry.records){
    const at=Date.parse(r.scheduledFor);
    if(!Number.isFinite(at)||day(at)>=end||day(at)<start&&r.status==="published")continue;
    const matches=snapshot.posts.filter(p=>p.id===r.zernioPostId);
    const p=matches[0],target=p?.targets?.filter(t=>t.account_id===r.accountId&&t.platform===r.platform);
    const accounts=snapshot.accounts.filter(a=>a.id===r.accountId&&a.platform===r.platform);
    const exact=matches.length===1&&target?.length===1&&accounts.length===1&&Date.parse(p.scheduled_for)===at;
    const issue=alerts.find(a=>a.id===r.accountId&&a.platform===r.platform);
    const status=!exact?"unknown":p.status==="published"&&target[0].status==="published"?"published":
      p.status==="scheduled"&&target[0].status==="pending"?"scheduled":p.status==="failed"?"failed":"unresolved";
    const row={id:r.zernioPostId,day:day(at),platform:r.platform,language:r.content.language,status,
      reconnect:Boolean(issue)&&status!=="published",mayResend:false};
    if(day(at)>=start){
      if(issue&&status!=="published")issue.count++;
      rows.push(row);
    }else if(at<=Date.parse(snapshot.asOf))exceptions.push(row);
  }
  return {start,endExclusive:end,asOf:snapshot.asOf,total:rows.length,
    atRisk:alerts.reduce((n,a)=>n+a.count,0),alerts:alerts.map(({id,...a})=>a),rows,exceptions};
}
