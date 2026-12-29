import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,createHmac} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {createPrivateRunnerTransport,privateRunnerAvailable} from '../../private-executor/runner-transport.mjs';
import {PrivateCurrentController} from '../../private-executor/current-controller.mjs';
import {PrivateReferenceController} from '../../private-executor/reference-stage-controller.mjs';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {createCurrentHandler} from '../../private-executor/current-service.mjs';
import {SOURCE,digestBytes} from '../../private-executor/reference-stage-store.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),enc=new TextEncoder();
const ORIGIN='https://synthetic-only.up.railway.app',KEY='b'.repeat(64),config={KANTENT_RAILWAY_RUNNER_ORIGIN:ORIGIN,KANTENT_RAILWAY_RUNNER_SHARED_KEY:KEY,KANTENT_RAILWAY_DAILY_START_LIMIT:'3'};
const sha=b=>createHash('sha256').update(b).digest('hex');
const ownerId='kantent_owner',resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp',revision='a'.repeat(64);
function storageFixture(){const map=new Map();return {map,async get(k){return map.get(k)},async put(k,v){map.set(k,structuredClone(v))},async delete(k){map.delete(k)},async setAlarm(){},async transaction(fn){return fn(this)}}}
const idEqual=(a,b)=>a&&b&&JSON.stringify(a)===JSON.stringify(b);
function fixture(makeHandler,{clock=Date.now}={}){
 const nonces=new Set(),calls=[],starts=[];let current=null,handler=null,redirect=false,streams=0;
 const obj={calls,starts,crash(){current=null;handler=null},redirect(){redirect=true},get running(){return !!current},get streams(){return streams},fetch:async(raw,init)=>{
  const u=new URL(raw),h=new Headers(init.headers);assert.equal(u.origin,ORIGIN);assert.equal(init.redirect,'manual');assert.equal(init.cache,'no-store');
  const id={jobDigest:h.get('x-job-digest'),epoch:Number(h.get('x-epoch')),fence:Number(h.get('x-fence')),deadlineMs:Number(h.get('x-kantent-deadline-ms'))};
  const ts=Number(h.get('x-kantent-ts')),nonce=h.get('x-kantent-nonce'),bodySha=h.get('x-kantent-body-sha256');
  // Match the actual gateway freshness window; HMAC still binds the exact integer timestamp.
  assert(Number.isSafeInteger(ts)&&Math.abs(ts*1000-clock())<=60000,'signed timestamp freshness');assert.match(nonce,/^[0-9a-f-]{36}$/);assert(!nonces.has(nonce));nonces.add(nonce);
  const tuple=JSON.stringify([init.method,u.pathname+u.search,id.jobDigest,id.epoch,id.fence,ts,nonce,bodySha]);
  assert.equal(h.get('x-kantent-signature'),createHmac('sha256',KEY).update(tuple).digest('hex'));
  const wasStream=init.body instanceof ReadableStream;if(wasStream)streams++;
  const chunks=[],hash=createHash('sha256');let n=0;
  if(wasStream){const reader=init.body.getReader();for(;;){const p=await reader.read();if(p.done)break;n+=p.value.length;hash.update(p.value);chunks.push(Buffer.from(p.value))}}
  else if(init.body!=null){const b=typeof init.body==='string'?Buffer.from(init.body):Buffer.from(init.body);chunks.push(b);hash.update(b);n=b.length}
  assert.equal(hash.digest('hex'),bodySha);
  if(wasStream)assert.equal(Number(h.get('content-length')),n);
  const body=Buffer.concat(chunks),url='http://container'+u.pathname+u.search;
  calls.push({path:u.pathname,id,wasStream,n});
  if(u.pathname==='/v1/transport/start'){assert.deepEqual(JSON.parse(body.toString()),id);if(current&&!idEqual(current,id))return new Response(null,{status:409});
   if(!current){current=id;starts.push(id);handler=makeHandler(id)}return Response.json({running:true,...id});}
  if(u.pathname==='/v1/transport/status')return Response.json({running:!!idEqual(current,id),...id});
  if(u.pathname==='/v1/transport/stop'){assert.deepEqual(JSON.parse(body.toString()),id);if(current&&!idEqual(current,id))return new Response(null,{status:409});current=null;handler=null;return new Response(null,{status:204})}
  assert(idEqual(current,id));if(redirect){redirect=false;return new Response(null,{status:302,headers:{location:'https://untrusted.example/'}})}
  return handler(new Request(url,{method:init.method,headers:h,...(init.method==='GET'?{}:{body})}));
 }};return obj;
}
test('fixed signed route, exact >16MiB streaming, nonce, deadline, durable start budget, fail-closed origin and no redirect',async()=>{
 let now=Date.now();const clock=()=>now,storage=storageFixture(),ctx={storage};
 // Separate receiver clock deterministically crosses the signed second boundary.
 const remote=fixture(()=>async()=>new Response(null,{status:204}),{clock:()=>clock()+1001});
 const make=()=>createPrivateRunnerTransport(ctx,config,{fetcher:remote.fetch,clock});
 let tr=make();assert.equal(privateRunnerAvailable(ctx,config),true);
 assert.throws(()=>privateRunnerAvailable(ctx,{...config,KANTENT_RAILWAY_RUNNER_ORIGIN:'https://untrusted.example'}));
 assert.throws(()=>privateRunnerAvailable(ctx,{KANTENT_RAILWAY_RUNNER_ORIGIN:ORIGIN}));
 assert.throws(()=>privateRunnerAvailable(ctx,{...config,KANTENT_RAILWAY_DAILY_START_LIMIT:'0'}));
 const id={jobDigest:'c'.repeat(64),epoch:1,fence:1,deadlineMs:now+60000};
 await assert.rejects(()=>tr.start({...id,deadlineMs:now+600001},{}));await tr.start(id,{});assert(await tr.running(id));await tr.start(id,{});assert.equal(remote.starts.length,1);
 tr=make();assert(await tr.running(id));
 await assert.rejects(()=>tr.fetch(id,'http://external/v1/current/result'));
 await assert.rejects(()=>tr.fetch(id,'http://container/v1/current/other'));
 await assert.rejects(()=>tr.fetch(id,'http://container/v1/current/foo/../result'));
 await assert.rejects(()=>tr.fetch(id,'http://container/v1/current/result',{headers:{'x-fence':'7'}}));
 await assert.rejects(()=>tr.fetch({...id,fence:2},'http://container/v1/current/result'));
 remote.redirect();await assert.rejects(()=>tr.fetch(id,'http://container/v1/current/result'));
 const block=Buffer.alloc(1024*1024,7),n=19*block.length,hash=createHash('sha256');for(let i=0;i<19;i++)hash.update(block);
 const digest=hash.digest('hex');let sent=0;const stream=new ReadableStream({pull(c){if(sent++===19)c.close();else c.enqueue(new Uint8Array(block))}});
 await tr.fetch(id,'http://container/v1/current/blob?sha256='+digest,{method:'PUT',headers:{'content-length':String(n)},body:stream});
 assert.equal(remote.streams,1);assert.equal(remote.calls.at(-1).n,n);
 // No unbound streaming URL, no caller-supplied authorization/signature.
 await assert.rejects(()=>tr.fetch(id,'http://container/v1/current/init',{method:'POST',headers:{'content-length':'1'},body:new ReadableStream({start(c){c.close()}})}));
 await assert.rejects(()=>tr.fetch(id,'http://container/v1/current/result',{headers:{authorization:'Bearer synthetic-not-forwarded'}}));
 now=id.deadlineMs+1;assert.equal(await tr.running(id),false);await tr.stop();assert.equal(remote.running,false);
 for(const fence of [2,3]){const x={...id,fence,deadlineMs:now+60000};await make().start(x,{});await make().stop()}
 const before=remote.calls.length;
 await assert.rejects(()=>make().start({...id,fence:4,deadlineMs:now+60000},{}),/daily_start_limit/);assert.equal(remote.calls.length,before);
});
async function dbFixture(t){
 const mf=new Miniflare({workers:[{config:{name:'signed-runner-local',compatibilityDate:'2026-12-17',manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},env:{JOBS:{type:'d1',id:'signed-runner-local'},ARTIFACTS:{type:'r2'}}}}]});
 t.after(()=>mf.dispose());const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',f),'utf8')).replace(/^--.*$/gm,'');for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();}
 const expiry=Date.now()+600000;
 await db.prepare('INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)').bind(ownerId,'fixture-credential','fixture-public').run();
 await db.prepare('INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)').bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:owner.oauth.scopes};
 return {db,bucket,owner,actor};
}
test('actual Workerd D1/R2 and current native private HTTP through signed external adapter: retry, cold resume, exact one commit',async t=>{
 const {db,bucket,owner,actor}=await dbFixture(t),store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision});
 const source=await store.seed({version:1,ownerId,sourceRevision:revision,entries:[]});
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-external-native-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const storage=storageFixture(),ctx={storage},env={...config,KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{}};
 const remote=fixture(()=>createCurrentHandler({root:local,release:async()=>({sourceRevision:revision,releaseCommit:'a'.repeat(40),root,runtime:{}})}));
 const make=()=>new PrivateCurrentController(ctx,env,{runnerFetch:remote.fetch}),req={name:'update_production_plan',args:{date:'2026-12-28',language:'ru',title:'External synthetic draft only'},expectedSourceDigest:source};
 let c=make(),q=await c.enqueue(owner,req);assert.equal(q.state,'queued');
 await c.tick();assert.equal(remote.starts.length,1);remote.crash();c=make();
 for(let i=0;i<200&&await c.active();i++){await c.tick();if(i===3)c=make();await new Promise(r=>setTimeout(r,30))}
 assert.equal(await c.active(),undefined);const r=await c.status(owner,q.jobDigest,'kantent.manage');assert.equal(r.state,'committed',JSON.stringify(r));
 assert.equal(r.value.episode.title,req.args.title);assert.equal(remote.starts.length,2);assert.equal(remote.running,false);
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM kantent_canonical_jobs').first()).n,1);
 assert.equal((await store.current()).digest,r.receipt.nextDigest);
});
test('actual historical D1/R2 controller signed transport, fixed manifest and one synthetic fenced reference readback',async t=>{
 const {db,bucket,owner}=await dbFixture(t),prefix='parity/synthetic-test/'+'a'.repeat(64)+'/',episode='synthetic-reference';
 const contents=Object.fromEntries(['authored.json','production-episode.json','cue-timeline.json','captions.srt','voice.mp3','video.mp4'].map(n=>[n,enc.encode('synthetic fixture '+n)])),files=[];
 for(const [i,name] of Object.keys(contents).entries()){
  const body=contents[name],sha256=await digestBytes(body),bytes=body.length,relativePath=i===0?'content/episodes/'+episode+'.json':i===4?'public/generated/'+episode+'/instagram/voice.mp3':'review/'+episode+'/instagram/'+name,d={name,relativePath,sha256,bytes};
  if(i<4){d.key=prefix+name;await bucket.put(d.key,body)}else{const key=prefix+(i===4?'voice':'video')+'.parts/0000-'+sha256;d.parts=[{index:0,key,bytes,sha256}];await bucket.put(key,body)}files.push(d);
 }
 const manifest={schemaVersion:1,state:'complete-private-reference-pack',sourceRevision:SOURCE,sourceTreeClean:true,verifiedEveryPart:true,verifiedWholeMedia:true,approvalManifestSha256:'e'.repeat(64),canonicalContentHash:'a'.repeat(64),authoredCanonicalHash:'f'.repeat(64),logicalFiles:6,files,totalSourceBytes:files.reduce((n,f)=>n+f.bytes,0),storageObjectsBeforeManifest:6};
 const raw=enc.encode(JSON.stringify(manifest)),manifestSha=await digestBytes(raw),key=prefix+'manifest.json';await bucket.put(key,raw);
 const runtime='c'.repeat(64),assets='d'.repeat(64),env={...config,KANTENT_PRIVATE_PREVIEW_STAGE:'1',KANTENT_PRIVATE_REFERENCE_KEY:key,KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256:manifestSha,KANTENT_PRIVATE_PREVIEW_RUNTIME_DIGEST:runtime,KANTENT_PRIVATE_PREVIEW_ASSETS_SHA256:assets,JOBS:db,ARTIFACTS:bucket};
 const out={preview:enc.encode('synthetic not MP4'),qa:enc.encode('{"synthetic":true}')},refs=Object.fromEntries(Object.entries(out).map(([name,b])=>[name,{sha256:sha(b),bytes:b.length}]));
 const remote=fixture(id=>{const uploads=new Set();return async req=>{
  const u=new URL(req.url);if(u.pathname==='/healthz')return Response.json({ready:true,sourceRevision:SOURCE,runtimeDigest:runtime,assetsManifestSha256:assets});
  assert.equal(req.headers.get('x-manifest-sha256'),manifestSha);
  if(u.pathname==='/v1/preview/input'){const name=u.searchParams.get('name');assert.deepEqual(new Uint8Array(await req.arrayBuffer()),name==='manifest.json'?raw:contents[name]);uploads.add(name);return new Response(null,{status:204})}
  if(u.pathname==='/v1/preview'){assert.equal(uploads.size,7);assert.deepEqual(await req.json(),{variant:'historical-off'});return Response.json({state:'complete',jobDigest:id.jobDigest,epoch:id.epoch,fence:id.fence,...refs})}
  const name=u.searchParams.get('name');return new Response(out[name],{headers:{'content-length':String(refs[name].bytes),'x-artifact-sha256':refs[name].sha256}});
 }});
 const storage=storageFixture(),ctx={storage};let c=new PrivateReferenceController(ctx,env,{runnerFetch:remote.fetch});const q=await c.enqueue(owner);assert.equal(q.state,'queued');
 for(let i=0;i<14;i++){await c.tick();if(i===3)c=new PrivateReferenceController(ctx,env,{runnerFetch:remote.fetch});if((await c.status(owner,q.digest)).state==='verified')break}
 const r=await c.status(owner,q.digest);assert.equal(r.state,'verified');assert.equal(r.receipt.quality,'not-verified');assert.equal(r.receipt.preview.sha256,refs.preview.sha256);assert.equal(remote.starts.length,1);assert.equal(remote.running,false);
});
test('actual Workerd FixedLengthStream transport preserves Content-Length and exact digest',async t=>{
 const entry=path.join(root,'cloud/private-executor/runner-transport.mjs');
 const script=`import {createPrivateRunnerTransport} from ${JSON.stringify(entry)};
 export default {async fetch(){const m=new Map(),storage={get:async k=>m.get(k),put:async(k,v)=>m.set(k,v),delete:async k=>m.delete(k),transaction:async fn=>fn(storage)};
 const config={KANTENT_RAILWAY_RUNNER_ORIGIN:'https://synthetic-only.up.railway.app',KANTENT_RAILWAY_RUNNER_SHARED_KEY:'b'.repeat(64)};
 const id={jobDigest:'c'.repeat(64),epoch:1,fence:1,deadlineMs:Date.now()+60000},bytes=new Uint8Array(2*1024*1024).fill(9),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 const tr=createPrivateRunnerTransport({storage},config,{fetcher:async(url,init)=>{const r=new Request(url,init);if(url.endsWith('/start')){await r.arrayBuffer();return Response.json({running:true,...id})}if(r.headers.get('content-length')!==String(bytes.length))throw Error('missing actual fixed content length');const b=new Uint8Array(await r.arrayBuffer());if(b.length!==bytes.length||b[0]!==9||b.at(-1)!==9||r.headers.get('x-kantent-body-sha256')!==hash)throw Error('bad stream');return new Response(null,{status:204})}});
 await tr.start(id,{});const body=new ReadableStream({start(c){c.enqueue(bytes.subarray(0,101));c.enqueue(bytes.subarray(101));c.close()}});const result=await tr.fetch(id,'http://container/v1/current/blob?sha256='+hash,{method:'PUT',headers:{'content-length':String(bytes.length)},body,signal:AbortSignal.timeout(10000)});return Response.json({status:result.status,fixed:typeof FixedLengthStream==='function'})}};`;
 const bundle=await build({stdin:{contents:script,resolveDir:root},bundle:true,format:'esm',platform:'browser',write:false});
 const mf=new Miniflare({workers:[{config:{name:'signed-fixed-length',compatibilityDate:'2026-12-17',manifest:{mainModule:'worker.mjs',modulesRoot:root,modules:{'worker.mjs':{type:'esm',contents:bundle.outputFiles[0].text}}}}}]});
 t.after(()=>mf.dispose());const r=await mf.dispatchFetch('https://fixture.local');assert.equal(r.status,200,await r.clone().text());assert.deepEqual(await r.json(),{status:204,fixed:true});
});
