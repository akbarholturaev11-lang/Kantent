// Actual Workerd D1/R2 + existing private Container handler and original MCP
// stdio, synthetic state only. No provider access, cloud deployment or cost.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {CURRENT_STATIC_SOURCE_FILES} from '../../../scripts/current-static-source.mjs';
import {controlPolicy,CONTROL_STATE_PATH} from '../../private-executor/canonical-control-policy.mjs';
import {controlCycleAt,controlCycleDeadline,controlJobWeb,controlDeltaContract} from '../../private-executor/canonical-control-job.mjs';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {createCurrentHandler} from '../../private-executor/current-service.mjs';
import {PrivateCurrentController,currentScope,currentInventory} from '../../private-executor/current-controller.mjs';
import {hashBytes,verifiedSnapshotWeb} from '../../private-executor/canonical-snapshot-contract.mjs';
const src=fileURLToPath(new URL('../../../',import.meta.url)),ownerId='kantent_owner',revision='a'.repeat(64),resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const enc=new TextEncoder(),dec=new TextDecoder();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('server-only cycle at Shanghai week boundary and read bucket, exact command scope',async()=>{
 const week=controlPolicy({command:'Haftani tayyorla'}).intent,read=controlPolicy({command:'Holat'}).intent;
 const before=Date.parse('2027-01-03T15:59:59Z'),after=before+1000;
 assert.equal(controlCycleAt(week,before),'week:2027-01-04');
 assert.equal(controlCycleDeadline('week:2027-01-04'),after);
 assert.equal(controlCycleAt(week,after),'week:2027-01-11');
 const m={version:1,ownerId,sourceRevision:revision,entries:[]};
 const args={command:'Holat'},a=await controlJobWeb({manifest:m,epoch:1,args,cycle:controlCycleAt(read,before)}),b=await controlJobWeb({manifest:m,epoch:1,args,cycle:controlCycleAt(read,after)});
 assert.notEqual(a.digest,b.digest);
 assert.equal(currentScope('ai_control',args),'kantent.read');
 assert.equal(currentScope('ai_control',{command:'UZ ishlarini to‘xtat'}),'kantent.manage');
 assert.equal(currentScope('ai_control',{command:'Holat',ownerId} ),null);
 assert.equal(currentScope('ai_control',{command:'Holat',controlCycle:'state'}),null);
 assert.equal(currentInventory().find(x=>x.name==='ai_control').effect,'dynamic');
 assert.throws(()=>controlDeltaContract(m,[{path:'content/calendar.json',previous:null,bytes:1,sha256:'b'.repeat(64)}]));
});
test('actual D1/R2 native private control read, pause/resume CAS, week reuse and revocation, no provider',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'kantent-owner-control-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'owner-control-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await fs.readFile(path.join(src,'cloud/migrations',f),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const expiry=Date.now()+600000;
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'synthetic-credential','synthetic-public').run();
 async function addOwner(grantId,scopes){
  const clientId='client-'+grantId;
  await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind(grantId,ownerId,clientId,'https://fixture.example.test/callback',resource,JSON.stringify(scopes),Date.now(),expiry,Date.now()).run();
  return {verifiedOwner:true,ownerId,epoch:1,oauth:{grantId,clientId,resource,expiresMs:expiry,deadlineMs:expiry,scopes}};
 }
 const manage=await addOwner('_synthetic-manage',['kantent.read','kantent.manage']),read=await addOwner('-synthetic-read',['kantent.read']);
 const actor={verified:true,ownerId,epoch:1,grantId:manage.oauth.grantId,clientId:manage.oauth.clientId,resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:manage.oauth.scopes};
 const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision});
 const entries=[];
 async function overlay(p,value){
  const bytes=enc.encode(JSON.stringify(value)),sha256=await hashBytes(bytes);
  await bucket.put('canonical/private/v1/'+ownerId+'/blobs/'+sha256,bytes);entries.push({path:p,bytes:bytes.length,sha256});
 }
 await overlay('content/calendar.json',{timezone:'Asia/Shanghai',items:[{id:'synthetic-control',date:controlCycleAt(controlPolicy({command:'Haftani tayyorla'}).intent).slice(5),contentType:'lesson',episodeFile:'episodes/synthetic-control.json',status:'planned'}]});
 await overlay('content/publication-destinations.json',{videoDestinations:{ru:{platforms:{}},tg:{platforms:{}},uz:{platforms:{}}}});
 await overlay('content/weekly-autopilot.json',{run:{languages:['ru','tg','uz']},enabled:false,approval:{standingOwnerApproval:false},publishTimes:{default:{}}});
 await overlay('content/feedback/publications.json',{schemaVersion:1,records:[]});
 await overlay('content/hook-lab.json',{policy:{primaryDecisionWindow:'7d',earlySignalWindow:'24h',analysisLookbackDays:30,discoveryPilot:{enabled:false},minimumPostsPerFormat:3,minimumViewsPerPost:500}});
 const manifest={version:1,ownerId,sourceRevision:revision,entries},initial=await store.seed(manifest);assert.equal(initial,(await verifiedSnapshotWeb(manifest)).digest);
 const local=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-current-control-'));
 t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const releaseRoot=path.join(local,'release');await fs.mkdir(releaseRoot);
 for(const n of ['scripts','src'])await fs.cp(path.join(src,n),path.join(releaseRoot,n),{recursive:true});
 for(const n of ['package.json','package-lock.json','tsconfig.json','remotion.config.ts'])await fs.copyFile(path.join(src,n),path.join(releaseRoot,n));
 for(const n of CURRENT_STATIC_SOURCE_FILES){await fs.mkdir(path.dirname(path.join(releaseRoot,n)),{recursive:true});await fs.copyFile(path.join(src,n),path.join(releaseRoot,n))}
 await fs.symlink(await fs.realpath(path.join(src,'node_modules')),path.join(releaseRoot,'node_modules'),'dir');
 const scratch=path.join(local,'scratch');await fs.mkdir(scratch);
 const release=async()=>({sourceRevision:revision,releaseCommit:'a'.repeat(40),root:releaseRoot,runtime:{}});
 const data=new Map();let handler,revocationGrant=null;
 const container={running:false,start(opts){assert.equal(opts.enableInternet,false);this.running=true;handler=createCurrentHandler({root:scratch,release})},
  async destroy(){this.running=false;handler=null},async setInactivityTimeout(){},
  getTcpPort(port){assert.equal(port,8080);return {fetch:async(url,init)=>{
   // After native run has been admitted, revoke the actual initiating grant
   // before the subsequent D1 receipt commit/poll.
   const r=await handler(new Request(url,{...init,...(init?.body instanceof ReadableStream?{duplex:'half'}:{})}));
   if(revocationGrant&&url.endsWith('/run')){
    const g=revocationGrant;revocationGrant=null;
    await db.prepare('UPDATE kantent_owner_grants SET revoked_ms=? WHERE id=?').bind(Date.now(),g).run();
    // Real container.destroy() stops its process. This in-process fixture cannot
    // kill a shared Node process: join only its already-started local attempt
    // after revocation, before cleanup. No DO or D1 commit is performed here.
    const until=Date.now()+30000;let status=r.status;
    while(status===202&&Date.now()<until){
     await sleep(25);status=(await handler(new Request(url,{method:'POST',headers:init.headers}))).status;
    }
    assert.notEqual(status,202,'revoked fixture attempt still writing local scratch');
   }
   return r;
  }}}
 };
 const storage={async get(k){return data.get(k)},async put(k,v){data.set(k,structuredClone(v))},async delete(k){data.delete(k)},async setAlarm(){},async transaction(fn){return fn(this)}};
 const ctx={container,storage},env={KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{}};
 let c=new PrivateCurrentController(ctx,env);
 const enqueue=(o,command,digest)=>c.enqueue(o,{name:'ai_control',args:{command},...(digest?{expectedSourceDigest:digest}:{})});
 async function drain(){for(let i=0;i<160;i++){if(!await c.active())return;await c.tick();await sleep(25)}assert.fail('private control did not finish')}
 async function complete(o,cmd,digest){const q=await enqueue(o,cmd,digest);assert.equal(q.state,'queued');await drain();const r=await c.status(o,q.jobDigest,'kantent.read');assert.equal(r.state,'committed');return r}
 await assert.rejects(()=>enqueue(read,'UZ ishlarini to‘xtat',initial),/store-context/);
 await assert.rejects(()=>c.enqueue(manage,{name:'ai_control',args:{command:'Davom et',source:'owner'},expectedSourceDigest:initial}),/current_policy_unavailable/);
 assert.equal((await enqueue(manage,'UZ ishlarini to‘xtat','c'.repeat(64))).reason,'source_snapshot_changed');
 const readResult=await complete(read,'Holat va sarf');
 assert.equal(readResult.value.readOnly,true);assert.equal(readResult.value.authority,'authorized-owner-agent');assert.equal(readResult.value.directQuoteVerified,false);
 assert.deepEqual(readResult.value.paused,[]);assert.equal(readResult.value.spend,null);assert.equal(readResult.receipt.nextDigest,initial);assert.deepEqual(readResult.receipt.delta,[]);
 assert.equal((await store.current()).digest,initial);
 // Actual D1 persisted receipt becomes stale at its explicitly bounded
 // freshness time. Simulated JS time controls only disclosure, never D1 SQL.
 const originalNow=Date.now;try{
  Date.now=()=>readResult.value.freshnessUntilMs+1;
  const stale=await c.status(read,readResult.receipt.jobDigest,'kantent.read');
  assert.equal(stale.reason,'owner_control_cycle_expired');assert.equal(stale.value,undefined);
 }finally{Date.now=originalNow}
 const paused=await complete(manage,'UZ ishlarini to‘xtat',initial);
 assert.equal(paused.value.remotePostsChanged,false);assert.deepEqual(paused.value.paused,['uz']);assert.equal(paused.receipt.delta.length,1);
 assert.equal(paused.receipt.delta[0].path,CONTROL_STATE_PATH);assert.equal(paused.receipt.delta[0].previous,null);
 assert.equal((await c.status(read,paused.receipt.jobDigest,'kantent.read')).reason,'manage_required_for_draft_receipt');
 const pausedHead=await store.current(),entry=pausedHead.manifest.entries.find(e=>e.path===CONTROL_STATE_PATH);
 assert.equal(pausedHead.digest,paused.receipt.nextDigest);assert.deepEqual(JSON.parse(dec.decode(await store.readBlob(ownerId,entry.sha256,entry.bytes))).paused,['uz']);
 // Fresh DO instance, restored R2 state and actual original read/resume.
 c=new PrivateCurrentController(ctx,env);
 assert.deepEqual((await complete(read,'Holat')).value.paused,['uz']);
 const resumed=await complete(manage,'Davom et',pausedHead.digest);
 assert.deepEqual(resumed.value.paused,[]);assert.equal(resumed.receipt.delta[0].previous,entry.sha256);
 const week=await complete(manage,'Haftani tayyorla',resumed.receipt.nextDigest);
 assert.equal(week.value.mode,'inventory');assert.equal(week.value.remotePostsChanged,false);assert.deepEqual(week.value.counts,{'source-required':9});
 assert.equal(week.receipt.controlCycle,'week:'+week.value.weekStart);assert.equal(week.receipt.delta[0].path,CONTROL_STATE_PATH);
 const replay=await complete(manage,'Haftani tayyorla',week.receipt.nextDigest);
 assert.deepEqual(replay.receipt.delta,[]);assert.equal(replay.receipt.nextDigest,week.receipt.nextDigest);
 const before=await store.current();
 // Actual grant revocation after private run starts prevents durable mutation.
 const revocable=await addOwner('synthetic-revoked',['kantent.read','kantent.manage']);
 const q=await enqueue(revocable,'TJ ishlarini to‘xtat',before.digest);assert.equal(q.state,'queued');
 revocationGrant=revocable.oauth.grantId;await drain();assert.equal((await store.current()).digest,before.digest);
 const revoked=await db.prepare('SELECT state FROM kantent_canonical_jobs WHERE owner=? AND digest=?').bind(ownerId,q.jobDigest).first();
 assert.notEqual(revoked.state,'committed');
 assert.equal((await c.status(manage,week.receipt.jobDigest,'kantent.read')).value.mode,'inventory');
});
