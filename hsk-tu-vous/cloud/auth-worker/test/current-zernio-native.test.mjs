import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';
import {fileURLToPath} from 'node:url';import {Miniflare} from 'miniflare';
import {zernioFixture} from '../../integrations/current-zernio-fixture.mjs';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {PrivateCurrentController} from '../../private-executor/current-controller.mjs';
import {createCurrentHandler} from '../../private-executor/current-service.mjs';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
test('actual Workerd D1/R2 fenced private Container original Zernio readback commits exact delta; replay never GETs or posts again',async t=>{
 const fixture=await zernioFixture(t),opts=fixture.options,ownerId=opts.job.ownerId,revision=opts.manifest.sourceRevision;
 const mf=new Miniflare({workers:[{config:{name:'kantent-current-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'current-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const file of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await fs.readFile(path.join(source,'cloud/migrations',file),'utf8')).replace(/^--.*$/gm,'');for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const expiry=Date.now()+600000;
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture-credential','fixture-public').run();
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:owner.oauth.scopes},store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision});
 for(const e of opts.manifest.entries)await store.putBlob({ownerId,sha256:e.sha256,bytes:await opts.loadBlob(ownerId,e.sha256,e.bytes)});
 const d=await store.seed(opts.manifest);
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-zernio-current-native-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const data=new Map();let handler;
 const container={running:false,start(){this.running=true;handler=createCurrentHandler({root:local,release:async()=>({sourceRevision:revision,releaseCommit:'a'.repeat(40),root:fixture.w,runtime:{}})})},async destroy(){this.running=false;handler=null},async setInactivityTimeout(){},
  getTcpPort(port){assert.equal(port,8080);return{fetch:(url,init)=>handler(new Request(url,{...init,...(init?.body instanceof ReadableStream?{duplex:'half'}:{})}))}}};
 const storage={async get(k){return data.get(k)},async put(k,v){data.set(k,structuredClone(v))},async delete(k){data.delete(k)},async setAlarm(){},async transaction(fn){return fn(this)}},ctx={container,storage};
 const env={KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,KANTENT_ZERNIO_DESTINATIONS_SHA256:opts.destinationsSha256,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{},...opts.env};
 const make=()=>new PrivateCurrentController(ctx,env,{zernioFetch:opts.fetcher});let c=make();
 const req={name:opts.job.name,args:opts.job.args,expectedSourceDigest:d};
 const readOnly={...owner,oauth:{...owner.oauth,scopes:['kantent.read']}};
 await assert.rejects(()=>c.enqueue(readOnly,req));assert.equal(fixture.calls.length,0);
 const queued=await c.enqueue(owner,req);assert.equal(queued.state,'queued');assert.equal(container.running,false);
 async function drain(){for(let i=0;i<250;i++){if(!await c.active())return;await c.tick();await new Promise(r=>setTimeout(r,50));}throw Error('controller-not-drained')}
 await drain();
 const result=await c.status(owner,queued.jobDigest,'kantent.manage');assert.equal(result.state,'committed');assert.equal(result.value.publicationDispatched,false);assert.equal(result.value.providerEvidence,'worker-verified-existing-GET');
 assert.equal(fixture.calls.length,1);assert.equal(result.value.publications.records[0].platforms[0].status,'published');
 const head=await store.current();assert.notEqual(head.digest,d);
 const relative=path.relative(fixture.w,path.join(fixture.folder,'publications.json')),entry=head.manifest.entries.find(e=>e.path===relative);
 const rows=JSON.parse(new TextDecoder().decode(await store.readBlob(ownerId,entry.sha256,entry.bytes)));assert.equal(rows.records[0].platforms[0].postId,'1'.repeat(24));assert.equal(rows.records[0].platforms[0].status,'published');
 assert(result.receipt.delta.every(e=>!e.deleted&&!e.path.endsWith('approval.json')));assert(result.receipt.delta.some(e=>e.path===relative));
 c=make();assert.equal((await c.status(owner,queued.jobDigest,'kantent.manage')).receipt.nextDigest,head.digest);
 assert.equal((await c.enqueue(owner,req)).reason,'source_snapshot_changed');assert.equal(fixture.calls.length,1);
});
