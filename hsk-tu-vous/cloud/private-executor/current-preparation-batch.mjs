// One existing private DO/container, durable parent checkpoint and original
// child jobs. Never re-render a committed child or widen the owner grant.
import {hashBytes} from './canonical-snapshot-contract.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {PLAN,batchPlanJobWeb,batchRequest,batchDigest,checkedPlan,needsPreparationBatch} from './current-preparation-plan-contract.mjs';
const ACTIVE='currentPreparationBatch',receiptKey=d=>'currentPreparationReceipt:'+d,resumeKey=d=>'currentPreparationResume:'+d;
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),enc=new TextEncoder();
const fail=e=>{throw Error(e)};
function actor(owner,deadline){
 const o=owner?.oauth;if(owner?.verifiedOwner!==true||!o?.scopes?.includes('kantent.manage')||!Number.isSafeInteger(o.expiresMs)||!Number.isSafeInteger(owner.epoch)||!Number.isSafeInteger(deadline))fail('batch_owner');
 return{verified:true,ownerId:owner.ownerId,epoch:owner.epoch,grantId:o.grantId,clientId:o.clientId,resource:o.resource,tokenExpiryMs:o.expiresMs,deadlineMs:Math.min(deadline,o.expiresMs),scopes:o.scopes};
}
function freshOwner(t,now){return{verifiedOwner:true,ownerId:t.actor.ownerId,epoch:t.actor.epoch,oauth:{grantId:t.actor.grantId,clientId:t.actor.clientId,resource:t.actor.resource,expiresMs:t.actor.tokenExpiryMs,deadlineMs:Math.min(t.actor.tokenExpiryMs,now+10000),scopes:t.actor.scopes}}}
const summary=t=>({tag:'current-preparation-batch-v1',digest:t.digest,jobDigest:t.digest,state:t.state,sourceDigest:t.sourceDigest,initialSourceDigest:t.initialSourceDigest,selectionAtMs:t.selectionAtMs,operation:t.request.name,phase:t.phase,completed:t.index,total:t.steps?.length??null,notes:t.notes??[],steps:t.checkpoints??[],...(t.reason?{reason:t.reason}:{}),publicationAuthorized:false});
async function requestHash(a,request,revision){return hashBytes(enc.encode(JSON.stringify({ownerId:a.ownerId,epoch:a.epoch,request,revision})))}
async function childDigest(t,step){const toolDigest=await lifecycleDigest({name:step.name,ownerId:t.actor.ownerId,payload:step.args});return hashBytes(enc.encode(JSON.stringify({toolDigest,snapshotDigest:t.sourceDigest,sourceRevision:t.sourceRevision,epoch:t.actor.epoch})))}

export class CurrentPreparationBatch{
 constructor(ctx,env,current,{clock=()=>Date.now()}={}){this.ctx=ctx;this.env=env;this.current=current;this.clock=clock}
 active(){return this.ctx.storage.get(ACTIVE)}
 store(a){return this.current.store(a,'kantent.manage')}
 verifyReceipt(t,result,child,head){const r=result?.receipt;return result?.state==='committed'&&r?.ownerId===t.actor.ownerId&&r.epoch===t.actor.epoch&&r.sourceRevision===t.sourceRevision&&r.jobDigest===child.digest&&r.snapshotDigest===child.previous&&H(r.nextDigest)&&head?.digest===r.nextDigest;}
 async enqueue(owner,input){
  if(!needsPreparationBatch(input.name,input.args))fail('batch_not_required');
  const a=actor(owner,owner.oauth.deadlineMs),request=batchRequest(input.name,input.args),now=this.clock(),revision=this.env.KANTENT_CURRENT_RELEASE_SHA256;
  const current=await this.store(a).current();if(!current)return{state:'blocked',reason:'private_current_snapshot_not_bootstrapped'};
  const key=await requestHash(a,request,revision);
  const active=await this.active();if(active){if(active.requestHash===key&&active.actor.ownerId===a.ownerId&&active.actor.epoch===a.epoch)return summary(active);return{state:'blocked',reason:'preparation_batch_active'}}
  if(input.expectedSourceDigest!==current.digest)return{state:'blocked',reason:'source_snapshot_changed',sourceDigest:current.digest};
  if(await this.current.active())return{state:'blocked',reason:'current_lane_busy'};
  const ref=await this.env.JOBS.prepare("SELECT 1 n FROM cloud_reference_preview_jobs WHERE owner=? AND status IN ('queued','verifying','staged','rendering')").bind(a.ownerId).first();if(ref)return{state:'blocked',reason:'reference_lane_busy'};
  if(a.tokenExpiryMs-now<30000)return{state:'blocked',reason:'batch_grant_refresh_required'};
  let task;const pausedDigest=await this.ctx.storage.get(resumeKey(key));
  if(pausedDigest){
    const paused=await this.ctx.storage.get(receiptKey(pausedDigest));
    if(paused?.state==='paused'&&paused.sourceRevision===revision&&paused.actor.ownerId===a.ownerId&&paused.actor.epoch===a.epoch){
      // Resume only from explicit same owner command and same actual grant/client.
      // A different grant cannot silently take over existing D1 child claims.
      if(paused.actor.grantId!==a.grantId||paused.actor.clientId!==a.clientId||paused.actor.resource!==a.resource)return{state:'blocked',reason:'batch_original_grant_required',digest:paused.digest};
      if(paused.sourceDigest!==current.digest){
       // A child may have committed immediately before the parent token expired
       // or the DO restarted. Recover its exact receipt before re-admitting.
       const saved=paused.child?await this.store(a).statusByDigest(paused.child.digest):null;
       if(!paused.child||!this.verifyReceipt(paused,saved,paused.child,current))return{state:'blocked',reason:'batch_source_changed',digest:paused.digest,sourceDigest:current.digest};
      }
      task={...paused,actor:{...a,deadlineMs:a.tokenExpiryMs},state:'running',reason:null};
    }
  }
  if(!task){
    const digest=await batchDigest({request,ownerId:a.ownerId,epoch:a.epoch,sourceDigest:current.digest,sourceRevision:revision,selectionAtMs:now});
    task={digest,requestHash:key,request,actor:{...a,deadlineMs:a.tokenExpiryMs},sourceRevision:revision,initialSourceDigest:current.digest,sourceDigest:current.digest,selectionAtMs:now,state:'running',phase:'plan',index:0,steps:null,notes:[],checkpoints:[],child:null};
  }
  await this.ctx.storage.setAlarm(now+1000);
  const reserved=await this.ctx.storage.transaction(async tx=>{if(await tx.get(ACTIVE))return false;await tx.put(ACTIVE,task);return true});
  if(!reserved)return{state:'blocked',reason:'preparation_batch_active'};
  await this.ctx.storage.setAlarm(now+1000);return summary(task);
 }
 async status(owner,digest){
  if(!H(digest))fail('batch_digest');const current=await this.active(),t=current?.digest===digest?current:await this.ctx.storage.get(receiptKey(digest));if(!t)return null;
  if(!owner?.oauth?.scopes?.includes('kantent.manage'))return{state:'blocked',reason:'manage_required_for_draft_receipt'};
  const a=actor(owner,owner.oauth.deadlineMs);if(a.ownerId!==t.actor.ownerId||a.epoch!==t.actor.epoch||!await this.store(a).current())fail('batch_stale_owner');
  return summary(t);
 }
 async save(t){await this.ctx.storage.put(ACTIVE,t)}
 async close(t,state,reason){
  t.state=state;t.reason=reason??null;
  await this.ctx.storage.transaction(async tx=>{
   if((await tx.get(ACTIVE))?.digest!==t.digest)fail('batch_stale');
   await tx.put(receiptKey(t.digest),t);if(state==='paused')await tx.put(resumeKey(t.requestHash),t.digest);else await tx.delete(resumeKey(t.requestHash));
   await tx.delete(ACTIVE);
  });
 }
 async tick(){
  if(this.running){await this.ctx.storage.setAlarm(this.clock()+1000);return}
  this.running=true;
  try{
   const t=await this.active();if(!t)return;
   const now=this.clock();await this.ctx.storage.setAlarm(now+1000);
   if(await this.current.active())return;
   if(t.sourceRevision!==this.env.KANTENT_CURRENT_RELEASE_SHA256||now+10000>=t.actor.tokenExpiryMs){await this.close(t,'paused','batch_grant_or_release_refresh_required');return}
   const store=this.store(t.actor),head=await store.current();
   if(!head){await this.close(t,'paused','batch_owner_source_unavailable');return}
   const plan=t.phase==='plan';
   if(!plan&&t.index>=t.steps.length){
    if(head.digest!==t.sourceDigest){await this.close(t,'paused','batch_source_changed');return}
    const complete=t.checkpoints.every(x=>['ready-for-review','already-published'].includes(x.state))&&t.notes.every(n=>n.stage==='selected');
    await this.close(t,complete?'committed':'partial',complete?null:'one_or_more_original_preflights_or_children_require_action');return;
   }
   if(!t.child){
    if(head.digest!==t.sourceDigest){await this.close(t,'paused','batch_source_changed');return}
    if(plan){
      const j=await batchPlanJobWeb({manifest:head.manifest,epoch:t.actor.epoch,request:t.request,selectionAtMs:t.selectionAtMs});
      t.child={digest:j.digest,previous:t.sourceDigest,planJob:j,request:{name:PLAN,args:{request:t.request,selectionAtMs:t.selectionAtMs},expectedSourceDigest:t.sourceDigest}};
    }else{
      const step=t.steps[t.index];t.child={digest:await childDigest(t,step),previous:t.sourceDigest,request:{name:step.name,args:step.args,expectedSourceDigest:t.sourceDigest}};
    }
    // Persist deterministic child intent BEFORE enqueue; no lost consent or
    // duplicate stage if the DO is restarted after child CAS but before ack.
    await this.save(t);
   }
   const child=t.child,result=await store.statusByDigest(child.digest);
   if(result?.state==='committed'){
    if(!this.verifyReceipt(t,result,child,head)){await this.close(t,'paused','batch_child_receipt_mismatch');return}
    t.sourceDigest=result.receipt.nextDigest;
    if(plan){const p=checkedPlan(result.value,child.planJob);if(t.sourceDigest!==child.previous)fail('batch_plan_mutated_source');t.steps=p.steps;t.notes=p.notes;t.phase='children';}
    else{
     const value=result.value,language=child.request.args.language,variant=value?.variants?.[language]??value;
     // A committed partial/blocked native result is a checkpoint, not a
     // successful rendered package. Continue independent locales/formats.
     const stage=variant?.status?.stage==='externally-verified-published'?'already-published':variant?.stage??variant?.status?.stage??'partial';
     t.checkpoints.push({index:t.index,name:child.request.name,args:child.request.args,digest:child.digest,state:stage,sourceDigest:t.sourceDigest,publicationAuthorized:false});t.index++;
    }
    t.child=null;await this.save(t);return;
   }
   if(head.digest!==child.previous){await this.close(t,'paused','batch_source_changed');return}
   if(result?.state==='released'){
    if(plan){await this.close(t,'paused','batch_plan_failed');return}
    t.checkpoints.push({index:t.index,name:child.request.name,args:child.request.args,digest:child.digest,state:'failed',sourceDigest:t.sourceDigest,publicationAuthorized:false});t.index++;t.child=null;await this.save(t);return;
   }
   // Running without a live controller is an interrupted admission; invoking
   // the same deterministic digest is harmless (D1 active lease / attempt CAS).
   const queued=await this.current.enqueue(freshOwner(t,now),child.request);
   if(queued?.state==='blocked'&&queued.reason==='stale-or-active-private-snapshot')return;
   if(queued?.state==='blocked'&&queued.reason==='current_lane_busy')return;
   if(queued?.state==='blocked'){await this.close(t,'paused',queued.reason);return}
   if(queued?.jobDigest&&queued.jobDigest!==child.digest)fail('batch_child_digest');
  }catch{
   const t=await this.active();if(t)await this.close(t,'paused','batch_checkpoint_recovery_required');
  }finally{this.running=false}
 }
}
