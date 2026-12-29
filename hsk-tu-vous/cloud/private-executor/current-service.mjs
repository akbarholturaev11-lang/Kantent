import {ownerExactNames,exactPrivateActor,exactPrivateEnvelope,prepareOwnerNativeSlot} from './owner-exact-private-wire.mjs';
import {isCurrentVoice} from "./current-voice-operation-contract.mjs";
import {createPrivateWhisperRuntimeVerifier} from "./voice-whisper-runtime-proof.mjs";
import {createReadStream} from 'node:fs';
import {Readable} from 'node:stream';
import {writeVerifiedFile} from './verified-file.mjs';
import {checkedByteStream} from './verified-stream.mjs';
// Same private port as reference preview, mounted only within the trusted
// Container listener. No caller-provided code/path or external bearer.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {STANDALONE} from './standalone-project-contract.mjs';
import {standaloneJobWeb} from './standalone-preview-job.mjs';
import {runStandalonePreviewTask} from './standalone-preview-task.mjs';
import {verifyWorkingSet,validateDerivedWorkingSet} from './current-working-set.mjs';
import {decodeSmallPack} from './current-small-pack.mjs';
import {PLAN,batchPlanJobWeb} from './current-preparation-plan-contract.mjs';
import {runPreparationPlan} from './current-preparation-plan.mjs';
import {isPrivatePreparation} from '../../scripts/cloud-preparation-names.mjs';
import {runCurrentPreviewTask,currentPreviewJob} from './current-preview-task.mjs';
import {prepareCanonicalTask,canonicalJob,canonicalAvailability,verifiedSnapshot} from './canonical-workspace.mjs';
import {controlPolicy} from './canonical-control-policy.mjs';
import {verifyControlJob,controlCycleDeadline} from './canonical-control-job.mjs';
import {prepareAuthorizedControlTask} from './canonical-owner-control.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
const cap=new Map(canonicalAvailability().map(x=>[x.name,x]));
const reply=(o,status=200)=>Response.json(o,{status,headers:{'cache-control':'no-store'}});
async function bounded(req,max){
 const r=req.body?.getReader();if(!r)throw Error('missing-body');const chunks=[];let n=0;
 try{for(;;){const p=await r.read();if(p.done)break;n+=p.value.byteLength;if(n>max)throw Error('large-body');chunks.push(p.value)}return Buffer.concat(chunks,n)}
 catch(e){await r.cancel().catch(()=>{});throw e}
}
export function createCurrentHandler({release,root=os.tmpdir(),clock=()=>Date.now()}){
 if(typeof release!=='function')throw Error('release-unverified');
 let slot=null,locked=false,build;
 const proof=()=>build??=(Promise.resolve().then(release));
 const context=req=>{
  const digest=req.headers.get('x-job-digest'),epoch=Number(req.headers.get('x-epoch')),fence=Number(req.headers.get('x-fence'));
  if(!H(digest)||!Number.isSafeInteger(epoch)||epoch<0||!Number.isSafeInteger(fence)||fence<1)throw Error('invalid-fence');
  return{digest,epoch,fence};
 };
 const same=(s,c)=>s?.job.digest===c.digest&&s.job.epoch===c.epoch&&s.fence===c.fence;
 const status=()=>({state:slot.state,jobDigest:slot.job.digest,epoch:slot.job.epoch,fence:slot.fence});
 async function runControl(s,b){
  const a=s.controlActor,j=s.job;
  // The private DO, after D1 owner/grant/fence verification, forwards only
  // server-bound identity metadata, never the OAuth bearer or public args.
  const expected={ownerId:j.ownerId,epoch:j.epoch,grantId:a.grantId,clientId:a.clientId,resource:a.resource,
   tokenExpiryMs:a.tokenExpiryMs,deadlineMs:a.deadlineMs,jobDigest:j.digest,snapshotDigest:j.snapshotDigest,sourceRevision:b.sourceRevision,
   fence:s.fence,scope:s.scope,commandDigest:sha(JSON.stringify([j.digest,j.args.command]))};
  const authorize=async q=>{
   if(clock()>=s.until||slot!==s||s.state!=='running'||Object.keys(q).length!==Object.keys(expected).length||Object.entries(expected).some(([k,v])=>q[k]!==v))throw Error('private_control_proof');
   return {...expected,verified:true,scopes:[s.scope],sourceVersionVerified:s.scope==='kantent.manage'};
  };
  return prepareAuthorizedControlTask({job:j,manifest:s.manifest,release:b,actor:a,fence:s.fence,authorize,scratch:s.dir,
   loadBlob:async(_owner,h)=>createReadStream(path.join(s.input,h)),
   storeBlob:async q=>{
    if(q.ownerId!==expected.ownerId||q.jobDigest!==expected.jobDigest||q.epoch!==expected.epoch||q.fence!==expected.fence||sha(q.bytes)!==q.sha256)throw Error('private_control_blob');
    await writeVerifiedFile({file:path.join(s.output,q.sha256),source:q.bytes,bytes:q.bytes.length,sha256:q.sha256,replace:true});
    return {ownerId:q.ownerId,jobDigest:q.jobDigest,epoch:q.epoch,fence:q.fence,sha256:q.sha256,bytes:q.bytes.length};
   }});
 }
 function validStandaloneActor(a,j,until,scope){
  if(!a||a.verified!==true||a.ownerId!==j.ownerId||a.epoch!==j.epoch||typeof a.grantId!=='string'||typeof a.clientId!=='string'||a.resource!=='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp'||scope!=='kantent.manage'||!Array.isArray(a.scopes)||!a.scopes.includes(scope)||!Number.isSafeInteger(a.tokenExpiryMs)||a.tokenExpiryMs<until||a.deadlineMs!==until||clock()>=until)throw Error('private_standalone_actor');
 }
 async function runStandalone(s,b){
  const a=s.standaloneActor,j=s.job;validStandaloneActor(a,j,s.until,s.scope);
  const expected={ownerId:j.ownerId,epoch:j.epoch,grantId:a.grantId,clientId:a.clientId,resource:a.resource,tokenExpiryMs:a.tokenExpiryMs,jobDigest:j.digest,snapshotDigest:j.snapshotDigest,sourceRevision:b.sourceRevision,fence:s.fence,deadlineMs:s.until};
  // Same trusted DO channel as existing owner-control. D1 validated this
  // server-derived actor and exact active fence before forwarding it; the
  // private container receives no bearer and exposes no public endpoint.
  const authorize=async q=>{
   validStandaloneActor(a,j,s.until,s.scope);
   if(slot!==s||s.state!=='running'||b.sourceRevision!==j.sourceRevision||Object.keys(q).length!==Object.keys(expected).length||Object.entries(expected).some(([k,v])=>q[k]!==v))throw Error('private_standalone_proof');
   return{...expected,verified:a.verified,scopes:[...a.scopes],sourceVersionVerified:b.sourceRevision===j.sourceRevision};
  };
  return runStandalonePreviewTask({job:j,manifest:s.manifest,release:b,actor:a,scratch:s.dir,fence:s.fence,deadlineMs:s.until,authorize,
   loadBlob:async(_owner,h)=>createReadStream(path.join(s.input,h)),
   storeArtifact:async q=>{
    const {role,sha256,bytes,stream,...identity}=q;await authorize(identity);
    if(!['preview','qa'].includes(role)||!H(sha256)||!Number.isSafeInteger(bytes)||bytes<1||bytes>(role==='preview'?128*1024*1024:256*1024))throw Error('private_standalone_artifact');
    await writeVerifiedFile({file:path.join(s.output,sha256),source:stream,bytes,sha256,replace:true});await authorize(identity);
    return{ownerId:expected.ownerId,jobDigest:expected.jobDigest,fence:expected.fence,role,sha256,bytes};
   }});
 }
 async function run(s,b){
  try{const result=s.ownerExactMode?await prepareOwnerNativeSlot({slot:s,release:b,clock,alive:()=>slot===s}):s.job.tag===STANDALONE?await runStandalone(s,b):s.job.name==='ai_control'?await runControl(s,b):s.job.tag===PLAN?await runPreparationPlan({job:s.job,manifest:s.manifest,release:b,scratch:s.dir,workingPaths:s.workingPaths,loadBlob:async(_o,h)=>createReadStream(path.join(s.input,h))}):s.job.tag==='current-preview-v1'?await runCurrentPreviewTask({job:s.job,manifest:s.manifest,release:b,scratch:s.dir,workingPaths:s.workingPaths,fence:s.fence,deadlineMs:s.until,gitSourceProof:s.gitSourceProof,
    authorize:async q=>({...q,verified:true,scopes:['kantent.manage'],sourceVersionVerified:true}),
    loadBlob:async(_o,h)=>createReadStream(path.join(s.input,h)),
    storeArtifact:async({ownerId,jobDigest,fence,role,sha256,bytes,stream})=>{await writeVerifiedFile({file:path.join(s.output,sha256),source:stream,bytes,sha256,replace:true});return{ownerId,jobDigest,fence,role,sha256,bytes}}}):await prepareCanonicalTask({job:s.job,manifest:s.manifest,sourceRoot:b.root,sourceRevision:b.sourceRevision,runtime:b.runtime,scratch:s.dir,workingPaths:s.workingPaths,releaseCommit:b.releaseCommit,gitSourceProof:s.gitSourceProof,deadlineMs:s.until,zernioReadback:s.zernioReadback,fence:s.fence,voiceRuntime:s.voiceRuntime,onFreshVoice:active=>{s.freshVoice=active;},verifyLocalWhisperRuntime:createPrivateWhisperRuntimeVerifier({release:b,workspace:s.dir,deadlineMs:s.until}),
    storeStream:async({ownerId,sha256,bytes,stream})=>{await writeVerifiedFile({file:path.join(s.output,sha256),source:stream,bytes,sha256,replace:true});return{ownerId,sha256,bytes};},
    // Authority was verified by private DO. No OAuth credential/grant is passed
    // through this service. D1 rechecks the actual grant and epoch at receipt.
    authorize:async q=>({...q,verified:true,scopes:[s.scope],sourceVersionVerified:s.scope==='kantent.manage'}),
    loadBlob:async(_o,h)=>createReadStream(path.join(s.input,h)),
    storeBlob:async({ownerId,sha256,bytes})=>{
     if(sha(bytes)!==sha256)throw Error('output-hash');
     const p=path.join(s.output,sha256);await fs.writeFile(p,bytes,{flag:'wx',mode:0o600}).catch(e=>{if(e.code!=='EEXIST')throw e});
     if(sha(await fs.readFile(p))!==sha256)throw Error('output-mismatch');
     return{ownerId,sha256,bytes:bytes.length};
    }});
   if(clock()>s.until)throw Error('private-deadline');
   s.result=result;s.state='complete';
  }catch{s.state='failed'}
 }
 return async req=>{
  const u=new URL(req.url);if(!u.pathname.startsWith('/v1/current/'))return null;
  try{
   if(u.pathname==='/v1/current/health'&&req.method==='GET'){const b=await proof();return reply({ready:true,sourceRevision:b.sourceRevision})}
   const c=context(req);
   if(u.pathname==='/v1/current/init'&&req.method==='POST'){
    if(locked)return reply({error:'busy'},409);locked=true;
    try{
     const body=JSON.parse((await bounded(req,16*1024*1024)).toString('utf8'));
     const b=await proof(),m=verifiedSnapshot(body.manifest),job=body.job;
     const preview=job?.tag==='current-preview-v1',standalone=job?.tag===STANDALONE,plan=job?.tag===PLAN,control=job?.name==='ai_control';
     const exactOwner=ownerExactNames.includes(job?.name);
     const capability=cap.get(job.name),scope=control?controlPolicy(job.args).scope:standalone||plan||preview||capability?.effect==='write'?'kantent.manage':'kantent.read';
     let expected=standalone?await standaloneJobWeb({manifest:m.value,epoch:job.epoch,project:job.project}):control?await verifyControlJob(job,m.value,scope):plan?await batchPlanJobWeb({manifest:m.value,epoch:job.epoch,request:job.request,selectionAtMs:job.selectionAtMs}):preview?currentPreviewJob({manifest:m.value,epoch:job.epoch,id:job.id,language:job.language}):await canonicalJob({name:job.name,args:job.args,manifest:m.value,epoch:job.epoch});
     if(exactOwner){
      exactPrivateActor(body.ownerExactActor,job,body.ownerExactMode,body.deadlineMs,clock());
      if(body.ownerExactMode==='execution')expected={...expected,exactApproval:job.exactApproval};
     }else if(Object.hasOwn(body,'ownerExactActor')||Object.hasOwn(body,'ownerExactMode'))throw Error('unexpected-exact-private-mode');
     if(control){
      const a=body.controlActor;
      if(!a||Object.keys(a).sort().join()!=='clientId,deadlineMs,epoch,grantId,ownerId,resource,scopes,tokenExpiryMs,verified'||
       a.verified!==true||a.ownerId!==job.ownerId||a.epoch!==job.epoch||typeof a.grantId!=='string'||!a.grantId||typeof a.clientId!=='string'||!a.clientId||
       a.resource!=='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp'||!Array.isArray(a.scopes)||!a.scopes.includes(scope)||
       !Number.isSafeInteger(a.tokenExpiryMs)||a.deadlineMs!==body.deadlineMs||a.deadlineMs>a.tokenExpiryMs||a.deadlineMs>controlCycleDeadline(job.controlCycle))throw Error('private_control_actor');
     }else if(Object.hasOwn(body,'controlActor'))throw Error('unexpected_control_actor');
     if(standalone)validStandaloneActor(body.standaloneActor,job,body.deadlineMs,scope);else if(Object.hasOwn(body,'standaloneActor'))throw Error('unexpected_standalone_actor');
     if((!standalone&&!plan&&!preview&&!control&&!exactOwner&&capability?.state!=='implemented-private-snapshot')||body.scope!==scope||m.value.sourceRevision!==b.sourceRevision||!Number.isSafeInteger(body.deadlineMs)||body.deadlineMs<=clock()||body.deadlineMs>clock()+600000||
       JSON.stringify(expected)!==JSON.stringify(job)||job.digest!==c.digest||job.epoch!==c.epoch)throw Error('job-binding');
     const entries=await verifyWorkingSet({manifest:m.value,job,workingSet:body.workingSet});
     if(slot){if(!same(slot,c)||JSON.stringify(slot.workingSet)!==JSON.stringify(body.workingSet)||exactOwner&&(slot.ownerExactMode!==body.ownerExactMode||slot.ownerExactActor.grantId!==body.ownerExactActor.grantId||slot.ownerExactActor.clientId!==body.ownerExactActor.clientId||JSON.stringify(slot.job.exactApproval)!==JSON.stringify(job.exactApproval)))return reply({error:'fresh_container_required'},409);return reply(status())}
     const dir=await fs.mkdtemp(path.join(root,'canonical-service-')),input=path.join(dir,'inputs'),output=path.join(dir,'outputs');
     await fs.mkdir(input,{mode:0o700});await fs.mkdir(output,{mode:0o700});
     slot={job,manifest:m.value,workingSet:body.workingSet,entries,workingPaths:entries.map(e=>e.path),scope,fence:c.fence,dir,input,output,until:body.deadlineMs,...(exactOwner?{ownerExactMode:body.ownerExactMode,ownerExactActor:body.ownerExactActor}:control?{controlActor:body.controlActor}:standalone?{standaloneActor:body.standaloneActor}:{}),state:'staging',uploaded:new Set()};return reply(status());
    }finally{locked=false}
   }
   if(!same(slot,c)||clock()>slot.until)return reply({error:'stale_attempt'},409);
   if(u.pathname==='/v1/current/blob'&&req.method==='PUT'){
    if(slot.state!=='staging'||locked)return reply({error:'sealed_or_busy'},409);locked=true;
    try{const h=u.searchParams.get('sha256'),ref=slot.entries.find(e=>!e.deleted&&e.sha256===h);
     if(!ref||!H(h)||ref.bytes>512*1024*1024)throw Error('input-ref');
     await writeVerifiedFile({file:path.join(slot.input,h),source:req.body??new ReadableStream({start(c){c.close()}}),bytes:ref.bytes,sha256:h,replace:true});slot.uploaded.add(h);return new Response(null,{status:204});
    }finally{locked=false}
   }
   if(u.pathname==='/v1/current/blobs'&&req.method==='POST'){
    if(slot.state!=='staging'||locked)return reply({error:'sealed_or_busy'},409);locked=true;
    try{const pack=decodeSmallPack(JSON.parse((await bounded(req,2*1024*1024)).toString('utf8')),slot.entries);
     for(const e of pack){await writeVerifiedFile({file:path.join(slot.input,e.sha256),source:e.data,bytes:e.bytes,sha256:e.sha256,replace:true});slot.uploaded.add(e.sha256);}
     return new Response(null,{status:204});
    }finally{locked=false}
   }
   if(u.pathname==='/v1/current/run'&&req.method==='POST'){
    if(locked)return reply({error:'busy'},409);
    if(slot.state==='staging'){
     if(slot.entries.some(e=>!e.deleted&&!slot.uploaded.has(e.sha256)))return reply({error:'input_missing'},409);
     // Re-derive independently from actual staged calendar/metadata bytes.
     // A transport projection cannot hide a necessary target or replace it
     // with unverified absence. Unknown operations conservatively use full.
     await validateDerivedWorkingSet({manifest:slot.manifest,job:slot.job,workingSet:slot.workingSet,readMeta:async e=>new Uint8Array(await fs.readFile(path.join(slot.input,e.sha256)))});
     if(slot.job.tag==='current-preview-v1'||isPrivatePreparation(slot.job.name)){const input=JSON.parse((await bounded(req,8192)).toString('utf8'));if(!input||Object.keys(input).length!==1||!Object.hasOwn(input,'gitSourceProof'))throw Error('preview-attestation-envelope');slot.gitSourceProof=input.gitSourceProof??null;}
     if(slot.ownerExactMode){const body=JSON.parse((await bounded(req,4096)).toString('utf8'));slot.ownerExactExecution=await exactPrivateEnvelope({job:slot.job,mode:slot.ownerExactMode,body,now:clock()});}
     if(isCurrentVoice(slot.job.name)){
      const input=JSON.parse((await bounded(req,16384)).toString('utf8'));
      if(!input||Object.keys(input).sort().join(',')!=='gitSourceProof,voiceRuntime'||!input.voiceRuntime||typeof input.voiceRuntime.enabled!=='boolean'||Object.keys(input.voiceRuntime).some(k=>!['enabled','cacheProof','transport'].includes(k)))throw Error('private-voice-envelope');
      if(input.voiceRuntime.enabled===true&&(!["openrouter","gemini-direct"].includes(input.voiceRuntime.transport??"openrouter")||!input.gitSourceProof||input.voiceRuntime.cacheProof?.ownerId!==slot.job.ownerId||input.voiceRuntime.cacheProof?.sourceRevision!==slot.manifest.sourceRevision||input.voiceRuntime.cacheProof?.syncComplete!==true||!H(input.voiceRuntime.cacheProof?.cacheManifestDigest)))throw Error('private-voice-runtime-proof');
      slot.gitSourceProof=input.gitSourceProof??null;slot.voiceRuntime=input.voiceRuntime;
     }
     if(slot.job.name==='record_zernio_publication'){
      const input=JSON.parse((await bounded(req,16384)).toString('utf8'));
      if(!input||Object.keys(input).length!==1||!Object.hasOwn(input,'zernioReadback')||input.zernioReadback?.identity?.fence!==slot.fence)throw Error('private-zernio-envelope');
      slot.zernioReadback=input.zernioReadback;
     }
     slot.state='running';void run(slot,await proof());
    }
    return reply(status(),slot.state==='running'?202:slot.state==='failed'?422:200);
   }
   if(u.pathname==='/v1/current/provider-step'&&req.method==='GET'&&slot.state==='running'&&slot.job.name==='generate_voice'&&slot.voiceRuntime?.enabled===true){
    const pending=slot.freshVoice?.mailbox.next();return reply(pending?{state:'pending',...pending,whisperProof:slot.freshVoice.info.whisperProof??null}:{state:'none'});
   }
   if(u.pathname==='/v1/current/provider-request'&&req.method==='GET'&&slot.state==='running'&&slot.job.name==='generate_voice'&&slot.voiceRuntime?.enabled===true){
    const h=u.searchParams.get('stepDigest');if(!H(h)||!slot.freshVoice)throw Error('private-provider-step');
    const ref=await slot.freshVoice.mailbox.openRequest(h);return new Response(ref.stream,{headers:{'content-length':String(ref.bytes),'x-artifact-sha256':ref.sha256,'cache-control':'no-store'}});
   }
   if(u.pathname==='/v1/current/provider-receipt'&&req.method==='POST'&&slot.state==='running'&&slot.job.name==='generate_voice'&&slot.voiceRuntime?.enabled===true){
    const h=u.searchParams.get('stepDigest');if(!H(h)||!slot.freshVoice)throw Error('private-provider-step');
    const receipt={stepDigest:h,receiptSha256:req.headers.get('x-receipt-sha256'),responseSha256:req.headers.get('x-artifact-sha256'),responseBytes:Number(req.headers.get('content-length')),contentType:req.headers.get('content-type'),stream:req.body};
    return reply(await slot.freshVoice.mailbox.deliver(receipt));
   }
   if(u.pathname==='/v1/current/provider-refuse'&&req.method==='POST'&&slot.state==='running'&&slot.job.name==='generate_voice'&&slot.voiceRuntime?.enabled===true){
    const h=u.searchParams.get('stepDigest');if(!H(h)||!slot.freshVoice)throw Error('private-provider-step');
    return reply({refused:slot.freshVoice.mailbox.refuse(h)});
   }
   if(u.pathname==='/v1/current/result'&&req.method==='GET'&&slot.state==='complete')return reply(slot.result);
   if(u.pathname==='/v1/current/output'&&req.method==='GET'&&slot.state==='complete'){
    const h=u.searchParams.get('sha256'),ref=(slot.job.tag==='current-preview-v1'||slot.job.tag===STANDALONE)?[slot.result?.preview,slot.result?.qa].find(e=>e?.sha256===h):slot.scope==='kantent.read'?slot.result?.artifacts?.find(e=>e.origin==='derived'&&e.sha256===h):slot.result?.receipt?.delta?.find(e=>!e.deleted&&e.sha256===h);
    if(!H(h)||!ref)throw Error('output-ref');const file=path.join(slot.output,h),stat=await fs.stat(file);
    if(stat.size!==ref.bytes)throw Error('output-mismatch');const body=checkedByteStream(Readable.toWeb(createReadStream(file)),{bytes:ref.bytes,sha256:h});
    return new Response(body,{headers:{'content-length':String(ref.bytes),'x-artifact-sha256':h,'cache-control':'no-store'}});
   }
   return reply({error:'not_ready'},409);
  }catch{return reply({error:'current_request_denied'},422)}
 };
}
