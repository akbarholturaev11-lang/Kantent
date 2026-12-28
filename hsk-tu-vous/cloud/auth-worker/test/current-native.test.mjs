import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {Miniflare} from 'miniflare';
import {fileURLToPath} from 'node:url';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {PrivateCurrentController} from '../../private-executor/current-controller.mjs';
import {createCurrentHandler} from '../../private-executor/current-service.mjs';
import {verifiedSnapshotWeb} from '../../private-executor/canonical-snapshot-contract.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),ownerId='kantent_owner',revision='a'.repeat(64);
const resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
test('actual workerd D1/R2 current native transport + fixed stdio snapshot restore/receipt/restart',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'kantent-current-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'current-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',f),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture-credential','fixture-public').run();
 const expiry=Date.now()+600000;
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:owner.oauth.scopes};
 const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision});
 const initial={version:1,ownerId,sourceRevision:revision,entries:[]};const d=await store.seed(initial);
 assert.equal(d,(await verifiedSnapshotWeb(initial)).digest);
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-current-native-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const data=new Map();let handler;
 const container={running:false,start(){this.running=true;handler=createCurrentHandler({root:local,release:async()=>({sourceRevision:revision,root,runtime:{}})});},async destroy(){this.running=false;handler=null},async setInactivityTimeout(){},
  getTcpPort(port){assert.equal(port,8080);return{fetch:(url,init)=>handler(new Request(url,init))}}};
 const ctx={container,storage:{async get(k){return data.get(k)},async put(k,v){data.set(k,structuredClone(v))},async delete(k){data.delete(k)},async setAlarm(){}}};
 const env={KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{}};
 let c=new PrivateCurrentController(ctx,env);
 const input={date:'2026-12-28',language:'ru'};
 async function drain(){for(let i=0;i<60;i++){if(!await c.active())return;await c.tick();await new Promise(r=>setTimeout(r,60));}throw Error('controller-not-drained')}
 const read=await c.enqueue(owner,{name:'get_production_plan',args:input});assert.equal(read.state,'queued');
 const queuedReference=()=>db.prepare('INSERT INTO cloud_reference_preview_jobs(owner,epoch,digest,request_json,grant_id,grant_client,grant_resource,deadline_ms) VALUES(?,?,?,?,?,?,?,?)').bind(ownerId,1,'d'.repeat(64),JSON.stringify({tag:'reference-render-v1'}),'fixture-grant','fixture-client',resource,Date.now()+60000).run();
 await assert.rejects(queuedReference,/current_lane_active/);await drain();
 assert.equal((await c.status(owner,read.jobDigest,'kantent.read')).state,'committed');
 await queuedReference();assert.equal((await c.enqueue(owner,{name:'get_video_status',args:input})).reason,'reference_lane_busy');
 await db.prepare("UPDATE cloud_reference_preview_jobs SET status='failed' WHERE digest=?").bind('d'.repeat(64)).run();
 const write=await c.enqueue(owner,{name:'update_production_plan',args:{...input,title:'Native current source durable fixture'},expectedSourceDigest:d});assert.equal(write.state,'queued');await drain();
 const result=await c.status(owner,write.jobDigest,'kantent.read');assert.equal(result.state,'committed');assert.equal(result.value.episode.title,'Native current source durable fixture');
 assert.equal(result.receipt.delta.length,2);assert.notEqual(result.receipt.nextDigest,d);
 assert.equal((await c.enqueue(owner,{name:'update_production_plan',args:{...input,title:'Stale'},expectedSourceDigest:d})).reason,'source_snapshot_changed');
 c=new PrivateCurrentController(ctx,env); // new controller, stopped container, persistent D1/R2 intact
 const after=await c.enqueue(owner,{name:'get_production_plan',args:input});assert.equal(after.state,'queued');await drain();
 assert.equal((await c.status(owner,after.jobDigest,'kantent.read')).value.episode.title,'Native current source durable fixture');
 const persisted=await store.current();assert.equal(persisted.digest,result.receipt.nextDigest);
 const replay=await store.statusByDigest(write.jobDigest);assert.deepEqual(replay.receipt,result.receipt);
 const objectList=await bucket.list({prefix:'canonical/private/v1/'+ownerId+'/'});assert.ok(objectList.objects.length>=5);
 await db.prepare('UPDATE kantent_owner SET consent_epoch=2 WHERE id=?').bind(ownerId).run();
 assert.equal(await c.status(owner,write.jobDigest,'kantent.read'),null);
});
