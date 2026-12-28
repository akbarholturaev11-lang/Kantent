// The singleton DO remains authority. Railway is only an authenticated private
// execution transport, not a second scheduler/owner/store. No arbitrary URLs.
import {classifyTransportFailure,reconcileStartAttempt} from './runner-diagnostics.mjs';
const LEASE='kantentExternalRunnerLeaseV1',H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),enc=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const sha=async bytes=>hex(await crypto.subtle.digest('SHA-256',bytes));
const plain=x=>typeof x==='object'&&x!==null&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const error=(diagnostic)=>{const e=Error('private_railway_transport_unavailable');if(diagnostic)e.transportDiagnostic=diagnostic;throw e};
function config(env){
 const origin=env.KANTENT_RAILWAY_RUNNER_ORIGIN,key=env.KANTENT_RAILWAY_RUNNER_SHARED_KEY;
 if(origin===undefined&&key===undefined)return null;
 if(typeof origin!=='string'||!/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?\.up\.railway\.app$/.test(origin)||typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))error();
 const rawLimit=env.KANTENT_RAILWAY_DAILY_START_LIMIT??'3';if(typeof rawLimit!=='string'||!/^[1-9][0-9]{0,3}$/.test(rawLimit)||Number(rawLimit)>1000)error();
 const rawTimeout=env.KANTENT_RAILWAY_CONTROL_TIMEOUT_MS??'12000';
 if(typeof rawTimeout!=='string'||!/^[1-9][0-9]{3,4}$/.test(rawTimeout)||Number(rawTimeout)<1000||Number(rawTimeout)>60000)error();
 return {origin,key,limit:Number(rawLimit),controlTimeoutMs:Number(rawTimeout)};
}
function identity(x){
 if(!plain(x)||!H(x.jobDigest)||!Number.isSafeInteger(x.epoch)||x.epoch<0||!Number.isSafeInteger(x.fence)||x.fence<1||!Number.isSafeInteger(x.deadlineMs)||x.deadlineMs<1)error();
 return {jobDigest:x.jobDigest,epoch:x.epoch,fence:x.fence,deadlineMs:x.deadlineMs};
}
const same=(a,b)=>a?.jobDigest===b.jobDigest&&a.epoch===b.epoch&&a.fence===b.fence&&a.deadlineMs===b.deadlineMs;
const routeMap=new Map([
 ['/healthz','GET'],['/v1/preview','POST'],['/v1/current/health','GET'],['/v1/current/init','POST'],
 ['/v1/current/blobs','POST'],['/v1/current/run','POST'],['/v1/current/result','GET'],['/v1/current/provider-step','GET'],
 ['/v1/transport/start','POST'],['/v1/transport/stop','POST'],['/v1/transport/status','GET']
]);
const queryMap=new Map([
 ['/v1/preview/input',['PUT','name',v=>['manifest.json','authored.json','production-episode.json','cue-timeline.json','captions.srt','voice.mp3','video.mp4'].includes(v)]],
 ['/v1/preview/output',['GET','name',v=>['preview','qa'].includes(v)]],
 ['/v1/current/blob',['PUT','sha256',H]],['/v1/current/output',['GET','sha256',H]],
 ['/v1/current/provider-request',['GET','stepDigest',H]],['/v1/current/provider-receipt',['POST','stepDigest',H]],['/v1/current/provider-refuse',['POST','stepDigest',H]]
]);
function fixedURL(raw,method,{transport=false}={}){
 const u=new URL(raw);
 if(raw!=='http://container'+u.pathname+u.search||u.origin!=='http://container'||u.username||u.password||u.hash||u.pathname.startsWith('/v1/transport/')!==transport)error();
 if(routeMap.has(u.pathname)){if(routeMap.get(u.pathname)!==method||u.search)error();}
 else{const q=queryMap.get(u.pathname);if(!q||q[0]!==method||[...u.searchParams].length!==1||!q[2](u.searchParams.get(q[1])))error();}
 return u;
}
async function signedFetch(c,id,raw,options={},fetcher,clock,{transport=false}={}){
 id=identity(id);const method=(options.method??'GET').toUpperCase(),u=fixedURL(raw,method,{transport}),path=u.pathname+u.search;
 const headers=new Headers(options.headers??{});
 // Identity comes from the authoritative controller task, never tool args.
 for(const [k,v] of [['x-job-digest',id.jobDigest],['x-epoch',String(id.epoch)],['x-fence',String(id.fence)],['x-kantent-deadline-ms',String(id.deadlineMs)]]){
  if(headers.has(k)&&headers.get(k)!==v)error();headers.set(k,v);
 }
 for(const k of ['x-kantent-ts','x-kantent-nonce','x-kantent-body-sha256','x-kantent-signature','authorization','cookie'])if(headers.has(k))error();
 const rawBody=options.body;let bodySha,length;
 if(rawBody===undefined||rawBody===null)bodySha=await sha(new Uint8Array());
 else if(typeof rawBody==='string')bodySha=await sha(enc.encode(rawBody));
 else if(rawBody instanceof Uint8Array)bodySha=await sha(rawBody);
 else if(rawBody instanceof ArrayBuffer)bodySha=await sha(new Uint8Array(rawBody));
 else if(rawBody instanceof ReadableStream){
  // Only two existing Worker streaming lanes: exact verified immutable blob
  // source, or exact journal-verified voice receipt. Don't spool full media.
  bodySha=u.pathname==='/v1/current/blob'?u.searchParams.get('sha256'):u.pathname==='/v1/current/provider-receipt'?headers.get('x-artifact-sha256'):null;
  const n=Number(headers.get('content-length'));if(!headers.has('content-length')||!H(bodySha)||!Number.isSafeInteger(n)||n<0||n>512*1024*1024)error();length=n;
 }else error();
 const ts=Math.floor(clock()/1000),nonce=crypto.randomUUID();
 if(!Number.isSafeInteger(ts)||ts<1)error();
 const tuple=JSON.stringify([method,path,id.jobDigest,id.epoch,id.fence,ts,nonce,bodySha]);
 const key=await crypto.subtle.importKey('raw',enc.encode(c.key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=hex(await crypto.subtle.sign('HMAC',key,enc.encode(tuple)));
 headers.set('x-kantent-ts',String(ts));headers.set('x-kantent-nonce',nonce);headers.set('x-kantent-body-sha256',bodySha);headers.set('x-kantent-signature',sig);
 // Workerd ignores a hand-written Content-Length on a generic stream.
 // Its native FixedLengthStream preserves the header without buffering and
 // refuses incorrect byte counts. The existing source stream still verifies SHA.
 let sendBody=rawBody,pump,abort;
 if(length!==undefined&&typeof globalThis.FixedLengthStream==='function'){
  const fixed=new globalThis.FixedLengthStream(length);abort=new AbortController();sendBody=fixed.readable;
  pump=rawBody.pipeTo(fixed.writable,{signal:abort.signal}).then(()=>true,()=>false);
 }
 const request={method,headers,redirect:'manual',cache:'no-store',...(sendBody===undefined||sendBody===null?{}:{body:sendBody}),...(options.signal?{signal:options.signal}:{}),...(sendBody instanceof ReadableStream?{duplex:'half'}:{})};
 const op=transport?u.pathname.slice('/v1/transport/'.length):'fetch',t0=clock();
 try{
  const response=await fetcher(c.origin+path,request);
  if(!response.ok)abort?.abort();
  if(pump&&!(await pump)&&response.ok){await response.body?.cancel().catch(()=>{});const d=classifyTransportFailure({op,error:Error('stream_pump'),elapsedMs:clock()-t0,controlTimeoutMs:c.controlTimeoutMs,now:clock()});options.onDiagnostic?.(d);error(d);}
  if(response.status>=300&&response.status<400){await response.body?.cancel().catch(()=>{});const d=classifyTransportFailure({op,httpStatus:response.status,redirected:true,elapsedMs:clock()-t0,controlTimeoutMs:c.controlTimeoutMs,now:clock()});options.onDiagnostic?.(d);error(d);}
  return response;
 }catch(e){abort?.abort();if(pump)await pump;if(e?.message==='private_railway_transport_unavailable')throw e;const d=classifyTransportFailure({op,error:e,elapsedMs:clock()-t0,controlTimeoutMs:c.controlTimeoutMs,wakeExpected:op==='start',now:clock()});options.onDiagnostic?.(d);error(d);}
}
async function smallJSON(response){
 const reader=response.body?.getReader();if(!reader)error();let n=0;const chunks=[];
 try{for(;;){const p=await reader.read();if(p.done)break;n+=p.value.length;if(n>4096)error();chunks.push(p.value)}}
 catch(e){await reader.cancel().catch(()=>{});throw e}
 const b=new Uint8Array(n);let i=0;for(const x of chunks){b.set(x,i);i+=x.length}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b))}catch{error()}
}
async function okStart(response,id,c,t0,clock,onDiagnostic){
 if(response.status!==200){const d=classifyTransportFailure({op:'start',httpStatus:response.status,elapsedMs:clock()-t0,controlTimeoutMs:c.controlTimeoutMs,now:clock()});onDiagnostic?.(d);error(d);}
 const out=await smallJSON(response);
 if(!same(out,id)||out.running!==true){const d=classifyTransportFailure({op:'start',error:Error('invalid_response'),elapsedMs:clock()-t0,controlTimeoutMs:c.controlTimeoutMs,now:clock()});onDiagnostic?.(d);error(d);}
}
export function privateRunnerAvailable(ctx,env){return !!config(env)||!!ctx.container;}
export function createPrivateRunnerTransport(ctx,env,{fetcher=fetch,clock=Date.now}={}){
 const cfg=()=>config(env);
 let latestDiagnostic=null;
 const onDiagnostic=d=>{latestDiagnostic=d};
 async function lease(c){if(!c&&typeof ctx.storage.get!=='function')return undefined;const old=await ctx.storage.get(LEASE);if(old&&old.origin!==c?.origin)error();return old}
 async function reserveStart(c,id){
  const day=new Date(clock()).toISOString().slice(0,10),bucket='kantentExternalRunnerStartsV1:'+day,k=[id.jobDigest,id.epoch,id.fence].join(':');
  const accepted=await ctx.storage.transaction(async tx=>{
   const prior=await tx.get(bucket)??{version:1,starts:[]};
   if(prior.version!==1||!Array.isArray(prior.starts)||prior.starts.length>1000||new Set(prior.starts).size!==prior.starts.length||prior.starts.some(x=>typeof x!=='string'||!(/^[a-f0-9]{64}:[0-9]+:[0-9]+$/).test(x)))error();
   if(prior.starts.includes(k))return true;
   if(prior.starts.length>=c.limit)return false;
   await tx.put(bucket,{version:1,starts:[...prior.starts,k]});return true;
  });
  if(!accepted)throw Error('private_railway_daily_start_limit');
 }
 async function control(c,id,name,method){return signedFetch(c,id,'http://container/v1/transport/'+name,{method,...(method==='POST'?{headers:{'content-type':'application/json'},body:JSON.stringify(id)}:{}),signal:AbortSignal.timeout(c.controlTimeoutMs),onDiagnostic},fetcher,clock,{transport:true});}
 return {
  lastDiagnostic(){return latestDiagnostic},
  async start(rawId,options){
   const c=cfg();if(!c){await lease(null);if(!ctx.container)error();ctx.container.start(options);await ctx.container.setInactivityTimeout(120000);return}
   const id=identity(rawId),now=clock();if(now>=id.deadlineMs||id.deadlineMs-now>600000)error();
   const old=await lease(c);if(old&&!same(old.identity,id))error();
   // Persist before network I/O; ambiguous start is always stoppable by that identity.
   await reserveStart(c,id);
   if(!old)await ctx.storage.put(LEASE,{origin:c.origin,identity:id});
   const t0=clock();
   await okStart(await control(c,id,'start','POST'),id,c,t0,clock,onDiagnostic);
  },
  async running(rawId){
   const c=cfg();if(!c){await lease(null);return !!ctx.container?.running}
   const id=identity(rawId),old=await lease(c);if(!old||!same(old.identity,id)||clock()>=id.deadlineMs)return false;
   const t0=clock(),r=await control(c,id,'status','GET');
   if(r.status!==200){const d=classifyTransportFailure({op:'status',httpStatus:r.status,elapsedMs:clock()-t0,controlTimeoutMs:c.controlTimeoutMs,now:clock()});onDiagnostic(d);error(d);}
   const out=await smallJSON(r);
   if(!same(out,id)||typeof out.running!=='boolean')error();return out.running;
  },
  async stop(){
   const c=cfg();if(!c){await lease(null);if(ctx.container?.running)await ctx.container.destroy();return}
   const old=await lease(c);if(!old)return;const id=identity(old.identity);
   // Even expired identities may stop exactly themselves, never a new fence.
   const t0=clock(),r=await control(c,id,'stop','POST');
   if(r.status!==204){const d=classifyTransportFailure({op:'stop',httpStatus:r.status,elapsedMs:clock()-t0,controlTimeoutMs:c.controlTimeoutMs,now:clock()});onDiagnostic(d);error(d);}
   const still=await lease(c);if(still&&same(still.identity,id))await ctx.storage.delete(LEASE);
  },
  async reconcileUncertainStart(rawId,{stopIfNeeded=false,savedState=null}={}){
   const c=cfg();if(!c)return reconcileStartAttempt({savedState,statusRunning:!!ctx.container?.running,stopConfirmed:false,leasePresent:false,diagnostic:latestDiagnostic});
   const id=identity(rawId),old=await lease(c);
   if(old&&!same(old.identity,id))return reconcileStartAttempt({savedState,statusRunning:true,stopConfirmed:false,leasePresent:true,diagnostic:latestDiagnostic});
   let statusRunning=null,stopConfirmed=false;
   try{
    const r=await control(c,id,'status','GET');
    if(r.status===200){const out=await smallJSON(r);if(same(out,id)&&typeof out.running==='boolean')statusRunning=out.running;}
   }catch{}
   if(stopIfNeeded&&(old||statusRunning===true)){
    try{
     const sr=await control(c,id,'stop','POST');
     if(sr.status===204){stopConfirmed=true;statusRunning=false;const still=await lease(c);if(still&&same(still.identity,id))await ctx.storage.delete(LEASE);}
    }catch{}
   }
   return reconcileStartAttempt({savedState,statusRunning,stopConfirmed,leasePresent:Boolean(await lease(c)),diagnostic:latestDiagnostic});
  },
  async fetch(rawId,url,options={}){
   const c=cfg();if(!c){await lease(null);if(!ctx.container)error();return ctx.container.getTcpPort(8080).fetch(url,options)}
   const id=identity(rawId),old=await lease(c);if(!old||!same(old.identity,id)||clock()>=id.deadlineMs)error();
   return signedFetch(c,id,url,{...options,onDiagnostic},fetcher,clock);
  }
 };
}
