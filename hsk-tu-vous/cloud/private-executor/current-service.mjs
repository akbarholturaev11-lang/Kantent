// Same private port as reference preview, mounted only within the trusted
// Container listener. No caller-provided code/path or external bearer.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {prepareCanonicalTask,canonicalJob,canonicalAvailability,verifiedSnapshot} from './canonical-workspace.mjs';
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
 async function run(s,b){
  try{const result=await prepareCanonicalTask({job:s.job,manifest:s.manifest,sourceRoot:b.root,sourceRevision:b.sourceRevision,runtime:b.runtime,scratch:s.dir,
    // Authority was verified by private DO. No OAuth credential/grant is passed
    // through this service. D1 rechecks the actual grant and epoch at receipt.
    authorize:async q=>({...q,verified:true,scopes:[s.scope],sourceVersionVerified:s.scope==='kantent.manage'}),
    loadBlob:async(_o,h)=>fs.readFile(path.join(s.input,h)),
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
     const expected=await canonicalJob({name:job.name,args:job.args,manifest:m.value,epoch:job.epoch});
     const capability=cap.get(job.name),scope=capability?.effect==='write'?'kantent.manage':'kantent.read';
     if(capability?.state!=='implemented-private-snapshot'||body.scope!==scope||m.value.sourceRevision!==b.sourceRevision||
       JSON.stringify(expected)!==JSON.stringify(job)||job.digest!==c.digest||job.epoch!==c.epoch)throw Error('job-binding');
     if(slot){if(!same(slot,c))return reply({error:'fresh_container_required'},409);return reply(status())}
     const dir=await fs.mkdtemp(path.join(root,'canonical-service-')),input=path.join(dir,'inputs'),output=path.join(dir,'outputs');
     await fs.mkdir(input,{mode:0o700});await fs.mkdir(output,{mode:0o700});
     slot={job,manifest:m.value,scope,fence:c.fence,dir,input,output,until:clock()+175000,state:'staging',uploaded:new Set()};return reply(status());
    }finally{locked=false}
   }
   if(!same(slot,c)||clock()>slot.until)return reply({error:'stale_attempt'},409);
   if(u.pathname==='/v1/current/blob'&&req.method==='PUT'){
    if(slot.state!=='staging'||locked)return reply({error:'sealed_or_busy'},409);locked=true;
    try{const h=u.searchParams.get('sha256'),ref=slot.manifest.entries.find(e=>!e.deleted&&e.sha256===h);
     if(!ref||!H(h)||ref.bytes>16*1024*1024)throw Error('input-ref');
     const b=await bounded(req,16*1024*1024);if(b.length!==ref.bytes||sha(b)!==h)throw Error('input-bytes');
     await fs.writeFile(path.join(slot.input,h),b,{flag:'wx',mode:0o600}).catch(e=>{if(e.code!=='EEXIST')throw e});
     if(sha(await fs.readFile(path.join(slot.input,h)))!==h)throw Error('input-mismatch');slot.uploaded.add(h);return new Response(null,{status:204});
    }finally{locked=false}
   }
   if(u.pathname==='/v1/current/run'&&req.method==='POST'){
    if(locked)return reply({error:'busy'},409);
    if(slot.state==='staging'){
     if(slot.manifest.entries.some(e=>!e.deleted&&!slot.uploaded.has(e.sha256)))return reply({error:'input_missing'},409);
     slot.state='running';void run(slot,await proof());
    }
    return reply(status(),slot.state==='running'?202:slot.state==='failed'?422:200);
   }
   if(u.pathname==='/v1/current/result'&&req.method==='GET'&&slot.state==='complete')return reply(slot.result);
   if(u.pathname==='/v1/current/output'&&req.method==='GET'&&slot.state==='complete'){
    const h=u.searchParams.get('sha256'),ref=slot.scope==='kantent.read'?slot.result?.artifacts?.find(e=>e.origin==='derived'&&e.sha256===h):slot.result?.receipt?.delta?.find(e=>!e.deleted&&e.sha256===h);
    if(!H(h)||!ref)throw Error('output-ref');const b=await fs.readFile(path.join(slot.output,h));
    if(b.length!==ref.bytes||sha(b)!==h)throw Error('output-mismatch');return new Response(b,{headers:{'content-length':String(b.length),'x-artifact-sha256':h,'cache-control':'no-store'}});
   }
   return reply({error:'not_ready'},409);
  }catch{return reply({error:'current_request_denied'},422)}
 };
}
