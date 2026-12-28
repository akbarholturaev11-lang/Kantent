import {CURRENT_ANALYTICS_NAMES,isCurrentAnalytics,validateCurrentAnalyticsArgs,analyticsBlockedReceipt,analyticsDeltaContract} from './current-analytics-contract.mjs';
import {loadConnectedPublicationHandoff} from '../integrations/current-publication-media.mjs';
import {CURRENT_VOICE_NAMES,isCurrentVoice,validateCurrentVoiceArgs,verifyVoiceOperationDelta} from "./current-voice-operation-contract.mjs";
import {createCurrentVoiceWorkerProvider,currentVoiceScopeWeb} from "./current-voice-provider-worker.mjs";
import {VOICE_METHODS} from "../../scripts/voice-provider-contract.mjs";
import {prepareCurrentZernioReadback,validateCurrentZernioArgs} from '../integrations/current-zernio-readback.mjs';
// Current-source private job controller. One singleton shared with reference,
// one active lane, no public HTTP endpoint or container credentials.
import {STANDALONE} from './standalone-project-contract.mjs';
import {standaloneJobWeb} from './standalone-preview-job.mjs';
import {deriveWorkingSet,verifyWorkingSet} from './current-working-set.mjs';
import {nextSmallPack,loadSmallPack} from './current-small-pack.mjs';
import {PLAN,batchPlanJobWeb,checkedPlan} from './current-preparation-plan-contract.mjs';
import {PRIVATE_PREPARATION_NAMES,isPrivatePreparation} from '../../scripts/cloud-preparation-names.mjs';
import {CAPABILITIES,lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {createCanonicalD1Store} from './canonical-d1-store.mjs';
import {MEDIA_READS,readArtifacts} from './canonical-media-contract.mjs';
import {dataPath,hashBytes,verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
import {currentPreviewJobWeb,saveCurrentPreview,currentPreviewPart} from './current-preview-worker.mjs';
import {isOwnerPolicy,validateOwnerPolicyArgs} from '../../scripts/owner-policy-contract.mjs';
import {controlPolicy} from './canonical-control-policy.mjs';
import {controlJobWeb,controlCycleAt,controlCycleDeadline,controlResultContract,controlDeltaContract} from './canonical-control-job.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const reads=new Set(['recommend_skills','get_weekly_content_plan','get_content_experiments','get_promo_plan','preview_semantic_shots','list_planned_dates','get_voice_profile','get_production_plan','get_video_status','get_platform_cta_status','get_cta_learning_status','get_hook_learning_status','check_voice_environment',...MEDIA_READS]);
const writes=new Set(['update_production_plan','register_cta_experiment','record_cta_correction','record_hook_correction','record_zernio_publication',...CURRENT_ANALYTICS_NAMES,...PRIVATE_PREPARATION_NAMES,...CURRENT_VOICE_NAMES]);
export const currentNames=[...reads,...writes,'ai_control'];
export const currentInventory=()=>CAPABILITIES.filter(x=>x.canonical).map(x=>({name:x.name,effect:x.name==='ai_control'?'dynamic':x.effect,stage:x.stage,state:reads.has(x.name)||writes.has(x.name)||x.name==='ai_control'?'requires-private-current-snapshot':'blocked',...(x.name==='ai_control'?{readScope:'kantent.read',manageScope:'kantent.manage',args:'command-only; original owner grammar, no direct quote assertion'}:{})}));
export function currentScope(name,args){if(name==='ai_control'){try{return controlPolicy(args).scope}catch{return null}}return reads.has(name)?'kantent.read':writes.has(name)||name==='current-preview-v1'||name===STANDALONE||name===PLAN?'kantent.manage':null}
export const currentEnabled=env=>env.KANTENT_CURRENT_STAGE==='1'&&H(env.KANTENT_CURRENT_RELEASE_SHA256)&&!!env.PRIVATE_PREVIEW_STAGE&&!!env.JOBS&&!!env.ARTIFACTS;
const enc=new TextEncoder();
function actor(owner,deadline){const o=owner?.oauth;if(owner?.verifiedOwner!==true||!o||!Number.isSafeInteger(o.expiresMs))throw Error('verified_owner_required');
 return{verified:true,ownerId:owner.ownerId,epoch:owner.epoch,grantId:o.grantId,clientId:o.clientId,resource:o.resource,tokenExpiryMs:o.expiresMs,deadlineMs:Math.min(o.expiresMs,deadline),scopes:o.scopes}}
const hdr=x=>({'X-Job-Digest':x.job.digest,'X-Epoch':String(x.job.epoch),'X-Fence':String(x.fence)});
function same(r,x){return r.jobDigest===x.job.digest&&r.epoch===x.job.epoch&&r.fence===x.fence}
async function json(r,max=16*1024*1024){const n=Number(r.headers.get('content-length'));if(Number.isFinite(n)&&n>max)throw Error('large_response');const reader=r.body?.getReader();if(!reader)throw Error('empty_response');let bytes=0;const chunks=[];for(;;){const p=await reader.read();if(p.done)break;bytes+=p.value.length;if(bytes>max){await reader.cancel();throw Error('large_response')}chunks.push(p.value)}
 const buf=new Uint8Array(bytes);let i=0;for(const p of chunks){buf.set(p,i);i+=p.length}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf))}
async function exactBytes(response,size){const reader=response.body?.getReader();if(!reader)throw Error('private_output_empty');const out=new Uint8Array(size);let cursor=0;try{for(;;){const q=await reader.read();if(q.done)break;if(cursor+q.value.byteLength>size)throw Error('private_output_oversize');out.set(q.value,cursor);cursor+=q.value.byteLength}if(cursor!==size)throw Error('private_output_short');return out}catch(e){await reader.cancel().catch(()=>{});throw e}}
async function readQaOutput(response,e){
 if(!response.ok||response.headers.get('x-artifact-sha256')!==e.sha256||Number(response.headers.get('content-length'))!==e.bytes||e.bytes>4*1024*1024)throw Error('private_qa_output');
 const out=new Uint8Array(e.bytes),r=response.body?.getReader();if(!r)throw Error('empty_qa_output');let i=0;
 try{for(;;){const p=await r.read();if(p.done)break;if(i+p.value.byteLength>out.length)throw Error('large_qa_output');out.set(p.value,i);i+=p.value.byteLength;}if(i!==out.length||await hashBytes(out)!==e.sha256)throw Error('qa_output_hash');return out;}
 catch(e){await r.cancel().catch(()=>{});throw e;}
}
export class PrivateCurrentController{
 constructor(ctx,env,{attestGitSource,zernioFetch=fetch,voiceProvider}={}){this.ctx=ctx;this.env=env;this.attestGitSource=attestGitSource;this.zernioFetch=zernioFetch;this.voiceProvider=voiceProvider??createCurrentVoiceWorkerProvider(env)}
 store(a,scope){return createCanonicalD1Store({db:this.env.JOBS,bucket:this.env.ARTIFACTS,actor:a,scope,sourceRevision:this.env.KANTENT_CURRENT_RELEASE_SHA256,leaseMs:600000,orphanLimitBytes:Number(this.env.KANTENT_CURRENT_ORPHAN_LIMIT_BYTES??256*1024*1024)})}
 async active(){return this.ctx.storage.get('currentCanonicalTask')}
 async enqueue(owner,request){
  if(!currentEnabled(this.env))throw Error('current_unavailable');const scope=currentScope(request.name,request.args);if(!scope)throw Error('current_policy_unavailable');
  if(isOwnerPolicy(request.name))validateOwnerPolicyArgs(request.name,request.args);
  if(isCurrentVoice(request.name))validateCurrentVoiceArgs(request.name,request.args);
  if(isCurrentAnalytics(request.name))validateCurrentAnalyticsArgs(request.name,request.args);
  if(request.name==='record_zernio_publication'){validateCurrentZernioArgs(request.args);if(!H(this.env.KANTENT_ZERNIO_DESTINATIONS_SHA256))return{state:'blocked',reason:'verified_zernio_destination_map_not_configured'};}
  const admission=actor(owner,owner.oauth.deadlineMs),store=this.store(admission,scope),h=await store.current();
  if(!h)return{state:'blocked',reason:'private_current_snapshot_not_bootstrapped'};
  if(scope==='kantent.manage'&&request.expectedSourceDigest!==h.digest)return{state:'blocked',reason:'source_snapshot_changed',sourceDigest:h.digest};
  if(isCurrentAnalytics(request.name)&&request.args.observationSource==='provider')return{state:'blocked',reason:'verified_provider_analytics_unavailable'};
  const isPreview=request.name==='current-preview-v1',standalone=request.name===STANDALONE,prep=isPrivatePreparation(request.name),plan=request.name===PLAN;
  if((prep||request.name==='import_voice_artifacts')&&typeof this.attestGitSource!=='function')return{state:'blocked',reason:'private_preparation_source_attestation_unavailable'};
  const workBytes=h.manifest.entries.reduce((n,e)=>n+(e.deleted?0:e.bytes),0);
  const control=request.name==='ai_control',cycle=control?controlCycleAt(controlPolicy(request.args).intent):null;
  const deadline=Math.min(owner.oauth.expiresMs,control?controlCycleDeadline(cycle):Number.MAX_SAFE_INTEGER,Date.now()+(isPreview||standalone||prep||isCurrentVoice(request.name)?540000:Math.min(540000,175000+Math.ceil(workBytes/1048576)*1000)));
  let job,digest;
  if(plan){job=await batchPlanJobWeb({manifest:h.manifest,epoch:admission.epoch,request:request.args.request,selectionAtMs:request.args.selectionAtMs});digest=job.digest;}
  else if(standalone){job=await standaloneJobWeb({manifest:h.manifest,epoch:admission.epoch,project:request.args.project});digest=job.digest;}
  else if(isPreview){job=await currentPreviewJobWeb({manifest:h.manifest,epoch:admission.epoch,id:request.args.id,language:request.args.language});digest=job.digest;}
  else if(control){job=await controlJobWeb({manifest:h.manifest,epoch:admission.epoch,args:request.args,cycle});digest=job.digest;}
  else{
  const toolDigest=await lifecycleDigest({name:request.name,ownerId:admission.ownerId,payload:request.args});
  digest=await hashBytes(enc.encode(JSON.stringify({toolDigest,snapshotDigest:h.digest,sourceRevision:this.env.KANTENT_CURRENT_RELEASE_SHA256,epoch:admission.epoch})));
  job={ownerId:admission.ownerId,epoch:admission.epoch,name:request.name,args:request.args,snapshotDigest:h.digest,digest};
  }
  const busy=await this.active();if(busy)return busy.job.digest===digest||control&&busy.job.name==='ai_control'&&busy.job.args.command===job.args.command&&busy.job.ownerId===job.ownerId&&busy.job.epoch===job.epoch&&busy.job.snapshotDigest===job.snapshotDigest&&busy.actor.grantId===admission.grantId&&busy.scope===scope?{state:'running',jobDigest:busy.job.digest,sourceDigest:h.digest}:{state:'blocked',reason:'current_lane_busy'};
  const ref=await this.env.JOBS.prepare("SELECT 1 n FROM cloud_reference_preview_jobs WHERE owner=? AND status IN ('queued','verifying','staged','rendering')").bind(admission.ownerId).first();
  if(ref)return{state:'blocked',reason:'reference_lane_busy'};
  // Alarm before claim ensures interrupted admission cannot permanently hold an in-memory slot.
  await this.ctx.storage.setAlarm(Date.now()+1000);
  const task={job,admission,actor:{...admission,deadlineMs:deadline},scope,phase:'claiming',cursor:0,deadline};
  const reserved=await this.ctx.storage.transaction(async tx=>{if(await tx.get('currentCanonicalTask'))return false;await tx.put('currentCanonicalTask',task);return true});
  if(!reserved)return{state:'blocked',reason:'current_lane_busy'};
  await this.ctx.storage.setAlarm(Date.now()+1000);
  const claim=await store.claim(job);
  if(claim.state==='replay'){await this.ctx.storage.delete('currentCanonicalTask');return claim.result}
  if(claim.state!=='claimed'){await this.ctx.storage.delete('currentCanonicalTask');return claim}
  // A recovered alarm can promote the same already-admitted D1 fence.
  task.fence=claim.fence;task.phase='start';
  await this.ctx.storage.put('currentCanonicalTask',task);
  return{state:'queued',jobDigest:digest,sourceDigest:h.digest};
 }
 async enqueueStandalone(owner,args){return this.enqueue(owner,{name:STANDALONE,args:{project:args.project},expectedSourceDigest:args.expectedSourceDigest})}
 async enqueuePreview(owner,args){return this.enqueue(owner,{name:'current-preview-v1',args:{id:args.id,language:args.language},expectedSourceDigest:args.expectedSourceDigest})}
 async previewPart(owner,digest,role,index){if(!currentEnabled(this.env)||!H(digest))throw Error('current_unavailable');const a=actor(owner,owner.oauth.deadlineMs);return currentPreviewPart({store:this.store(a,'kantent.manage'),ownerId:a.ownerId,digest,role,index})}
 async status(owner,digest,scope){
  if(!currentEnabled(this.env)||!H(digest))throw Error('current_unavailable');const a=actor(owner,owner.oauth.deadlineMs);
  return this.store(a,scope).statusByDigest(digest);
 }
 async artifact(owner,digest,h){if(!currentEnabled(this.env)||!H(digest)||!H(h))throw Error('current_unavailable');const a=actor(owner,owner.oauth.deadlineMs);return this.store(a,'kantent.read').readArtifact(digest,h)}
 async stop(){if(this.ctx.container?.running)await this.ctx.container.destroy()}
 async cleanup(task,store){
  if(Number.isSafeInteger(task.fence))try{await store.release(task.job,task.fence)}catch{}
  try{if(task.phase!=='claiming')await this.stop()}finally{await this.ctx.storage.delete('currentCanonicalTask')}
 }
 async tick(){
  if(this.running){await this.ctx.storage.setAlarm(Date.now()+1000);return}
  this.running=true;try{await this.#tick()}finally{this.running=false}
 }
 async #tick(){
  const task=await this.active();if(!task)return;
  const ctx=this.ctx,container=ctx.container,store=this.store(task.actor,task.scope);
  await ctx.storage.setAlarm(Date.now()+(task.job.tag==='current-preview-v1'&&task.phase==='run'?3000:1000));
  try{
   if(!currentEnabled(this.env)||Date.now()>=task.deadline)throw Error('current_deadline');
   let status=await store.status(task.job);
   if(task.phase==='claiming'){
    if(status?.state==='committed'){await this.cleanup(task,store);return}
    if(status?.state!=='running'){
     if(Date.now()>=task.admission.deadlineMs){await this.cleanup(task,store);return}
     const claim=await this.store(task.admission,task.scope).claim(task.job);
     if(claim.state!=='claimed'){await this.cleanup(task,store);return}
     status={state:'running',fence:claim.fence};
    }
    task.fence=status.fence;task.phase='start';await ctx.storage.put('currentCanonicalTask',task);
   }
   if(status?.state==='committed'){await this.cleanup(task,store);return}
   if(status?.state!=='running'||status.fence!==task.fence)throw Error('stale_task');
   const snapshot=await store.current();if(!snapshot||snapshot.digest!==task.job.snapshotDigest)throw Error('stale_source');
   if(!task.workingSet){
    task.workingSet=await deriveWorkingSet({manifest:snapshot.manifest,job:task.job,readMeta:e=>store.readBlob(task.actor.ownerId,e.sha256,e.bytes)});
    if(task.phase!=='start'){task.phase='start';task.cursor=0;}
    await ctx.storage.put('currentCanonicalTask',task);
   }
   if(task.phase==='start'){
    await this.stop();container.start({enableInternet:false,env:{...(this.env.KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256?{KANTENT_REFERENCE_MANIFEST_SHA256:this.env.KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256}:{})}});
    await container.setInactivityTimeout(120000);task.phase='init';await ctx.storage.put('currentCanonicalTask',task);return;
   }
   if(!container.running)throw Error('container_restart');
   const fetcher=(url,options={})=>container.getTcpPort(8080).fetch('http://container/v1/current/'+url,{...options,signal:options.signal??AbortSignal.timeout(12000)});
   if(task.phase==='init'){
    let health;try{const r=await fetcher('health');if(!r.ok)return;health=await json(r,4096)}catch{return}
    if(health.ready!==true||health.sourceRevision!==this.env.KANTENT_CURRENT_RELEASE_SHA256)throw Error('current_release_mismatch');
    const r=await fetcher('init',{method:'POST',headers:{...hdr(task),'content-type':'application/json'},body:JSON.stringify({job:task.job,scope:task.scope,manifest:snapshot.manifest,workingSet:task.workingSet,deadlineMs:task.deadline,...(task.job.name==='ai_control'?{controlActor:task.actor}:task.job.tag===STANDALONE?{standaloneActor:task.actor}:{})})});
    if(!r.ok||!same(await json(r,4096),task))throw Error('private_init');
    task.phase='stage';await ctx.storage.put('currentCanonicalTask',task);return;
   }
   if(task.phase==='stage'){
    const working=await verifyWorkingSet({manifest:snapshot.manifest,job:task.job,workingSet:task.workingSet});
    const refs=[...new Map(working.filter(e=>!e.deleted).map(e=>[e.sha256,e])).values()];
    // Batch bounded by time and count; persist progress after each successful upload.
    const now=Date.now();let processed=0;
    for(let n=0;task.cursor<refs.length&&n<24&&processed<128&&Date.now()-now<3500;n++){
     const group=nextSmallPack(refs,task.cursor).slice(0,128-processed);
     if(group.length>1){
      const pack=await loadSmallPack(group,e=>store.readBlob(task.actor.ownerId,e.sha256,e.bytes));
      const r=await fetcher('blobs',{method:'POST',headers:{...hdr(task),'content-type':'application/json'},body:JSON.stringify(pack)});
      if(r.status!==204)throw Error('private_stage_pack');
      task.cursor+=group.length;processed+=group.length;await ctx.storage.put('currentCanonicalTask',task);continue;
     }
     const e=refs[task.cursor],bytes=await store.openBlob(task.actor.ownerId,e.sha256,e.bytes);
     const r=await fetcher('blob?sha256='+e.sha256,{method:'PUT',headers:{...hdr(task),'content-length':String(e.bytes)},body:bytes,signal:AbortSignal.timeout(Math.min(120000,Math.max(12000,Math.ceil(e.bytes/1048576)*1500)))});if(r.status!==204)throw Error('private_stage_input');
     task.cursor++;processed++;await ctx.storage.put('currentCanonicalTask',task);
    }
    if(task.cursor<refs.length)return;task.phase='run';await ctx.storage.put('currentCanonicalTask',task);
   }
   if(isCurrentVoice(task.job.name)&&task.voiceRuntime===undefined){
    task.voiceRuntime=task.job.name==='generate_voice'?await this.voiceProvider.prepare({task,snapshot,store}):{enabled:false};
    await ctx.storage.put('currentCanonicalTask',task);
   }
   if((task.job.name==='import_voice_artifacts'||task.voiceRuntime?.enabled===true)&&task.gitSourceProof===undefined){
    try{task.gitSourceProof=typeof this.attestGitSource==='function'?await this.attestGitSource({env:this.env,job:task.job,sourceRevision:this.env.KANTENT_CURRENT_RELEASE_SHA256,snapshotDigest:task.job.snapshotDigest,actor:task.actor}):null}catch{task.gitSourceProof=null}
    if(!task.gitSourceProof&&task.voiceRuntime?.enabled===true)task.voiceRuntime={enabled:false};
    await ctx.storage.put('currentCanonicalTask',task);
   }
   if((task.job.tag==='current-preview-v1'||isPrivatePreparation(task.job.name))&&task.gitSourceProof===undefined){
    task.gitSourceProof=typeof this.attestGitSource==='function'?await this.attestGitSource({env:this.env,job:task.job,sourceRevision:this.env.KANTENT_CURRENT_RELEASE_SHA256,snapshotDigest:task.job.snapshotDigest,actor:task.actor}):null;
    await ctx.storage.put('currentCanonicalTask',task);
   }
   if(task.job.name==='record_zernio_publication'&&task.zernioReadback?.identity?.fence!==task.fence){
    const guard=async identity=>{
     if(identity.ownerId!==task.actor.ownerId||identity.epoch!==task.actor.epoch||identity.jobDigest!==task.job.digest||identity.fence!==task.fence||identity.scope!==task.scope||
      identity.snapshotDigest!==task.job.snapshotDigest||identity.sourceRevision!==this.env.KANTENT_CURRENT_RELEASE_SHA256||Date.now()>=task.deadline)return false;
     const active=await store.status(task.job),current=await store.current();
     return active?.state==='running'&&active.fence===task.fence&&current?.digest===task.job.snapshotDigest;
    };
    task.zernioReadback=await prepareCurrentZernioReadback({job:task.job,manifest:snapshot.manifest,fence:task.fence,loadBlob:(owner,h,n)=>store.readBlob(owner,h,n),
     guard,destinationsSha256:this.env.KANTENT_ZERNIO_DESTINATIONS_SHA256,env:this.env,fetcher:this.zernioFetch,loadConnectedHandoff:q=>loadConnectedPublicationHandoff(this.env,q)});
    await ctx.storage.put('currentCanonicalTask',task);
   }
   const result=await fetcher('run',{method:'POST',headers:{...hdr(task),'content-type':'application/json'},...(task.job.name==='record_zernio_publication'?{body:JSON.stringify({zernioReadback:task.zernioReadback})}:isCurrentVoice(task.job.name)?{body:JSON.stringify({gitSourceProof:task.gitSourceProof??null,voiceRuntime:{enabled:task.voiceRuntime?.enabled===true,...(task.voiceRuntime?.enabled===true?{cacheProof:task.voiceRuntime.cacheProof,transport:task.voiceRuntime.transport??"openrouter"}:{})}})}:task.job.tag==='current-preview-v1'||isPrivatePreparation(task.job.name)?{body:JSON.stringify({gitSourceProof:task.gitSourceProof??null})}:{})});
   if(![200,202].includes(result.status))throw Error('private_run');const state=await json(result,4096);if(!same(state,task))throw Error('private_fence');
   if(state.state==='running'){
    if(task.job.name==='generate_voice'&&task.voiceRuntime?.enabled===true){
     const p=await fetcher('provider-step',{headers:hdr(task)});if(!p.ok)throw Error('private_voice_step');
     const pending=await json(p,65536);
     if(pending.state==='pending'){
      const step=pending.step?.stepDigest,ref=pending.request,def=VOICE_METHODS[ref?.method];
      if(!H(step)||!def||!H(ref.bodySha256)||!Number.isSafeInteger(ref.bytes)||ref.bytes<1||ref.bytes>def.requestMax)throw Error('private_voice_step');
      try{
       const req=await fetcher('provider-request?stepDigest='+step,{headers:hdr(task),signal:AbortSignal.timeout(Math.max(1000,Math.min(30000,task.deadline-Date.now())))});
       if(!req.ok||req.headers.get('x-artifact-sha256')!==ref.bodySha256||Number(req.headers.get('content-length'))!==ref.bytes)throw Error('private_voice_request');
       const raw=await exactBytes(req,ref.bytes);if(await hashBytes(raw)!==ref.bodySha256)throw Error('private_voice_request_sha');
       const result=await this.voiceProvider.dispatch({task,snapshot,store,pending,raw});
       if(result?.state!=='ready')throw Error('private_voice_provider_hold');
       const delivered=await fetcher('provider-receipt?stepDigest='+step,{method:'POST',headers:{...hdr(task),'x-receipt-sha256':result.receiptSha256,'x-artifact-sha256':result.responseSha256,'content-length':String(result.responseBytes),'content-type':result.contentType},body:result.response.body,signal:AbortSignal.timeout(Math.max(1000,Math.min(120000,task.deadline-Date.now())))});
       if(!delivered.ok||(await json(delivered,4096)).accepted!==true)throw Error('private_voice_delivery');
      }catch{const refused=await fetcher('provider-refuse?stepDigest='+step,{method:'POST',headers:hdr(task)});if(!refused.ok)throw Error('private_voice_refuse');}
     }else if(pending.state!=='none')throw Error('private_voice_step_state');
    }
    return;
   }if(state.state!=='complete')throw Error('private_result');
   const r=await fetcher('result',{headers:hdr(task)});if(!r.ok)throw Error('private_result');const out=await json(r);
   if(task.job.tag===PLAN){
    if(out.state!=='verified'||out.sourceDigest!==task.job.snapshotDigest||out.jobDigest!==task.job.digest)throw Error('private_plan_receipt');
    checkedPlan(out.value,task.job);await store.finishRead(task.job,task.fence,out);
   }else if(task.job.tag==='current-preview-v1'||task.job.tag===STANDALONE){
    await saveCurrentPreview({job:task.job,fence:task.fence,result:out,store,fetchOutput:(_role,ref)=>fetcher('output?sha256='+ref.sha256,{headers:hdr(task),signal:AbortSignal.timeout(Math.max(1000,Math.min(240000,task.deadline-Date.now())))})});
   }else if(isCurrentAnalytics(task.job.name)&&out.state==='verified'){
    analyticsBlockedReceipt(task.job,out);await store.finishRead(task.job,task.fence,out);
   }else if(task.scope==='kantent.read'){
    if(out.state!=='verified'||out.jobDigest!==task.job.digest||out.sourceDigest!==task.job.snapshotDigest)throw Error('private_read_receipt');
    if(task.job.name==='ai_control')controlResultContract(out.value,task.job);
    const refs=readArtifacts(task.job.name,out.artifacts??[]);
    for(const e of new Map(refs.filter(x=>x.origin==='derived').map(x=>[x.sha256,x])).values()){
     const response=await fetcher('output?sha256='+e.sha256,{headers:hdr(task)});
     await store.putReadArtifact(task.job,task.fence,e,await readQaOutput(response,e));
    }
    await store.finishRead(task.job,task.fence,out)
   }
   else{
    const next=await verifiedSnapshotWeb(out.next),q=out.receipt,prep=isPrivatePreparation(task.job.name),voice=isCurrentVoice(task.job.name),streamed=prep||voice,maxDelta=voice?512*1024*1024:prep?256*1024*1024:32*1024*1024,maxObject=voice?512*1024*1024:prep?256*1024*1024:16*1024*1024;
    if(out.state!=='prepared'||!q||q.ownerId!==task.actor.ownerId||q.epoch!==task.job.epoch||q.jobDigest!==task.job.digest||q.snapshotDigest!==task.job.snapshotDigest||
      q.sourceRevision!==this.env.KANTENT_CURRENT_RELEASE_SHA256||q.nextDigest!==next.digest||next.value.ownerId!==task.actor.ownerId||next.value.sourceRevision!==q.sourceRevision||
      !Array.isArray(q.delta)||q.delta.length>1000||new Set(q.delta.map(e=>e.path)).size!==q.delta.length||
      q.delta.some(e=>!dataPath(e.path)||!e.deleted&&(!H(e.sha256)||!Number.isSafeInteger(e.bytes)||e.bytes<0||e.bytes>maxObject))||
      q.delta.filter(e=>!e.deleted).length >(streamed?1000:32)||q.delta.reduce((n,e)=>n+(e.deleted?0:e.bytes),0)>maxDelta)throw Error('private_delta');
    if(isCurrentAnalytics(task.job.name))analyticsDeltaContract({job:task.job,manifest:snapshot.manifest,out});
    if(task.job.name==='record_zernio_publication'){
     const folder=task.zernioReadback?.folder,allowed=new Set([...['status','episode','publications'].map(x=>folder+'/'+x+'.json'),'content/feedback/publications.json']);
     if(!folder||q.delta.some(e=>e.deleted||!allowed.has(e.path))||out.value?.publicationDispatched!==false||out.value?.providerEvidence!=='worker-verified-existing-GET')throw Error('private_zernio_effect');
    }
    if(task.job.name==='ai_control'){if(q.controlCycle!==task.job.controlCycle)throw Error('control_receipt_cycle');controlResultContract(out.value,task.job);controlDeltaContract(snapshot.manifest,q.delta);}
    if(voice){const voiceScope=await currentVoiceScopeWeb({job:task.job,snapshot,store});if(q.delta.some(x=>x.path===voiceScope.profile)&&(task.voiceRuntime?.profile?.status!=='pending-owner-approval'||task.voiceRuntime.profile.sampleEpisodeId!==voiceScope.id))throw Error('private_voice_profile_effect');verifyVoiceOperationDelta({job:task.job,scope:voiceScope,snapshot:snapshot.manifest,next:next.value,out,freshEnabled:task.voiceRuntime?.enabled===true});}
    const overlay=new Map(snapshot.manifest.entries.map(e=>[e.path,e]));for(const row of q.delta){const {previous,...entry}=row;overlay.set(entry.path,entry)}
    if((await verifiedSnapshotWeb({...snapshot.manifest,entries:[...overlay.values()]})).digest!==next.digest)throw Error('private_delta_manifest');
    for(const e of out.receipt.delta){if(e.deleted)continue;const response=await fetcher('output?sha256='+e.sha256,{headers:hdr(task)});
     if(!response.ok||response.headers.get('x-artifact-sha256')!==e.sha256||Number(response.headers.get('content-length'))!==e.bytes||e.bytes>maxObject)throw Error('private_output');
     if(streamed)await store.putJobStream(task.job,task.fence,{ownerId:task.actor.ownerId,sha256:e.sha256,bytes:e.bytes,stream:response.body});
     else{const b=await exactBytes(response,e.bytes);if(await hashBytes(b)!==e.sha256)throw Error('private_output_hash');await store.putJobBlob(task.job,task.fence,{ownerId:task.actor.ownerId,sha256:e.sha256,bytes:b});}}
    await store.commit(task.job,task.fence,out);
   }
   await this.cleanup(task,store);
  }catch{
   // A killed container/transport is recoverable once its previous fence is released;
   // never retry a committed result, never extend the original grant/job deadline.
   if(task.phase==='claiming'){await this.cleanup(task,store);return}
   const known=await store.status(task.job).catch(()=>null);
   if(known?.state!=='committed'&&Date.now()+10000<task.deadline){
    await store.release(task.job,task.fence).catch(()=>{});await this.stop().catch(()=>{});
    const retry=await store.claim(task.job).catch(()=>null);
    if(retry?.state==='claimed'){task.fence=retry.fence;task.phase='start';task.cursor=0;await ctx.storage.put('currentCanonicalTask',task);return}
   }
   await this.cleanup(task,store)
  }
 }
}
