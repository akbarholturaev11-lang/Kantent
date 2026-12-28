// Operator-pinned asynchronous bootstrap on the SAME owner DO. No Container
// start, new scheduler, public endpoint, caller path, or per-batch owner action.
import {createArchiveImporter} from './canonical-archive-import.mjs';
import {createCanonicalD1Store} from './canonical-d1-store.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),G=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const KEY='currentCanonicalImportTask';
function config(env){
 if(!H(env.KANTENT_CURRENT_IMPORT_SHA256)||!H(env.KANTENT_CURRENT_RELEASE_SHA256)||!H(env.KANTENT_CURRENT_IMPORT_SHARED_ASSETS_SHA256)||
  !['primary','uzbek','growth-ci'].includes(env.KANTENT_CURRENT_IMPORT_TREE)||!G(env.KANTENT_CURRENT_IMPORT_SOURCE_REVISION))throw Error('current_import_unavailable');
 const locales=JSON.parse(env.KANTENT_CURRENT_IMPORT_LOCALES_JSON??'[]'),episodeIds=JSON.parse(env.KANTENT_CURRENT_IMPORT_EPISODE_IDS_JSON??'[]');
 if(!Array.isArray(locales)||!locales.length||new Set(locales).size!==locales.length||locales.some(x=>!['ru-RU','tg-TJ','uz-UZ'].includes(x))||
 !Array.isArray(episodeIds)||episodeIds.length>50000||episodeIds.some(x=>typeof x!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x)))throw Error('current_import_selection');
 const archiveKeyId=env.KANTENT_CURRENT_IMPORT_SOURCE_MANIFEST_ID,workingSet=env.KANTENT_CURRENT_IMPORT_WORKING_SET,supplements=JSON.parse(env.KANTENT_CURRENT_IMPORT_SUPPLEMENTS_JSON??'[]');
 if(archiveKeyId!==undefined&&!H(archiveKeyId)||workingSet!==undefined&&workingSet!=='active-archive'||!Array.isArray(supplements)||supplements.length>2||supplements.length&&!workingSet)throw Error('current_import_selection');
 return{archiveSha:env.KANTENT_CURRENT_IMPORT_SHA256,...(archiveKeyId?{archiveKeyId}:{}),selection:{...(workingSet?{workingSet,supplements}:{}),tree:env.KANTENT_CURRENT_IMPORT_TREE,sourceRevision:env.KANTENT_CURRENT_IMPORT_SOURCE_REVISION,locales,episodeIds,sharedAssetsManifestSha256:env.KANTENT_CURRENT_IMPORT_SHARED_ASSETS_SHA256}};
}
export const bootstrapEnabled=env=>{try{config(env);return env.KANTENT_CURRENT_STAGE==='1'}catch{return false}};
const actor=(owner,deadline)=>{
 const o=owner?.oauth;if(owner?.verifiedOwner!==true||!o?.scopes?.includes('kantent.manage')||!Number.isSafeInteger(o.expiresMs)||!Number.isSafeInteger(deadline))throw Error('import_owner');
 return{verified:true,ownerId:owner.ownerId,epoch:owner.epoch,grantId:o.grantId,clientId:o.clientId,resource:o.resource,tokenExpiryMs:o.expiresMs,deadlineMs:Math.min(o.expiresMs,deadline),scopes:o.scopes};
};
const visible=x=>({state:x.state,cursor:x.cursor,objects:x.objects,selectedPaths:x.selectedPaths,snapshotDigest:x.snapshotDigest,archiveRetained:true});
export class CurrentBootstrapController{
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.archiveMemo={}}
 async active(){return this.ctx.storage.get(KEY)}
 importer(a){return createArchiveImporter({db:this.env.JOBS,bucket:this.env.ARTIFACTS,actor:a,sourceRevision:this.env.KANTENT_CURRENT_RELEASE_SHA256,memo:this.archiveMemo})}
 store(a){return createCanonicalD1Store({db:this.env.JOBS,bucket:this.env.ARTIFACTS,actor:a,scope:'kantent.manage',sourceRevision:this.env.KANTENT_CURRENT_RELEASE_SHA256})}
 async enqueue(owner){
  if(!bootstrapEnabled(this.env))throw Error('import_unavailable');
  const c=config(this.env),admission=actor(owner,owner.oauth.deadlineMs);
  // Initial D1/import authorization is inside the original request deadline.
  const current=await this.store(admission).current();if(current)return{state:'current-ready',snapshotDigest:current.digest,archiveRetained:true};
  const busy=await this.active();
  if(busy){
   // Do not disclose an old owner's/epoch's progress after revocation.
   if(busy.actor.ownerId!==admission.ownerId||busy.actor.epoch!==admission.epoch)throw Error('stale_import');
   return visible(busy.progress);
  }
  const ref=await this.env.JOBS.prepare("SELECT 1 n FROM cloud_reference_preview_jobs WHERE owner=? AND status IN ('queued','verifying','staged','rendering')").bind(admission.ownerId).first();
  if(ref)return{state:'blocked',reason:'reference_lane_busy'};
  await this.ctx.storage.setAlarm(Date.now()+100);
  const progress=await this.importer(admission).begin(c);
  // The pilot fixed ten-minute deadline is insufficient for a multi-thousand-object import.
  // This accepted job is finite, cost-bounded and still rechecks the same live owner grant every batch.
  const budget=Math.max(600000,Math.min(3600000,300000+progress.objects*750));
  const deadline=Math.min(admission.tokenExpiryMs,Date.now()+budget);
  await this.ctx.storage.put(KEY,{actor:{...admission,deadlineMs:deadline},deadline,config:c,progress,sourceRevision:this.env.KANTENT_CURRENT_RELEASE_SHA256});
  return visible(progress);
 }
 async tick(){
  if(this.running){await this.ctx.storage.setAlarm(Date.now()+1000);return}
  this.running=true;
  try{
   const task=await this.active();if(!task)return;
   await this.ctx.storage.setAlarm(Date.now()+1000); // recovery watchdog before I/O
   try{
    if(Date.now()>=task.deadline||!bootstrapEnabled(this.env)||task.sourceRevision!==this.env.KANTENT_CURRENT_RELEASE_SHA256||JSON.stringify(task.config)!==JSON.stringify(config(this.env)))throw Error('import_stale');
    const importer=this.importer(task.actor),p=await importer.verifyBatch(task.config,{maxObjects:32});
    task.progress={...task.progress,...p};await this.ctx.storage.put(KEY,task);
    if(p.state==='verified'||p.state==='seeded'){
     await importer.finish(task.config);await this.ctx.storage.delete(KEY);
    }
   }catch{
    // Verified R2 membership/cursor remains durable and resumable. No head
    // changes on incomplete import; subsequent authorized bootstrap resumes.
    await this.ctx.storage.delete(KEY);
   }
  }finally{this.running=false}
 }
}
