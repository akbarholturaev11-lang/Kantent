import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,generateKeyPairSync,sign} from 'node:crypto';
import {readFile,mkdtemp,realpath,rm} from 'node:fs/promises';
import os from 'node:os';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {PrivateCurrentController,currentNames,currentScope} from '../../private-executor/current-controller.mjs';
import {createCurrentHandler} from '../../private-executor/current-service.mjs';
import {CAPABILITIES} from '../../../scripts/cloud-lifecycle-registry.mjs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {encodeCBOR} from '@levischuck/tiny-cbor';
import {stageOwnerExactApproval,verifiedOwnerExactApproval} from '../src/owner-exact-approval.mjs';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const origin='https://kantent-cloud.hsk-ai-shop.workers.dev',resource=origin+'/mcp',ownerId='kantent_owner';
const release='b'.repeat(64),evidence='c'.repeat(64);
const b64=x=>Buffer.from(x).toString('base64url'),hash=x=>createHash('sha256').update(x).digest();
test('same original voice model job stages exact candidate, real Passkey and resumes once after restart',async t=>{
 const bundle=await build({entryPoints:[path.join(base,'src/worker.mjs')],bundle:true,format:'esm',platform:'browser',conditions:['workerd','worker','browser'],external:['cloudflare:*','node:*'],write:false});
 const mf=new Miniflare({workers:[{config:{name:'kantent-exact-owner-local',compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],manifest:{mainModule:'worker.mjs',modulesRoot:base,modules:{'worker.mjs':{type:'esm',contents:bundle.outputFiles[0].text}}},env:{JOBS:{type:'d1',id:'exact-owner'},ARTIFACTS:{type:'r2'},OAUTH_KV:{type:'kv',id:'exact-auth'},KANTENT_RATE:{type:'rate-limit',namespace:'1',simple:{limit:240,period:60}},
 KANTENT_ENABLED:{type:'text',value:'1'},KANTENT_ISSUER:{type:'text',value:origin},KANTENT_SETUP:{type:'text',value:'0'},KANTENT_CHALLENGE_KEY:{type:'text',value:b64(randomBytes(32))},KANTENT_CURRENT_STAGE:{type:'text',value:'1'},KANTENT_CURRENT_RELEASE_SHA256:{type:'text',value:release}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS');
 for(const f of ['0001_cloud_jobs.sql','0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql','0012_exact_owner_media_presentation.sql']) {
  const sql=(await readFile(path.join(base,'../migrations',f),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const pair=generateKeyPairSync('ec',{namedCurve:'P-256'}),jwk=pair.publicKey.export({format:'jwk'}),cred=randomBytes(32);
 const cose=encodeCBOR(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]]));
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,b64(cred),b64(cose)).run();
 const expiry=Date.now()+600000;
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();

 const source=path.resolve(base,'../..'),bucket=await mf.getR2Bucket('ARTIFACTS'),profilePath='content/locales/tg/voice-profile.json';
 const profile={...JSON.parse(await readFile(path.join(source,profilePath),'utf8')),status:'pending-owner-approval',modelDecisionRequired:true};
 const env={JOBS:db,ARTIFACTS:bucket,KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:release,PRIVATE_PREVIEW_STAGE:{}};
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,scopes:['kantent.read','kantent.manage'],expiresMs:expiry,deadlineMs:expiry}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,scopes:owner.oauth.scopes,tokenExpiryMs:expiry,deadlineMs:expiry};
 const store=createCanonicalD1Store({db,bucket,actor,sourceRevision:release,scope:'kantent.manage'});
 const bytes=new TextEncoder().encode(JSON.stringify(profile)),sha256=hash(bytes).toString('hex');await store.putBlob({ownerId,sha256,bytes});
 const snap=await store.seed({version:1,ownerId,sourceRevision:release,entries:[{path:profilePath,sha256,bytes:bytes.length}]});
 const local=await mkdtemp(path.join(await realpath(os.tmpdir()),'kantent-owner-wire-'));t.after(()=>rm(local,{recursive:true,force:true}));
 const data=new Map();let handler,starts=0,interruptPendingOnce=true;
 const container={running:false,start(){starts++;this.running=true;handler=createCurrentHandler({root:local,release:async()=>({sourceRevision:release,releaseCommit:'a'.repeat(40),root:source,runtime:{}})})},async destroy(){this.running=false;handler=null},async setInactivityTimeout(){},
 getTcpPort(port){assert.equal(port,8080);return{fetch:(url,init)=>handler(new Request(url,{...init,...(init?.body instanceof ReadableStream?{duplex:'half'}:{})}))}}};
 const storage={async get(k){return data.get(k)},async put(k,v){if(interruptPendingOnce&&k.startsWith('currentExactProposal:')&&v.ticket){interruptPendingOnce=false;throw Error('simulated interruption after D1 ticket before DO persistence')}data.set(k,structuredClone(v))},async delete(k){data.delete(k)},async setAlarm(){},async transaction(fn){return fn(this)}},ctx={container,storage};
 let c=new PrivateCurrentController(ctx,env);
 const cap=CAPABILITIES.filter(x=>x.canonical&&x.gate==='owner-exact-approval');assert.equal(cap.length,8);for(const item of cap){assert(currentNames.includes(item.name));assert.equal(currentScope(item.name,{}),'kantent.manage')}
 const args={language:'tg',ttsModel:profile.ttsModel},capability='approve_voice_model_for_sample',req={name:capability,args,expectedSourceDigest:snap};
 await assert.rejects(()=>c.enqueue(owner,{...req,args:{...args,ownerConfirmed:true}}));
 const q=await c.enqueue(owner,req);assert.equal(q.state,'queued');
 async function drain(){for(let i=0;i<600&&await c.active();i++){await c.tick();await new Promise(r=>setTimeout(r,30))}assert.equal(await c.active(),undefined)}
 await drain();const ticket=await c.status(owner,q.jobDigest,'kantent.read');assert.equal(ticket.state,'owner-confirmation-required',JSON.stringify(ticket));assert.equal(ticket.jobDigest,q.jobDigest);
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM kantent_canonical_jobs').first()).n,0);assert.equal((await store.current()).digest,snap);assert.equal(starts,2);assert.equal(container.running,false);
 c=new PrivateCurrentController(ctx,env);
 assert.equal((await c.enqueue(owner,req)).requestId,ticket.requestId);assert.equal((await c.status(owner,q.jobDigest,'kantent.read')).requestId,ticket.requestId);
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM kantent_owner_exact_approvals').first()).n,1);
 const request=(p,opts={})=>mf.dispatchFetch(origin+p,{...opts,headers:{'cf-connecting-ip':'198.51.100.10',...opts.headers}});const post=(p,body,other=origin)=>request(p,{method:'POST',headers:{origin:other,'content-type':'application/json'},body:JSON.stringify(body)});
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('foreign-grant',ownerId,'foreign-client','https://fixture.example.test/other',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 const foreign={...owner,oauth:{...owner.oauth,grantId:'foreign-grant',clientId:'foreign-client'}};
 assert.equal(await c.status(foreign,q.jobDigest,'kantent.read'),null);
 const plan=await post('/owner/exact-approval/presentation',{requestId:ticket.requestId});assert.equal(plan.status,200);assert.equal((await plan.json()).requestDigest,ticket.requestDigest);
 const option=await post('/owner/exact-approval/options',{requestId:ticket.requestId});assert.equal(option.status,200,await option.clone().text());const opt=await option.json();
 const client=Buffer.from(JSON.stringify({type:'webauthn.get',challenge:opt.options.challenge,origin,crossOrigin:false}));const counter=Buffer.alloc(4);counter.writeUInt32BE(1);const auth=Buffer.concat([hash(new URL(origin).hostname),Buffer.from([0x05]),counter]);
 const response={id:b64(cred),rawId:b64(cred),type:'public-key',clientExtensionResults:{},response:{clientDataJSON:b64(client),authenticatorData:b64(auth),signature:b64(sign('sha256',Buffer.concat([auth,hash(client)]),pair.privateKey)),userHandle:null}};
 const completed=await post('/owner/exact-approval/finish',{id:opt.id,response});assert.equal(completed.status,200,await completed.clone().text());assert.equal((await completed.json()).confirmed,true);
 assert.equal((await store.current()).digest,snap);assert.equal((await db.prepare('SELECT COUNT(*) n FROM kantent_canonical_jobs').first()).n,0);
 c=new PrivateCurrentController(ctx,env);const run=await c.status(owner,q.jobDigest,'kantent.read');assert.equal(run.state,'queued',JSON.stringify(run));assert.equal(run.jobDigest,q.jobDigest);
 const again=await c.enqueue(owner,req);assert.equal(again.state,'running');await drain();const receipt=await c.status(owner,q.jobDigest,'kantent.read');
 assert.equal(receipt.state,'committed',JSON.stringify(receipt));assert.equal(receipt.receipt.exactApproval.requestId,ticket.requestId);assert.equal(receipt.value.profile.modelDecisionRequired,false);
 assert.deepEqual(receipt.receipt.delta.map(e=>e.path),[profilePath]);const after=await store.current();assert.notEqual(after.digest,snap);
 const bound=await db.prepare('SELECT consumed_job_digest,consumed_ms FROM kantent_owner_exact_approvals WHERE request_id=?').bind(ticket.requestId).first();assert.equal(bound.consumed_job_digest,q.jobDigest);assert(bound.consumed_ms>0);
 c=new PrivateCurrentController(ctx,env);assert.deepEqual(await c.enqueue(owner,req),receipt);assert.deepEqual(await c.status(owner,q.jobDigest,'kantent.read'),receipt);assert.equal(starts,3);assert.equal(await c.status(foreign,q.jobDigest,'kantent.read'),null);
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM kantent_canonical_jobs').first()).n,1);
});
