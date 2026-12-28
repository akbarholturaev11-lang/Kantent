// Native ai_control only, in a trusted private one-task supervisor. No HTTP
// route/credential/provider/publishing authority; authoritative D1 commits are
// deliberately outside this module.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {spawn} from 'node:child_process';
import {canonicalMcpNames} from '../../scripts/cloud-lifecycle-registry.mjs';
import {materializeCurrentWorkspace,privateCurrentChildEnv,verifiedSnapshot} from './canonical-workspace.mjs';
import {controlPolicy,CONTROL_STATE_PATH} from './canonical-control-policy.mjs';
import {verifyControlJob,controlResultContract,controlDeltaContract,controlCycleDeadline} from './canonical-control-job.mjs';
import {current} from '../../scripts/ai-operations.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ID=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const fail=code=>{throw Error(code)};
const RESOURCE='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const MAX_DELTA=16*1024*1024,MAX_RESULT=1024*1024;
const FORBIDDEN=/^(?:authorization|cookie|setcookie|password|secret|token|accesstoken|refreshtoken|sessiontoken|apikey|apitoken|privatekey|credential|credentials|learnerid|userid|email|phone|address|rawmessages|rawconversation|privatemessage|customerid|customername)$/;
const SECRET=/(?:AIza[A-Za-z0-9_-]{20,}|\bAQ\.[A-Za-z0-9._-]{20,}|-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\bBearer\s+[A-Za-z0-9._~-]{24,}\b|\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b)/;
function assertValue(x,depth=0){
 if(depth>30)fail('control_result_depth');
 if(x===null||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x))return;
 if(typeof x==='string'){
  if(SECRET.test(x)||/(?:\b(?:file|s3|r2):\/\/|https?:\/\/(?:localhost|127\.|10\.|192\.168\.|169\.254\.|\[?::1)|https?:\/\/[^/\s]*\.r2\.cloudflarestorage\.com|https?:\/\/[^\s]*[?&](?:X-Amz-Signature|token|sig|access_token)=|(?:^|[\s'"(])\/(?:home|tmp|var|opt|workspace|app|usr|etc|root|Users|private|mnt)\/)/i.test(x))fail('control_private_result');
  return;
 }
 if(Array.isArray(x)){for(const v of x)assertValue(v,depth+1);return}
 if(!plain(x))fail('control_result_shape');
 for(const [k,v] of Object.entries(x)){
  if(['__proto__','constructor','prototype'].includes(k)||FORBIDDEN.test(k.toLowerCase().replace(/[_-]/g,'')))fail('control_private_result');
  assertValue(v,depth+1)
 }
}
function output(value,intent){
 if(!plain(value)||Object.keys(intent).some(k=>value[k]!==intent[k])||
    !intent.readOnly&&value.remotePostsChanged!==false||
    intent.action==='week'&&value.mode!=='inventory')fail('control_result_contract');
 const encoded=JSON.stringify(value);if(Buffer.byteLength(encoded)>MAX_RESULT)fail('control_result_size');
 assertValue(value);
 const observed=Date.parse(value.observedAt);
 if(!Number.isFinite(observed)||new Date(observed).toISOString()!==value.observedAt||observed>Date.now())fail('control_observed_time');
 // Native outcomes already enforce 24h freshness at observation. Bound
 // returned read freshness so a durable historical receipt cannot be sold
 // later as current. The controller must re-admit stale reads/wk cycles.
 let freshnessUntilMs=observed+60000;
 if(intent.readOnly)for(const p of [value,...(value.products??[])]){
  if(p.outcome!=null&&typeof p.asOf==='string')freshnessUntilMs=Math.min(freshnessUntilMs,Date.parse(p.asOf)+86400000);
 }
 if(intent.readOnly&&(!Number.isFinite(freshnessUntilMs)||Date.now()>=freshnessUntilMs))fail('control_result_elapsed');
 return {...value,authority:'authorized-owner-agent',directQuoteVerified:false,...(intent.readOnly?{freshnessUntilMs}:{})};
}
async function inventory(root,modules){
 const entries=new Map();
 async function walk(rel=''){
  for(const dirent of await fs.readdir(path.join(root,rel),{withFileTypes:true})){
   const key=rel?rel+'/'+dirent.name:dirent.name,p=path.join(root,key);
   if(dirent.isSymbolicLink()){
    if(key!=='node_modules'||await fs.realpath(p)!==modules)fail('control_workspace_link');
    continue
   }
   if(dirent.isDirectory()){await walk(key);continue}
   if(!dirent.isFile())fail('control_workspace_special');
   const h=createHash('sha256');let bytes=0;
   for await(const b of createReadStream(p)){h.update(b);bytes+=b.length}
   entries.set(key,{bytes,sha256:h.digest('hex')});
  }
 }
 await walk();return entries;
}
function checkActor(a,job,scope){
 if(!plain(a)||a.verified!==true||a.ownerId!==job.ownerId||a.epoch!==job.epoch||
    !ID(a.grantId)||typeof a.clientId!=='string'||a.clientId.length<1||a.clientId.length>512||/[\x00-\x1f\x7f]/.test(a.clientId)||a.resource!==RESOURCE||
    !Number.isSafeInteger(a.tokenExpiryMs)||!Number.isSafeInteger(a.deadlineMs)||
    a.deadlineMs>a.tokenExpiryMs||a.deadlineMs>controlCycleDeadline(job.controlCycle)||Date.now()>=a.deadlineMs||
    !Array.isArray(a.scopes)||!a.scopes.includes(scope))fail('control_owner_grant');
}
async function checkProof(authorize,q,actor,job){
 checkActor(actor,job,q.scope);
 if(typeof authorize!=='function')fail('control_owner_proof');
 const p=await authorize(q);
 checkActor(actor,job,q.scope);
 if(!plain(p)||p.verified!==true||Object.entries(q).some(([k,v])=>p[k]!==v)||
    !Array.isArray(p.scopes)||!p.scopes.includes(q.scope)||
    q.scope==='kantent.manage'&&p.sourceVersionVerified!==true)fail('control_owner_proof');
}
async function stdio({workspace,runtime,jobDigest,command,commandDigest,timeoutMs}){
 const env={...privateCurrentChildEnv(workspace,runtime),KANTENT_DELEGATED_CONTROL_JOB_DIGEST:jobDigest,KANTENT_DELEGATED_CONTROL_COMMAND_DIGEST:commandDigest};
 const child=spawn(process.execPath,['scripts/mcp-server.mjs'],{cwd:workspace,env,stdio:['pipe','pipe','pipe'],detached:process.platform!=='win32'});
 const pending=new Map();let buffer='',sequence=0,failed=false,closed=false;
 function kill(){try{process.platform==='win32'?child.kill('SIGKILL'):process.kill(-child.pid,'SIGKILL')}catch{}}
 function reject(){failed=true;for(const p of pending.values())p.reject(Error('control_native_unavailable'));pending.clear();if(!closed)kill()}
 const exit=new Promise(r=>{child.on('close',()=>{closed=true;reject();r()})});
 child.stderr.resume();child.on('error',reject);child.stdin.on('error',reject);
 child.stdout.setEncoding('utf8');child.stdout.on('data',part=>{
  buffer+=part;if(buffer.length>16*1024*1024){reject();return}
  let n;while((n=buffer.indexOf('\n'))!==-1){
   const line=buffer.slice(0,n);buffer=buffer.slice(n+1);if(!line.trim())continue;
   try{const m=JSON.parse(line),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error('control_native_rejected')):p.resolve(m.result)}}catch{reject();return}
  }
 });
 const rpc=(method,params)=>new Promise((resolve,rejectRpc)=>{
  if(failed)return rejectRpc(Error('control_native_unavailable'));
  const id=++sequence;pending.set(id,{resolve,reject:rejectRpc});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
 });
 const timer=setTimeout(reject,timeoutMs);
 try{
  await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'kantent-private-owner-control',version:'1'}});
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
  const tools=(await rpc('tools/list',{})).tools;
  if(!Array.isArray(tools)||tools.length!==canonicalMcpNames.length||tools.map(x=>x.name).sort().join()!==[...canonicalMcpNames].sort().join())fail('control_native_inventory');
  const result=await rpc('tools/call',{name:'ai_control',arguments:{source:'authorized-owner-agent',jobDigest,command}});
  if(result?.isError===true)fail('control_native_rejected');
  return result?.structuredContent??JSON.parse(result.content[0].text);
 }finally{clearTimeout(timer);child.stdin.end();if(!closed){kill();await exit}}
}

// authorize is the trusted internal adapter for the current owner grant,
// exact job/fence, deadline and snapshot. It must not be replaced by public
// request assertions. storeBlob only stages immutable owner/job bytes; the
// controller CAS-commits the next digest after an independent D1 recheck.
export async function prepareAuthorizedControlTask({job,manifest,release,actor,fence,authorize,loadBlob,storeBlob,scratch=os.tmpdir(),timeoutMs=45000}){
 const snap=verifiedSnapshot(manifest),policy=controlPolicy(job?.args),scope=policy.scope;
 if(!plain(job)||job.name!=='ai_control'||!Number.isSafeInteger(job.epoch)||job.epoch<0||
    !Number.isSafeInteger(fence)||fence<1||!plain(release)||release.sourceRevision!==snap.value.sourceRevision||
    !H(release.sourceRevision)||typeof release.root!=='string'||!path.isAbsolute(release.root)||
    !Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>45000)fail('control_job');
 // Freeze the server-derived identity before awaiting application adapters.
 job=Object.freeze({...job,args:Object.freeze({command:job.args.command})});
 actor=plain(actor)?Object.freeze({...actor,scopes:Array.isArray(actor.scopes)?Object.freeze([...actor.scopes]):null}):actor;
 release=Object.freeze({...release,runtime:Object.freeze({...release.runtime})});
 await verifyControlJob(job,snap.value,scope);
 checkActor(actor,job,scope);
 const commandDigest=sha(JSON.stringify([job.digest,job.args.command]));
 const q=Object.freeze({ownerId:job.ownerId,epoch:job.epoch,grantId:actor.grantId,clientId:actor.clientId,resource:actor.resource,
  tokenExpiryMs:actor.tokenExpiryMs,deadlineMs:actor.deadlineMs,jobDigest:job.digest,snapshotDigest:snap.digest,
  sourceRevision:release.sourceRevision,fence,scope,commandDigest});
 const check=()=>checkProof(authorize,q,actor,job);
 await check();
 const workspace=await fs.mkdtemp(path.join(await fs.realpath(scratch),'kantent-control-'));
 try{
  const modules=await fs.realpath(path.join(release.root,'node_modules'));
  await materializeCurrentWorkspace({workspace,sourceRoot:release.root,manifest:snap.value,loadBlob:async(owner,hash,size)=>{
   await check();const bytes=await loadBlob(owner,hash,size);await check();return bytes;
  }});
  const before=await inventory(workspace,modules);
  const prior=snap.value.entries.find(e=>e.path===CONTROL_STATE_PATH),state=before.get(CONTROL_STATE_PATH);
  if(prior&&!prior.deleted?(state?.sha256!==prior.sha256||state?.bytes!==prior.bytes):state!==undefined)fail('control_manifest_state');
  await check();
  const remain=Math.min(timeoutMs,actor.deadlineMs-Date.now());if(remain<1)fail('control_deadline');
  const value=output(await stdio({workspace,runtime:release.runtime,jobDigest:job.digest,command:job.args.command,commandDigest,timeoutMs:remain}),policy.intent);
  controlResultContract(value,job);
  await check();
  const after=await inventory(workspace,modules),delta=[];
  for(const p of new Set([...before.keys(),...after.keys()])){
   const a=before.get(p),b=after.get(p);if(a?.sha256===b?.sha256&&a?.bytes===b?.bytes)continue;
   if(scope==='kantent.read'||p!==CONTROL_STATE_PATH||!b||b.bytes>MAX_DELTA)fail('control_unexpected_effect');
   current(workspace); // original state contract, not a substitute state format
   const bytes=await fs.readFile(path.join(workspace,p));
   if(bytes.length!==b.bytes||sha(bytes)!==b.sha256||typeof storeBlob!=='function')fail('control_blob');
   await check();
   const receipt=await storeBlob({...q,sha256:b.sha256,bytes});
   await check();
   if(!plain(receipt)||receipt.ownerId!==q.ownerId||receipt.jobDigest!==q.jobDigest||receipt.epoch!==q.epoch||receipt.fence!==q.fence||receipt.sha256!==b.sha256||receipt.bytes!==b.bytes)fail('control_blob_receipt');
   delta.push({path:p,previous:a?.sha256??null,...b});
  }
  await check();
  if(scope==='kantent.read'){
   if(Date.now()>=value.freshnessUntilMs)fail('control_result_elapsed');
   return{state:'verified',value,sourceDigest:snap.digest,jobDigest:job.digest};
  }
  const overlay=new Map(snap.value.entries.map(x=>[x.path,x]));
  for(const d of delta){const {previous,...entry}=d;overlay.set(entry.path,entry)}
  controlDeltaContract(snap.value,delta);const next=verifiedSnapshot({...snap.value,entries:[...overlay.values()]});
  // Return prepared only, never claim a durable commit/remote dispatch.
  return{state:'prepared',value,receipt:{version:1,ownerId:q.ownerId,epoch:q.epoch,jobDigest:q.jobDigest,
   snapshotDigest:q.snapshotDigest,sourceRevision:q.sourceRevision,controlCycle:job.controlCycle,nextDigest:next.digest,delta},next:next.value};
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
}
