// Railway external transport: a single authenticated, fenced controller lease.
// Existing canonical HTTP internals run on loopback in an isolated child per job.
import http from 'node:http';
import fs from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {createHash,createHmac,timingSafeEqual,randomUUID} from 'node:crypto';
import {fork} from 'node:child_process';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const H=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x),uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const num=x=>typeof x==='string'&&/^(0|[1-9]\d{0,15})$/.test(x)&&Number.isSafeInteger(Number(x))?Number(x):null;
const empty=createHash('sha256').update('').digest('hex');
const get=(req,k)=>{const v=req.headersDistinct[k];return v?.length===1?v[0]:undefined};
const bad=(status,code)=>Object.assign(Error(code),{status});
const fail=(status,code)=>{throw bad(status,code)};
const reply=(res,status,o)=>{res.writeHead(status,{'cache-control':'no-store','content-type':'application/json'});res.end(o===undefined?undefined:JSON.stringify(o))};
const same=(a,b)=>a?.jobDigest===b.jobDigest&&a?.epoch===b.epoch&&a?.fence===b.fence&&a?.deadlineMs===b.deadlineMs;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const MAX=512*1024*1024;
const routes=new Map([['/healthz','GET'],['/v1/preview/input','PUT'],['/v1/preview','POST'],['/v1/preview/output','GET'],['/v1/current/health','GET'],['/v1/current/init','POST'],['/v1/current/blob','PUT'],['/v1/current/blobs','POST'],['/v1/current/run','POST'],['/v1/current/provider-step','GET'],['/v1/current/provider-request','GET'],['/v1/current/provider-receipt','POST'],['/v1/current/provider-refuse','POST'],['/v1/current/result','GET'],['/v1/current/output','GET']]);
const queryKeys=new Map([['/v1/preview/input','name'],['/v1/preview/output','name'],['/v1/current/blob','sha256'],['/v1/current/output','sha256'],['/v1/current/provider-request','stepDigest'],['/v1/current/provider-receipt','stepDigest'],['/v1/current/provider-refuse','stepDigest']]);
const forwardHeaders=['x-job-digest','x-epoch','x-fence','x-manifest-sha256','x-receipt-sha256','x-artifact-sha256','content-type'];
function checkPath(req){
 const t=req.url;if(typeof t!=='string'||t.length>600||!t.startsWith('/')||t.startsWith('//'))fail(404,'unavailable');
 const u=new URL(t,'http://localhost');if(u.pathname+u.search!==t)fail(404,'unavailable');
 const route=u.pathname,method=routes.get(route)??({'/v1/transport/start':'POST','/v1/transport/stop':'POST','/v1/transport/status':'GET'})[route];
 if(req.method!==method)fail(404,'unavailable');
 const q=queryKeys.get(route),keys=[...u.searchParams.keys()];if(q?keys.length!==1||keys[0]!==q:keys.length)fail(404,'unavailable');
 return route;
}
function identity(req){const jobDigest=get(req,'x-job-digest'),epoch=num(get(req,'x-epoch')),fence=num(get(req,'x-fence')),deadlineMs=num(get(req,'x-kantent-deadline-ms'));if(!H(jobDigest)||epoch===null||fence===null||fence<1||deadlineMs===null||deadlineMs<1)fail(401,'unauthorized');return{jobDigest,epoch,fence,deadlineMs}}
const keys=(o,a)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===a.slice().sort().join(',');
function authorize(req,key,nonces,clock){
 const ident=identity(req),ts=num(get(req,'x-kantent-ts')),nonce=get(req,'x-kantent-nonce'),sha=get(req,'x-kantent-body-sha256'),sig=get(req,'x-kantent-signature'),now=clock();
 if(ts===null||Math.abs(ts*1000-now)>60000||!uuid(nonce)||!H(sha)||!H(sig))fail(401,'unauthorized');
 const expect=createHmac('sha256',key).update(JSON.stringify([req.method,req.url,ident.jobDigest,ident.epoch,ident.fence,ts,nonce,sha])).digest();
 if(!timingSafeEqual(expect,Buffer.from(sig,'hex')))fail(401,'unauthorized');
 for(const [n,t] of nonces)if(t<now)nonces.delete(n);
 if(nonces.has(nonce))fail(409,'replayed_request');if(nonces.size>=8192)fail(429,'busy');
 nonces.set(nonce,now+125000);
 return{ident,sha};
}
async function verifiedJson(req,sha){
 const arr=[];let n=0;for await(const c of req){n+=c.length;if(n>4096)fail(413,'body_limit');arr.push(c)}
 const b=Buffer.concat(arr,n);if(createHash('sha256').update(b).digest('hex')!==sha)fail(422,'body_hash');
 try{return JSON.parse(b.toString('utf8'))}catch{fail(422,'invalid_json')}
}
function checkControl(body,ident){if(!keys(body,['jobDigest','epoch','fence','deadlineMs'])||!same(body,ident))fail(422,'attempt_binding')}
async function spool(req,sha,dir,route){
 if(req.method==='GET'){if(sha!==empty||req.headers['transfer-encoding']||Number(req.headers['content-length']??0)!==0)fail(422,'body_hash');return null}
 const limit=route==='/v1/current/init'?16*1024*1024:route==='/v1/current/blobs'?2*1024*1024:route==='/v1/preview'||route==='/v1/current/run'||route==='/v1/current/provider-refuse'?1024*1024:MAX;
 const length=get(req,'content-length'),decl=length===undefined?null:num(length);if(length!==undefined&&(decl===null||decl>limit))fail(413,'body_limit');
 const file=path.join(dir,'ingress-'+randomUUID()),h=createHash('sha256');let bytes=0;
 const meter=new Transform({transform(c,_e,cb){bytes+=c.length;if(bytes>limit)return cb(bad(413,'body_limit'));h.update(c);cb(null,c)}});
 try{await pipeline(req,meter,createWriteStream(file,{flags:'wx',mode:0o600}));if((decl!==null&&bytes!==decl)||h.digest('hex')!==sha)fail(422,'body_hash');return{file,bytes}}
 catch(e){await fs.rm(file,{force:true});throw e}
}
async function procTable(){
 const map=new Map();if(process.platform!=='linux')return map;
 const list=(await fs.readdir('/proc')).filter(x=>/^\d+$/.test(x));if(list.length>4096)throw Error('process_bound');
 for(const n of list){try{const d=await fs.readFile('/proc/'+n+'/stat','utf8'),x=d.slice(d.lastIndexOf(')')+2).split(' ');map.set(Number(n),{state:x[0],ppid:Number(x[1]),start:x[19]})}catch(e){if(e.code!=='ENOENT'&&e.code!=='ESRCH'&&e.code!=='EACCES')throw e}}
 return map;
}
function remember(desc,table,rpid){
 let changed=true;while(changed){changed=false;for(const [pid,v] of table)if((pid===rpid||desc.get(v.ppid)===table.get(v.ppid)?.start&&desc.has(v.ppid))&&!desc.has(pid)){desc.set(pid,v.start);changed=true}}
}
function still(table,pid,start){const p=table.get(pid);return p?.start===start&&!['Z','X'].includes(p.state)}
async function killTracked(child,desc){
 if(process.platform==='linux'){
  // Dedicated container; signal only this child's observed descendants with matching Linux birth ID.
  for(let i=0;i<3;i++){
   const t=await procTable();remember(desc,t,child.pid);
   for(const [pid,start] of desc)if(still(t,pid,start))try{process.kill(pid,'SIGSTOP')}catch{}
   await wait(20);
  }
  const t=await procTable();remember(desc,t,child.pid);for(const [pid,start] of desc)if(still(t,pid,start))try{process.kill(pid,'SIGKILL')}catch{}
  for(let i=0;i<30;i++){const a=await procTable();if(![...desc].some(([p,s])=>still(a,p,s)))return;await wait(50)}
  throw Error('runner_child_cleanup_unverified');
 }
 if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
}
const childPath=fileURLToPath(new URL('./railway-child.mjs',import.meta.url));
async function spawnChild({dir}){
 const allowed=['PATH','HOME','APP_ROOT','NODE_ENV','LANG','LC_ALL','HSK_AI_WHISPER_BIN','HSK_AI_WHISPER_MODEL','HSK_REMOTION_BROWSER_EXECUTABLE','HYPERFRAMES_BROWSER_PATH','HYPERFRAMES_NO_TELEMETRY','HYPERFRAMES_NO_UPDATE_CHECK','HYPERFRAMES_SKIP_SKILLS','PUPPETEER_SKIP_DOWNLOAD','PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD','npm_config_update_notifier','KANTENT_REFERENCE_MANIFEST_SHA256'];
 const env={...Object.fromEntries(allowed.filter(k=>Object.hasOwn(process.env,k)).map(k=>[k,process.env[k]])),TMPDIR:dir};
 const child=fork(childPath,[],{env,detached:true,stdio:['ignore','ignore','ignore','ipc']});
 const desc=new Map();let ticking=false,trackerError=false,done=false;
 const track=async()=>{if(ticking||done)return;ticking=true;try{remember(desc,await procTable(),child.pid)}catch{trackerError=true}finally{ticking=false}};
 const interval=setInterval(track,300);const exit=new Promise(r=>{if(child.exitCode!==null||child.signalCode!==null)r();else child.once('exit',r)});
 const stop=async()=>{done=true;clearInterval(interval);while(ticking)await wait(20);await killTracked(child,desc);await Promise.race([exit,wait(1000)]);if(trackerError||child.exitCode===null&&child.signalCode===null)throw Error('runner_child_cleanup_unverified')};
 try{
  const readiness=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('child_boot_timeout')),9000);const finish=(ok,v)=>{clearTimeout(t);child.off('message',on);child.off('exit',ex);child.off('error',err);(ok?resolve:reject)(v)};const on=m=>{if(keys(m,['port'])&&Number.isSafeInteger(m.port)&&m.port>1024&&m.port<65536)finish(true,m.port);else finish(false,Error('child_boot_invalid'))};const ex=()=>finish(false,Error('child_exited'));const err=()=>finish(false,Error('child_failed'));child.on('message',on);child.once('exit',ex);child.once('error',err)});readiness.catch(()=>{});await track();const port=await readiness;
  return{port,running:()=>child.exitCode===null&&child.signalCode===null,stop};
 }catch(e){await stop();throw e}
}
async function proxy(req,res,s,spooled,completed){
 const headers=Object.fromEntries(forwardHeaders.map(k=>[k,get(req,k)]).filter(([,v])=>typeof v==='string'));
 if(spooled)headers['content-length']=String(spooled.bytes);
 const ctl=new AbortController(),abort=()=>ctl.abort();res.once('close',abort);const timer=setTimeout(abort,Math.max(1,Math.min(180000,s.ident.deadlineMs-Date.now())));
 try{
  await new Promise((resolve,reject)=>{
   const out=http.request({hostname:'127.0.0.1',port:s.child.port,path:req.url,method:req.method,headers,signal:ctl.signal},r=>{
    const h={};for(const k of ['content-type','content-length','x-artifact-sha256','cache-control'])if(r.headers[k])h[k]=r.headers[k];
    r.once('end',completed);res.writeHead(r.statusCode??502,h);pipeline(r,res).then(resolve,reject);
   });out.once('error',reject);
   if(spooled)pipeline(createReadStream(spooled.file),out).catch(reject);else out.end();
  });
 }finally{clearTimeout(timer);res.off('close',abort)}
}
export function createRailwayRunner({key,launch=spawnChild,clock=Date.now,root=tmpdir(),onFatal=()=>{}}){
 if(!H(key))throw Error('railway_runner_key');
 let slot=null,busy=false,poisoned=false;const nonces=new Map();
 async function cleanup(s){
  if(!s||slot!==s)return;if(s.cleaning)return s.cleaning;clearTimeout(s.timer);s.cleaning=(async()=>{try{await s.child?.stop();await fs.rm(s.dir,{recursive:true,force:true,maxRetries:4,retryDelay:60});if(slot===s)slot=null}catch{poisoned=true;onFatal();throw bad(503,'cleanup_failed')}})();return s.cleaning
 }
 const server=http.createServer({headersTimeout:10000,requestTimeout:180000},async(req,res)=>{
  let file=null,held=false;
  try{
   if(poisoned)fail(503,'unavailable');const route=checkPath(req),{ident,sha}=authorize(req,key,nonces,clock);
   if(route==='/v1/transport/status'){if(sha!==empty||req.headers['transfer-encoding']||Number(req.headers['content-length']??0)!==0)fail(422,'body_hash');return reply(res,200,{running:Boolean(same(slot?.ident,ident)&&slot.child?.running()&&clock()<ident.deadlineMs),...ident})}
   if(busy)fail(409,'busy');busy=held=true;
   if(route==='/v1/transport/start'||route==='/v1/transport/stop'){
    checkControl(await verifiedJson(req,sha),ident);
    if(route.endsWith('/stop')){
     if(slot&&!same(slot.ident,ident))fail(409,'stale_attempt');
     await cleanup(slot);return reply(res,204)
    }
    if(ident.deadlineMs<=clock()||ident.deadlineMs>clock()+600000)fail(422,'attempt_deadline');
    if(slot?.cleaning)await slot.cleaning;
    if(slot&&same(slot.ident,ident)&&slot.child?.running())return reply(res,200,{running:true,...ident});
    if(slot&&clock()<slot.ident.deadlineMs&&slot.child?.running())fail(409,'active_attempt');
    await cleanup(slot);
    const dir=await fs.mkdtemp(path.join(root,'kantent-railway-'));await fs.chmod(dir,0o700);const s={ident,dir};slot=s;
    try{s.child=await launch({dir,ident});s.timer=setTimeout(()=>{if(slot===s)void cleanup(s).catch(()=>{})},Math.max(1,ident.deadlineMs-clock()));s.timer.unref?.()}catch(e){if(e?.message==='runner_child_cleanup_unverified'){poisoned=true;onFatal()}await cleanup(s);throw e}
    return reply(res,200,{running:true,...ident});
   }
   if(!same(slot?.ident,ident)||!slot.child?.running()||clock()>=ident.deadlineMs)fail(409,'stale_attempt');
   const s=slot;file=await spool(req,sha,s.dir,route);
   if(slot!==s||clock()>=ident.deadlineMs||!s.child.running())fail(409,'stale_attempt');
   await proxy(req,res,s,file,()=>{if(held){held=false;busy=false}});
  }catch(e){if(res.headersSent||res.destroyed){res.destroy();return}reply(res,e.status??503,{error:e.status?e.message:'unavailable'})}
  finally{if(file)await fs.rm(file.file,{force:true}).catch(()=>{});if(held)busy=false}
 });
 return{server,stop:()=>cleanup(slot)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const port=Number(process.env.PORT??8080);
 if(!Number.isSafeInteger(port)||port<1024||port>65535)throw Error('invalid_port');
 const runner=createRailwayRunner({key:process.env.KANTENT_RAILWAY_RUNNER_SHARED_KEY,onFatal:()=>setTimeout(()=>process.exit(1),25)});
 runner.server.listen(port,'0.0.0.0');
 const shutdown=()=>{runner.server.close();runner.stop().finally(()=>process.exit(0))};process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
}
