import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';
import {ReferenceStageStore,stageRequest,digestBytes,publicStage,SOURCE} from '../../private-executor/reference-stage-store.mjs';
import {readVerifiedObject,saveOutput,PrivateReferenceController} from '../../private-executor/reference-stage-controller.mjs';
const enc=new TextEncoder(),ownerId='kantent_owner',resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const cfg={KANTENT_PRIVATE_PREVIEW_STAGE:'1',KANTENT_PRIVATE_REFERENCE_KEY:'parity/synthetic-test/'+'a'.repeat(64)+'/manifest.json',
 KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256:'b'.repeat(64),KANTENT_PRIVATE_PREVIEW_RUNTIME_DIGEST:'c'.repeat(64),KANTENT_PRIVATE_PREVIEW_ASSETS_SHA256:'d'.repeat(64)};
const request=stageRequest(cfg);
const ctx=(id='test-manage',scopes=['kantent.read','kantent.manage'])=>({verifiedOwner:true,ownerId,epoch:0,oauth:{grantId:id,clientId:'synthetic-client',resource,scopes,expiresMs:Date.now()+300000,deadlineMs:Date.now()+300000}});
async function init(t){
 const mf=new Miniflare({workers:[{config:{name:'reference-preview-local',compatibilityDate:'2026-12-17',manifest:{mainModule:'fixture.mjs',modulesRoot:process.cwd(),modules:{'fixture.mjs':{type:'esm',contents:'export default {fetch(){return new Response("synthetic-local-only")}}'}}},env:{JOBS:{type:'d1',id:'refjobs'},ARTIFACTS:{type:'r2'}}}}]});
 t.after(()=>mf.dispose());const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['../migrations/0002_cloud_owner_auth.sql','../migrations/0005_cloud_reference_preview.sql']){
 const sql=(await readFile(f,'utf8')).replace(/^--.*$/gm,'');for(const stmt of sql.split(/;\s*(?=CREATE |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();}
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter) VALUES('kantent_owner','synthetic-credential','synthetic-key',0)").run();
 for(const [id,scopes] of [['test-manage',['kantent.read','kantent.manage']],['test-read',['kantent.read']]])await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,ownerId,'synthetic-client','https://client.example.test/callback',resource,JSON.stringify(scopes),Date.now(),Date.now()+300000,Date.now()).run();
 return{db,bucket,store:new ReferenceStageStore(db)};
}
test('actual local D1 singleton fenced reference stage, retry and private R2 byte receipt',async t=>{
 const {db,bucket,store}=await init(t);
 assert.throws(()=>stageRequest({...cfg,KANTENT_PRIVATE_PREVIEW_STAGE:'0'}),/stage_unavailable/);
 assert.throws(()=>stageRequest({...cfg,KANTENT_PRIVATE_PREVIEW_ASSETS_SHA256:''}),/stage_unavailable/);
 await assert.rejects(store.enqueue(ctx('test-read',['kantent.read']),request),/manage_required/);
 await assert.rejects(store.enqueue(ctx('test-read'),request),/stage_denied/);
 const owner=ctx(),q=await store.enqueue(owner,request),again=await store.enqueue(owner,request);
 assert.equal(q.digest,again.digest);assert.equal(q.status,'queued');
 await assert.rejects(store.enqueue(owner,{...request,runtimeDigest:'e'.repeat(64)}));
 assert.equal((await db.prepare('SELECT count(*) n FROM cloud_reference_preview_jobs').first()).n,1);
 const row=await store.active();const claims=await Promise.all([store.claim(row),store.claim(row)]);
 assert.equal(claims.filter(Boolean).length,1);const first=claims.find(Boolean);
 await db.prepare('UPDATE cloud_reference_preview_jobs SET lease_until_ms=0 WHERE digest=?').bind(first.digest).run();
 await assert.rejects(store.transition(first,'verifying',1),/stage_stale/);
 const second=await store.claim(await store.active());assert.equal(second.attempts,2);assert.equal(second.fence,2);
 assert.equal(await store.renew(first),null);
 let active=second;for(let cursor=1;cursor<=7;cursor++)active=await store.transition(active,cursor===7?'staged':'verifying',cursor);
 active=await store.transition(active,'rendering',7);
 const bodies={preview:enc.encode('synthetic bytes; not MP4'),qa:enc.encode('{"synthetic":true}')};
 const refs={};for(const [name,body] of Object.entries(bodies))refs[name]={sha256:await digestBytes(body),bytes:body.byteLength};
 const fetcher=async(url,opts)=>{assert.equal(opts.headers['X-Fence'],'2');const name=new URL(url).searchParams.get('name');return new Response(bodies[name],{headers:{'Content-Length':String(refs[name].bytes),'X-Artifact-SHA256':refs[name].sha256}})};
 const allowed=async()=>!!await store.renew(active);
 const preview=await saveOutput(bucket,fetcher,active,'preview',refs.preview,allowed);
 assert.deepEqual(await saveOutput(bucket,fetcher,active,'preview',refs.preview,allowed),preview);
 const other=enc.encode('different');const alternate={sha256:await digestBytes(other),bytes:other.length};
 await assert.rejects(saveOutput(bucket,async()=>new Response(other,{headers:{'Content-Length':String(other.length),'X-Artifact-SHA256':alternate.sha256}}),active,'preview',alternate,allowed),/private_object_missing|private_object_hash/);
 const qa=await saveOutput(bucket,fetcher,active,'qa',refs.qa,allowed);
 const receipt={tag:'reference-render-v1',proof:'r2-bytes-verified',preview,qa,quality:'not-verified'};
 await store.transition(active,'verified',7,receipt);
 const saved=publicStage(await store.readOwner(owner,q.digest));assert.equal(saved.state,'verified');assert.equal(saved.receipt.quality,'not-verified');assert.equal(saved.attempts,2);
 assert.equal((await bucket.list()).objects.length,2);assert.equal(await store.active(),null);
 await assert.rejects(store.readOwner(ctx('test-read',['kantent.read']),q.digest),/manage_required/);
 assert.equal(await store.readOwner(ctx('test-read'),q.digest),null);
 const key='reference-stage/v1/0/'+q.digest+'/2/preview';assert.deepEqual(await readVerifiedObject(bucket,key,preview.bytes,preview.sha256,1024),bodies.preview);
 await bucket.put(key,'tampered');await assert.rejects(readVerifiedObject(bucket,key,preview.bytes,preview.sha256,1024));
 console.log(JSON.stringify({actualD1:true,actualR2:true,syntheticInternalTransport:true,attempts:2,objects:2,quality:'not-verified'}));
});
test('actual grant revocation closes private stage and bounded attempts',async t=>{
 const {db,store}=await init(t);const owner=ctx();
 const q=await store.enqueue(owner,request);let row=await store.claim(await store.active());
 await db.prepare("UPDATE kantent_owner_grants SET revoked_ms=? WHERE id='test-manage'").bind(Date.now()).run();
 assert.equal(await store.renew(row),null);assert.equal(await store.readOwner(owner,q.digest),null);
 await assert.rejects(store.transition(row,'verifying',1),/stage_stale/);
 assert.equal((await store.retry(row)).status,'failed');
 assert.equal(await store.active(),null);
});

test('full actual controller orchestration with actual local D1/R2 and synthetic private Container protocol, restart and receipt',async t=>{
 const {db,bucket}=await init(t),prefix='parity/synthetic-test/'+'a'.repeat(64)+'/',episode='synthetic-reference';
 const contents=Object.fromEntries(['authored.json','production-episode.json','cue-timeline.json','captions.srt','voice.mp3','video.mp4'].map(name=>[name,enc.encode('synthetic fixture '+name)]));
 const names=Object.keys(contents),files=[];
 for(const [i,name] of names.entries()){
  const body=contents[name],sha256=await digestBytes(body),bytes=body.length;
  const relativePath=i===0?'content/episodes/'+episode+'.json':i===4?'public/generated/'+episode+'/instagram/voice.mp3':'review/'+episode+'/instagram/'+name;
  const d={name,relativePath,sha256,bytes};
  if(i<4){d.key=prefix+name;await bucket.put(d.key,body)}
  else {const key=prefix+(i===4?'voice':'video')+'.parts/0000-'+sha256;d.parts=[{index:0,key,bytes,sha256}];await bucket.put(key,body)}files.push(d);
 }
 const manifest={schemaVersion:1,state:'complete-private-reference-pack',sourceRevision:SOURCE,sourceTreeClean:true,verifiedEveryPart:true,verifiedWholeMedia:true,
 approvalManifestSha256:'e'.repeat(64),canonicalContentHash:'a'.repeat(64),authoredCanonicalHash:'f'.repeat(64),logicalFiles:6,files,totalSourceBytes:files.reduce((n,f)=>n+f.bytes,0),storageObjectsBeforeManifest:6};
 const raw=enc.encode(JSON.stringify(manifest)),manifestSha=await digestBytes(raw),key=prefix+'manifest.json';await bucket.put(key,raw);
 const env={...cfg,KANTENT_PRIVATE_REFERENCE_KEY:key,KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256:manifestSha,JOBS:db,ARTIFACTS:bucket};
 const outBodies={preview:enc.encode('synthetic preview bytes'),qa:enc.encode('{"synthetic":true}')};
 const refs={};for(const [n,body] of Object.entries(outBodies))refs[n]={sha256:await digestBytes(body),bytes:body.length};
 let uploads=new Map(),starts=0,polls=0,alarms=0,fenceSeen=0;
 const container={running:false,start(opts){assert.equal(opts.enableInternet,false);assert.equal(opts.env.KANTENT_REFERENCE_MANIFEST_SHA256,manifestSha);starts++;this.running=true;uploads=new Map();polls=0;fenceSeen=0;},async destroy(){this.running=false},async setInactivityTimeout(ms){assert.equal(ms,120000)},
 getTcpPort(port){assert.equal(port,8080);return{fetch:async(url,opts)=>{
 const u=new URL(url);assert.equal(u.origin,'http://container');
 if(u.pathname==='/healthz')return Response.json({ready:true,sourceRevision:SOURCE,runtimeDigest:cfg.KANTENT_PRIVATE_PREVIEW_RUNTIME_DIGEST,assetsManifestSha256:cfg.KANTENT_PRIVATE_PREVIEW_ASSETS_SHA256});
 const h=opts.headers;assert.equal(h['X-Manifest-SHA256'],manifestSha);assert.equal(h['X-Epoch'],'0');
 const fence=Number(h['X-Fence']);if(fenceSeen)assert.equal(fence,fenceSeen);else fenceSeen=fence;
 if(u.pathname==='/v1/preview/input'){
  const name=u.searchParams.get('name');assert.deepEqual(opts.body,name==='manifest.json'?raw:contents[name]);uploads.set(name,opts.body);return new Response(null,{status:204});
 }
 if(u.pathname==='/v1/preview'){
  assert.equal(uploads.size,7);assert.deepEqual(JSON.parse(opts.body),{variant:'historical-off'});
  const result={state:polls++?'complete':'running',jobDigest:h['X-Job-Digest'],epoch:0,fence};
  return Response.json(result.state==='complete'?{...result,...refs}:result,{status:result.state==='complete'?200:202});
 }
 if(u.pathname==='/v1/preview/output'){const name=u.searchParams.get('name'),ref=refs[name];return new Response(outBodies[name],{headers:{'content-length':String(ref.bytes),'x-artifact-sha256':ref.sha256}})}
 assert.fail('unexpected container route')
 }}}};
 const controller=new PrivateReferenceController({container,storage:{async setAlarm(){alarms++}}},env);
 const o=ctx(),q=await controller.enqueue(o);assert.equal(q.state,'queued');assert.ok(alarms>0);
 await controller.tick();await controller.tick();await controller.tick();assert.equal(uploads.size,2);
 container.running=false;await controller.tick(); // loss after partial input, same durable job retries with fresh fence.
 for(let i=0;i<15;i++){await controller.tick();const status=await controller.status(o,q.digest);if(status.state==='verified')break}
 const result=await controller.status(o,q.digest);assert.equal(result.state,'verified');assert.equal(result.attempts,2);assert.equal(starts,2);assert.equal(container.running,false);
 assert.equal(result.receipt.preview.sha256,refs.preview.sha256);assert.equal(result.receipt.quality,'not-verified');assert.equal((await bucket.list({prefix:'reference-stage/v1/'})).objects.length,2);
 console.log(JSON.stringify({syntheticContainerProtocol:true,actualD1:true,actualR2:true,restarts:starts-1,logicalFiles:7,privateOutputs:2,quality:'not-verified'}));
});
