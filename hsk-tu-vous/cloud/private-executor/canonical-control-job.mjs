// Worker-safe exact control job binding. The cycle is INTERNAL, chosen by the
// authenticated DO clock (never MCP args). Preserve canonical snapshot CAS.
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {hashBytes,verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
import {CONTROL_STATE_PATH,controlPolicy} from './canonical-control-policy.mjs';
const enc=new TextEncoder(),H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=()=>{throw Error('control_job_binding')};
export function controlCycleAt(intent,now=Date.now()){
 if(!Number.isSafeInteger(now)||now<0)fail();
 if(intent.readOnly)return 'read:'+Math.floor(now/1000);
 if(intent.action!=='week')return 'state';
 const sh=new Date(now+8*3600000);sh.setUTCHours(0,0,0,0);sh.setUTCDate(sh.getUTCDate()+((8-sh.getUTCDay())%7||7));
 return 'week:'+sh.toISOString().slice(0,10);
}
function validCycle(intent,cycle){
 if(intent.readOnly)return /^read:[1-9][0-9]{0,12}$/.test(cycle??'')&&Number.isSafeInteger(Number(cycle.slice(5)));
 if(intent.action!=='week')return cycle==='state';
 const date=cycle?.slice(5);
 return /^week:\d{4}-\d{2}-\d{2}$/.test(cycle??'')&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date&&new Date(date).getUTCDay()===1;
}
export function controlCycleDeadline(cycle){
 if(cycle.startsWith('week:'))return Date.parse(cycle.slice(5)+'T00:00:00+08:00');
 return Number.MAX_SAFE_INTEGER;
}
export async function controlJobWeb({manifest,epoch,args,cycle}){
 const s=await verifiedSnapshotWeb(manifest),{intent}=controlPolicy(args);
 if(!Number.isSafeInteger(epoch)||epoch<0||!validCycle(intent,cycle))fail();
 const toolDigest=await lifecycleDigest({name:'ai_control',ownerId:s.value.ownerId,payload:{command:args.command,controlCycle:cycle}});
 const digest=await hashBytes(enc.encode(JSON.stringify({toolDigest,snapshotDigest:s.digest,sourceRevision:s.value.sourceRevision,epoch})));
 return {tag:'owner-control-v1',ownerId:s.value.ownerId,epoch,name:'ai_control',args:{command:args.command},snapshotDigest:s.digest,controlCycle:cycle,digest};
}
export async function verifyControlJob(job,manifest,scope){
 if(!job||job.name!=='ai_control'||job.tag!=='owner-control-v1'||job.exactApproval!==undefined||controlPolicy(job.args).scope!==scope)fail();
 const expected=await controlJobWeb({manifest,epoch:job.epoch,args:job.args,cycle:job.controlCycle});
 if(JSON.stringify(expected)!==JSON.stringify(job))fail();
 return expected;
}
export function controlResultContract(value,job,{now=Date.now(),requireFresh=true}={}){
 const {intent}=controlPolicy(job.args);
 if(!value||Object.entries(intent).some(([k,v])=>value[k]!==v)||value.authority!=='authorized-owner-agent'||value.directQuoteVerified!==false)fail();
 const observed=Date.parse(value.observedAt);
 if(!Number.isFinite(observed)||new Date(observed).toISOString()!==value.observedAt||observed>now)fail();
 if(intent.readOnly){
  const f=value.freshnessUntilMs;
  if(!Number.isSafeInteger(f)||f<=observed||f>observed+60000||requireFresh&&now>=f||observed<Number(job.controlCycle.slice(5))*1000)fail();
  for(const p of [value,...(Array.isArray(value.products)?value.products:[])]){
   if(p?.outcome!=null&&(!Number.isFinite(Date.parse(p.asOf))||f>Date.parse(p.asOf)+86400000))fail();
  }
 }else if(value.remotePostsChanged!==false||intent.action==='week'&&(value.mode!=='inventory'||value.weekStart!==job.controlCycle.slice(5)||now>=controlCycleDeadline(job.controlCycle)))fail();
 return true;
}
export function controlDeltaContract(manifest,delta){
 if(!Array.isArray(delta)||delta.length>1)fail();
 if(!delta.length)return true;
 const d=delta[0],old=manifest.entries.find(e=>e.path===CONTROL_STATE_PATH);
 if(!d||Object.keys(d).sort().join()!=='bytes,path,previous,sha256'||d.path!==CONTROL_STATE_PATH||
    d.previous!==(old&&!old.deleted?old.sha256:null)||!H(d.sha256)||!Number.isSafeInteger(d.bytes)||d.bytes<1||d.bytes>16*1024*1024)fail();
 return true;
}
// Never disclose old time-dependent receipts as current. Keep durable history
// intact; a new owner request creates the next server clock cycle.
export function currentControlReceipt(row,result,now=Date.now()){
 if(row.tool_name!=='ai_control')return result;
 const c=result?.receipt?.controlCycle,v=result?.value;
 if(typeof c!=='string'||v?.authority!=='authorized-owner-agent'||v?.directQuoteVerified!==false)fail();
 const expired=row.scope==='kantent.read'?(!/^read:[0-9]+$/.test(c)||!Number.isSafeInteger(v.freshnessUntilMs)||now>=v.freshnessUntilMs):c.startsWith('week:')&&now>=controlCycleDeadline(c);
 return expired?{state:'blocked',reason:'owner_control_cycle_expired',jobDigest:result.receipt.jobDigest,sourceDigest:result.receipt.snapshotDigest}:result;
}
