import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {readCtaLab} from '../../../scripts/cta-lab.mjs';
import {readHookLab} from '../../../scripts/hook-lab.mjs';
import {PrivateCurrentController,currentScope,currentNames} from '../../private-executor/current-controller.mjs';
import {createCurrentHandler} from '../../private-executor/current-service.mjs';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {hashBytes} from '../../private-executor/canonical-snapshot-contract.mjs';
import {analyticsDeltaContract} from '../../private-executor/current-analytics-contract.mjs';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp',ownerId='kantent_owner',revision='a'.repeat(64),hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const pub='2026-12-20T08:00:00Z',observed='2026-12-21T08:00:00Z',approved='2026-12-19T08:00:00Z',registered='2026-12-18T08:00:00Z';
const experimentId='fixture-cta-v1',episodeId='fixture-analytics-cta',contentHash='b'.repeat(64),postId='c'.repeat(24),copySnapshot={fixture:'manual'},copyHash=hash(copySnapshot);
const episode={id:'fixture-analytics-hook',date:'2026-12-20',languageCode:'ru-RU',level:'HSK1',topic:'fixture',scenes:[{durationFrames:900}],hookExperiment:{id:'fixture-hook-v1',formatId:'fixture-hook-format',hypothesis:'Synthetic hook',primaryMetric:'three-second-hold-rate'}};
const ctaArgs={language:'ru',experimentId,platform:'instagram',window:'24h',postReference:postId,publishedAt:pub,capturedAt:observed,videoDurationSeconds:31,metricDefinition:'Synthetic manual profile dashboard',views:1000,profileLinkClickers:20,observationSource:'manual',publicationSource:'recorded-receipt'};
const hookArgs={language:'ru',date:episode.date,platform:'instagram-reels',window:'24h',publishedAt:pub,snapshotAt:observed,primaryMetric:'three-second-hold-rate',metricDefinition:'Synthetic manual hold dashboard',views:100,viewsAt3Seconds:50,observationSource:'manual',publicationSource:'manual-reported'};
test('actual current controller commits only original analytics ledgers; known publication receipt is not provider metrics, blocked evidence and restart have no side effect',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'kantent-native-analytics-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'native-analytics-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const file of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await fs.readFile(path.join(source,'cloud/migrations',file),'utf8')).replace(/^--.*$/gm,'');for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const expiry=Date.now()+600000;
 await db.prepare('INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)').bind(ownerId,'fixture-credential','fixture-public').run();
 await db.prepare('INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)').bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:owner.oauth.scopes};
 const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision});
 const cta=structuredClone(await readCtaLab()),hook=structuredClone(await readHookLab());
 Object.assign(cta,{revision:0,experiments:[{id:experimentId,episodeId,formatId:cta.baselineFormatId,changedVariable:'baseline',registeredAt:registered,copySnapshot,copyHash,offerId:'hsk-ai-profile-link-download-v1',primaryMetric:'profile-link-clickers-per-1000-views',keyword:'HSK',comparisonGroupId:'fixture',contextSnapshot:{level:'HSK1',topic:'fixture',hookFormatId:'fixture-hook',voiceProfileId:'fixture-voice',voiceProvider:'fixture'}}],readbacks:[],promotions:[]});
 Object.assign(hook,{revision:0,readbacks:[]});
 const fixtures={
  'content/cta-lab.json':cta,'content/hook-lab.json':hook,
  'content/calendar.json':{items:[{id:episode.id,date:episode.date}]},
  ['review/'+episodeId+'/approvals/'+experimentId+'.json']:{episodeId,state:'approved-for-zernio-publishing',approvedAt:approved,ctaExperimentId:experimentId,ctaCopyHash:copyHash,contentHash},
  ['review/'+episodeId+'/publications.json']:{schemaVersion:1,episodeId,records:[{contentHash:'d'.repeat(64),platforms:[{platform:'instagram',contentHash,ctaExperimentId:experimentId,status:'published',approvalConfirmed:true,accountId:'fixture-account',zernioPostId:postId,videoSha256:'e'.repeat(64),approvedAt:approved,publishedAt:pub,verifiedAt:observed,resultVerifiedBy:'Zernio GET /v1/posts/{id}'}]}]},
  ['review/'+episode.id+'/episode.json']:episode,['review/'+episode.id+'/status.json']:{stage:'owner-approved-for-manual-publishing',contentHash:hash(episode)},
  ['review/'+episode.id+'/approval.json']:{episodeId:episode.id,state:'approved-for-manual-publishing',approvedAt:approved,contentHash:hash(episode)},
  ['review/'+episode.id+'/publications.json']:{schemaVersion:1,episodeId:episode.id,records:[]}
 };
 const entries=[];for(const [p,value] of Object.entries(fixtures)){const bytes=new TextEncoder().encode(JSON.stringify(value)),sha256=await hashBytes(bytes);await store.putBlob({ownerId,sha256,bytes});entries.push({path:p,sha256,bytes:bytes.length});}
 const original=await store.seed({version:1,ownerId,sourceRevision:revision,entries});
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-native-analytics-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const data=new Map();let handler,starts=0,providerCalls=0;
 const container={running:false,start(){starts++;this.running=true;handler=createCurrentHandler({root:local,release:async()=>({sourceRevision:revision,releaseCommit:'a'.repeat(40),root:source,runtime:{}})})},async destroy(){this.running=false;handler=null},async setInactivityTimeout(){},
  getTcpPort(port){assert.equal(port,8080);return{fetch:(url,init)=>handler(new Request(url,{...init,...(init?.body instanceof ReadableStream?{duplex:'half'}:{})}))}}};
 const storage={async get(k){return data.get(k)},async put(k,v){data.set(k,structuredClone(v))},async delete(k){data.delete(k)},async setAlarm(){},async transaction(fn){return fn(this)}},ctx={container,storage};
 const env={KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{}};
 const make=()=>new PrivateCurrentController(ctx,env,{zernioFetch:async()=>{providerCalls++;throw Error('no provider calls')}});
 let c=make();assert(currentNames.includes('record_cta_analytics')&&currentNames.includes('record_hook_analytics'));
 assert.equal(currentScope('record_cta_analytics',ctaArgs),'kantent.manage');assert.equal(currentScope('record_hook_analytics',hookArgs),'kantent.manage');
 const req={name:'record_cta_analytics',args:ctaArgs,expectedSourceDigest:original};
 await assert.rejects(()=>c.enqueue({...owner,oauth:{...owner.oauth,scopes:['kantent.read']}},req));
 await assert.rejects(()=>c.enqueue(owner,{...req,args:{...req.args,ownerConfirmedPublished:true}}));
 assert.deepEqual(await c.enqueue(owner,{...req,args:{...req.args,observationSource:'provider'}}),{state:'blocked',reason:'verified_provider_analytics_unavailable'});
 assert.equal(starts,0);assert.equal((await store.current()).digest,original);
 async function drain(restart=false){for(let i=0;i<160&&await c.active();i++){await c.tick();if(restart&&i===1)c=make();await new Promise(r=>setTimeout(r,30));}assert.equal(await c.active(),undefined);}
 async function run(name,args,expectedSourceDigest,restart=false){const q=await c.enqueue(owner,{name,args,expectedSourceDigest});assert.equal(q.state,'queued');await drain(restart);return c.status(owner,q.jobDigest,'kantent.manage');}
 const cr=await run(req.name,req.args,original,true);assert.equal(cr.state,'committed');assert.deepEqual(cr.receipt.delta.map(e=>e.path),['content/cta-lab.json']);
 assert.equal(cr.value.readback.publicationEvidence,'recorded-zernio-publication-receipt');assert.equal(cr.value.readback.providerMetricsVerified,false);assert.equal(cr.value.readback.downloads,null);
 assert.equal(cr.value.readback.profileLinkClickers,20);
 const head=await store.current();assert.notEqual(head.digest,original);
 c=make();assert.equal((await c.status(owner,cr.receipt.jobDigest,'kantent.manage')).receipt.nextDigest,head.digest);
 assert.equal((await c.enqueue(owner,req)).reason,'source_snapshot_changed');
 const hr=await run('record_hook_analytics',hookArgs,head.digest);assert.equal(hr.state,'committed');assert.deepEqual(hr.receipt.delta.map(e=>e.path),['content/hook-lab.json']);
 assert.equal(hr.value.readback.publicationEvidence,'explicit-manual-publication-report-not-provider-verified');assert.equal(hr.value.readback.providerMetricsVerified,false);assert.equal(hr.value.readback.primaryMetricValue,50);assert.equal(hr.value.readback.capturedAt,observed);
 const last=await store.current();assert.notEqual(last.digest,head.digest);
 const missing=await run('record_cta_analytics',{...ctaArgs,experimentId:'not-seeded'},last.digest);
 assert.deepEqual(missing.value,{state:'blocked',reason:'analytics_snapshot_evidence_unavailable'});assert.deepEqual(missing.receipt.delta,[]);assert.equal((await store.current()).digest,last.digest);
 const duplicated=await run('record_cta_analytics',ctaArgs,last.digest);
 assert.deepEqual(duplicated.value,{state:'blocked',reason:'analytics_observation_not_recordable'});assert.deepEqual(duplicated.receipt.delta,[]);assert.equal((await store.current()).digest,last.digest);assert.equal(providerCalls,0);
 for(const p of ['content/cta-lab.json','content/hook-lab.json']){const r=last.manifest.entries.find(e=>e.path===p),lab=JSON.parse(new TextDecoder().decode(await store.readBlob(ownerId,r.sha256,r.bytes)));assert.equal(lab.revision,1);assert.equal(lab.readbacks.length,1);}
 await assert.rejects(async()=>analyticsDeltaContract({job:{name:'record_cta_analytics',args:ctaArgs,digest:cr.receipt.jobDigest},manifest:{entries},out:{...cr,receipt:{...cr.receipt,delta:[{...cr.receipt.delta[0],path:'review/other/approval.json'}]}}}));
});
