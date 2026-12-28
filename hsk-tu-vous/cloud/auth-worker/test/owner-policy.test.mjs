import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {PrivateCurrentController} from '../../private-executor/current-controller.mjs';
import {createCurrentHandler} from '../../private-executor/current-service.mjs';
import {hashBytes} from '../../private-executor/canonical-snapshot-contract.mjs';
import {validateOwnerPolicyArgs,ownerPolicyLedger,verifyOwnerPolicyLedger} from '../../../scripts/owner-policy-contract.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),ownerId='kantent_owner',revision='a'.repeat(64);
const resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const text='  Agent-supplied synthetic wording (not an owner quote)  ';
test('delegated policy arguments have no authority proof or arbitrary paths and bind locale/scope',()=>{
 const c={ownerWording:text,rule:'  use one clear CTA ',language:'ru'};
 assert.equal(ownerPolicyLedger('record_cta_correction',c),'content/cta-lab.json');
 assert.equal(ownerPolicyLedger('record_hook_correction',{...c,language:'uz'}),'content/locales/uz/hook-lab.json');
 for(const extra of [{source:'owner'},{ownerConfirmed:true},{ownerId:'kantent_owner'},{delegatedJobDigest:'a'.repeat(64)},{ledgerPath:'content/calendar.json'},{scope:{type:'episode',episodeId:'../calendar'}},{scope:{type:'series',source:'owner'}}])
  assert.throws(()=>validateOwnerPolicyArgs('record_cta_correction',{...c,...extra}),/owner_policy_input/);
 assert.throws(()=>validateOwnerPolicyArgs('record_hook_correction',{...c,scope:{type:'series'}}),/owner_policy_input/);
 assert.throws(()=>verifyOwnerPolicyLedger({name:'record_cta_correction',args:c,jobDigest:'a'.repeat(64),before:{revision:1,corrections:[]},after:{revision:2,corrections:[{source:'owner-correction'}]}}),/owner_policy_provenance/);
});
test('actual Workerd D1/R2 + original MCP stdio: exact delegated CTA/hook ledger only, immutable replay, no owner quotation',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'kantent-policy-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'policy-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',f),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture-credential','fixture-public').run();
 const expiry=Date.now()+600000;
 for(const [id,scopes] of [['fixture-grant',['kantent.read','kantent.manage']],['fixture-read',['kantent.read']]])await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,ownerId,'fixture-client','https://fixture.example.test/callback',resource,JSON.stringify(scopes),Date.now(),expiry,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:owner.oauth.scopes};
 const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision});
 // Source fixture contains correct historical owner ledgers. Seed immutable copies
 // rather than treating static fallback as real owner state.
 const entries=[],original=new Map();
 for(const p of ['content/cta-lab.json','content/hook-lab.json']) {
  const b=new Uint8Array(await fs.readFile(path.join(root,p)));original.set(p,b);
  const sha256=await hashBytes(b);await store.putBlob({ownerId,sha256,bytes:b});entries.push({path:p,sha256,bytes:b.length});
 }
 const initial={version:1,ownerId,sourceRevision:revision,entries};const initialDigest=await store.seed(initial);
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-policy-native-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const data=new Map();let handler;
 const container={running:false,start(){this.running=true;handler=createCurrentHandler({root:local,release:async()=>({sourceRevision:revision,root,runtime:{}})});},async destroy(){this.running=false;handler=null},async setInactivityTimeout(){},
  getTcpPort(port){assert.equal(port,8080);return{fetch:(url,init)=>handler(new Request(url,{...init,...(init?.body?{duplex:'half'}:{})}))}}};
 const ctx={container,storage:{async get(k){return data.get(k)},async put(k,v){data.set(k,structuredClone(v))},async delete(k){data.delete(k)},async setAlarm(){},async transaction(fn){return fn(this)}}};
 const env={KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{}};
 let c=new PrivateCurrentController(ctx,env);
 async function drain(){for(let i=0;i<300;i++){if(!await c.active())return;await c.tick();await new Promise(r=>setTimeout(r,75));}throw Error('controller-not-drained')}
 const args={ownerWording:text,rule:'  one synthetic CTA  ',language:'ru'};
 const request={name:'record_cta_correction',args,expectedSourceDigest:initialDigest};
 const readOwner={...owner,oauth:{...owner.oauth,grantId:'fixture-read',scopes:['kantent.read']}};
 await assert.rejects(()=>c.enqueue(readOwner,request),/store-context|canonical|scope|denied|actor/);
 await assert.rejects(()=>c.enqueue(owner,{...request,args:{...args,ownerConfirmed:true}}),/owner_policy_input/);
 const cta=await c.enqueue(owner,request);assert.equal(cta.state,'queued');await drain();
 const cr=await c.status(owner,cta.jobDigest,'kantent.read');assert.equal(cr.state,'committed');
 assert.deepEqual(cr.receipt.delta.map(x=>x.path),['content/cta-lab.json']);
 assert.equal(cr.value.correction.ownerWording,text);assert.equal(cr.value.correction.ownerQuotationVerified,false);
 assert.equal(cr.value.correction.delegatedJobDigest,cta.jobDigest);assert.equal(cr.value.correction.source,'delegated-owner-policy');
 assert.equal((await c.enqueue(owner,request)).reason,'source_snapshot_changed');
 c=new PrivateCurrentController(ctx,env);assert.deepEqual((await c.status(owner,cta.jobDigest,'kantent.read')).receipt,cr.receipt);
 const hookArgs={ownerWording:text,rule:'  one synthetic hook  ',language:'ru'};
 const hook=await c.enqueue(owner,{name:'record_hook_correction',args:hookArgs,expectedSourceDigest:cr.receipt.nextDigest});assert.equal(hook.state,'queued');await drain();
 const hr=await c.status(owner,hook.jobDigest,'kantent.read');assert.equal(hr.state,'committed');
 assert.deepEqual(hr.receipt.delta.map(x=>x.path),['content/hook-lab.json']);
 assert.equal(hr.value.correction.ownerQuotationVerified,false);assert.equal(hr.value.correction.ownerWording,text);
 const head=await store.current();assert.equal(head.digest,hr.receipt.nextDigest);
 const entry=head.manifest.entries.find(x=>x.path==='content/hook-lab.json');
 const saved=JSON.parse(new TextDecoder().decode(await store.readBlob(ownerId,entry.sha256,entry.bytes)));
 assert.equal(saved.ownerCorrections.at(-1).delegatedJobDigest,hook.jobDigest);
 for(const [p,b] of original)assert.equal(await hashBytes(new Uint8Array(await fs.readFile(path.join(root,p)))),await hashBytes(b));
 await db.prepare('UPDATE kantent_owner SET consent_epoch=2 WHERE id=?').bind(ownerId).run();
 assert.equal(await c.status(owner,hook.jobDigest,'kantent.read'),null);
});
