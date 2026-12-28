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
import {once} from 'node:events';
import {createRailwayRunner} from '../../private-executor/railway-serve.mjs';
import {createPreviewServer} from '../../private-executor/serve.mjs';
test('actual signed Worker transport + real Railway wrapper HTTP + original current private supervisor native D1/R2 cold resume and single commit',async t=>{
 const {db,bucket,owner,actor}=await dbFixture(t),store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision});
 const source=await store.seed({version:1,ownerId,sourceRevision:revision,entries:[]});
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-signed-wrapper-combined-'));
 let starts=0,stops=0,child,kill;
 const launch=async({dir})=>{starts++;child=createPreviewServer({scratch:dir,currentHandler:createCurrentHandler({root:dir,release:async()=>({sourceRevision:revision,releaseCommit:'a'.repeat(40),root,runtime:{}})})});
  child.listen(0,'127.0.0.1');await once(child,'listening');const s=child;let closed=false;
  const stop=async()=>{if(closed)return;closed=true;stops++;s.closeAllConnections();await new Promise(r=>s.close(r))};kill=stop;
  return{port:s.address().port,running:()=>s.listening,stop};
 };
 const gateway=createRailwayRunner({key:KEY,launch,root:local});
 gateway.server.listen(0,'127.0.0.1');await once(gateway.server,'listening');
 t.after(async()=>{await gateway.stop();gateway.server.closeAllConnections();await new Promise(r=>gateway.server.close(r));await fs.rm(local,{recursive:true,force:true,maxRetries:4})});
 const loopback='http://127.0.0.1:'+gateway.server.address().port;
 const runnerFetch=(raw,init)=>{const u=new URL(raw);assert.equal(u.origin,ORIGIN);return fetch(loopback+u.pathname+u.search,init)};
 const storage=storageFixture(),ctx={storage},env={...config,KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{}};
 const make=()=>new PrivateCurrentController(ctx,env,{runnerFetch}),req={name:'update_production_plan',args:{date:'2026-12-28',language:'ru',title:'Synthetic combined wrapper draft only'},expectedSourceDigest:source};
 let c=make();const q=await c.enqueue(owner,req);assert.equal(q.state,'queued');await c.tick();assert.equal(starts,1);
 await kill();c=make(); // actual wrapper observes original child gone and retires exact fence
 for(let i=0;i<200&&await c.active();i++){await c.tick();if(i===3)c=make();await new Promise(r=>setTimeout(r,35))}
 assert.equal(await c.active(),undefined);const r=await c.status(owner,q.jobDigest,'kantent.manage');assert.equal(r.state,'committed',JSON.stringify(r));
 assert.equal(r.value.episode.title,req.args.title);assert.equal(starts,2);assert.equal(stops,2);
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM kantent_canonical_jobs').first()).n,1);assert.equal((await store.current()).digest,r.receipt.nextDigest);
 console.log(JSON.stringify({actualWrapperHTTP:true,actualOriginalSupervisor:true,actualWorkerdD1R2:true,starts,stops,canonicalJobs:1,live:false}));
});
