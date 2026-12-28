import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {Miniflare} from 'miniflare';
import {fileURLToPath} from 'node:url';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {deriveWorkingSet,verifyWorkingSet} from '../../private-executor/current-working-set.mjs';
import {CurrentPreparationBatch} from '../../private-executor/current-preparation-batch.mjs';
import {PrivateCurrentController} from '../../private-executor/current-controller.mjs';
import {currentPreviewJobWeb,saveCurrentPreview,currentPreviewPart} from '../../private-executor/current-preview-worker.mjs';
import {canonicalJob} from '../../private-executor/canonical-workspace.mjs';
import {verifyStream} from '../../private-executor/verified-stream.mjs';
import {createCurrentHandler} from '../../private-executor/current-service.mjs';
import {CurrentBootstrapController} from '../../private-executor/current-bootstrap.mjs';
import {createArchiveImporter,planArchiveImport} from '../../private-executor/canonical-archive-import.mjs';
import {hashBytes,verifiedSnapshotWeb} from '../../private-executor/canonical-snapshot-contract.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),ownerId='kantent_owner',revision='a'.repeat(64);
const resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
test('actual workerd D1/R2 current native transport + fixed stdio snapshot restore/receipt/restart',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'kantent-current-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'current-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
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
 const container={running:false,start(){this.running=true;handler=createCurrentHandler({root:local,release:async()=>({sourceRevision:revision,releaseCommit:"a".repeat(40),root,runtime:{}})});},async destroy(){this.running=false;handler=null},async setInactivityTimeout(){},
  getTcpPort(port){assert.equal(port,8080);return{fetch:(url,init)=>handler(new Request(url,{...init,...(init?.body instanceof ReadableStream?{duplex:'half'}:{})}))}}};
 let failPromote=false;
 const storage={async get(k){return data.get(k)},async put(k,v){if(failPromote&&k==='currentCanonicalTask'&&v.phase==='start'){failPromote=false;throw Error('simulated-controller-restart')};data.set(k,structuredClone(v))},async delete(k){data.delete(k)},async setAlarm(){},async transaction(fn){return fn(this)}};
 const ctx={container,storage};
 const env={KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{}};
 let c=new PrivateCurrentController(ctx,env);
 const input={date:'2026-12-28',language:'ru'};
 async function drain(){for(let i=0;i<500;i++){if(!await c.active())return;await c.tick();await new Promise(r=>setTimeout(r,75));}throw Error('controller-not-drained')}
 const read=await c.enqueue(owner,{name:'get_production_plan',args:input});assert.equal(read.state,'queued');
 const queuedReference=()=>db.prepare('INSERT INTO cloud_reference_preview_jobs(owner,epoch,digest,request_json,grant_id,grant_client,grant_resource,deadline_ms) VALUES(?,?,?,?,?,?,?,?)').bind(ownerId,1,'d'.repeat(64),JSON.stringify({tag:'reference-render-v1'}),'fixture-grant','fixture-client',resource,Date.now()+60000).run();
 await assert.rejects(queuedReference,/current_lane_active/);await drain();
 assert.equal((await c.status(owner,read.jobDigest,'kantent.read')).state,'committed');
 await queuedReference();assert.equal((await c.enqueue(owner,{name:'get_video_status',args:input})).reason,'reference_lane_busy');
 await db.prepare("UPDATE cloud_reference_preview_jobs SET status='failed' WHERE digest=?").bind('d'.repeat(64)).run();
 failPromote=true;await assert.rejects(()=>c.enqueue(owner,{name:'update_production_plan',args:{...input,title:'Native current source durable fixture'},expectedSourceDigest:d}),/simulated-controller-restart/);
 const admitted=await c.active();assert.equal(admitted.phase,'claiming');const write={jobDigest:admitted.job.digest};
 c=new PrivateCurrentController(ctx,env);await drain();
 const result=await c.status(owner,write.jobDigest,'kantent.read');assert.equal(result.state,'committed');assert.equal(result.value.episode.title,'Native current source durable fixture');
 assert.equal(result.receipt.delta.length,2);
 await assert.rejects(()=>store.putJobBlob(admitted.job,1,{ownerId,sha256:'a'.repeat(64),bytes:new Uint8Array([1])}));assert.notEqual(result.receipt.nextDigest,d);
 assert.equal((await c.enqueue(owner,{name:'update_production_plan',args:{...input,title:'Stale'},expectedSourceDigest:d})).reason,'source_snapshot_changed');
 c=new PrivateCurrentController(ctx,env); // new controller, stopped container, persistent D1/R2 intact
 const after=await c.enqueue(owner,{name:'get_production_plan',args:input});assert.equal(after.state,'queued');await drain();
 assert.equal((await c.status(owner,after.jobDigest,'kantent.read')).value.episode.title,'Native current source durable fixture');
 const persisted=await store.current();assert.equal(persisted.digest,result.receipt.nextDigest);
 // The actual current controller reaches the fixed preview driver and cleanly
 // refuses this source-only fixture's missing approved/imported real voice.
 const queuedPreview=await c.enqueuePreview(owner,{id:'nihao-ma-vs-chifan-20261228',language:'ru',expectedSourceDigest:persisted.digest});assert.equal(queuedPreview.state,'queued');await drain();
 const refused=await c.status(owner,queuedPreview.jobDigest,'kantent.manage');assert.notEqual(refused?.state,'committed');
 // Separate synthetic transport fixture (NOT real media rendering): prove the
 // same authoritative D1/R2 commit and exact private chunk readback with >16MiB.
 const pj=await currentPreviewJobWeb({manifest:persisted.manifest,epoch:1,id:'synthetic-transport-fixture',language:'ru'});
 const pc=await store.claim(pj);assert.equal(pc.state,'claimed');
 const preview=new Uint8Array(19*1024*1024+71).fill(17),previewSha=await hashBytes(preview);
 const qa=new TextEncoder().encode(JSON.stringify({schemaVersion:1,operation:'current-private-preview',jobDigest:pj.digest,id:pj.id,language:pj.language,releaseDigest:pj.sourceRevision,snapshotDigest:pj.snapshotDigest,sharedAssetsManifestSha256:pj.sharedAssetsManifestSha256,previewSha256:previewSha,previewBytes:preview.length,fullDecode:true,technicalVerdict:'PASS',visualVerdict:'HOLD',publicationAuthorized:false,fixture:'synthetic-transport-only'}));
 const pr={state:'prepared-private-preview',jobDigest:pj.digest,sourceRevision:pj.sourceRevision,snapshotDigest:pj.snapshotDigest,ownerId:pj.ownerId,epoch:pj.epoch,fence:pc.fence,preview:{bytes:preview.length,sha256:previewSha},qa:{bytes:qa.length,sha256:await hashBytes(qa)},technicalVerdict:'PASS',visualVerdict:'HOLD',publicationAuthorized:false};
 const saved=await saveCurrentPreview({job:pj,fence:pc.fence,result:pr,store,fetchOutput:(role,ref)=>new Response(role==='preview'?preview:qa,{headers:{'content-length':String(ref.bytes),'x-artifact-sha256':ref.sha256}})});
 assert.equal(saved.value.state,'verified-private-preview');assert.equal(saved.value.visualVerdict,'HOLD');assert.equal(saved.value.publicationAuthorized,false);
 assert.equal((await store.current()).digest,persisted.digest);
 const readPart=await currentPreviewPart({store,ownerId,digest:pj.digest,role:'preview',index:19});assert.equal(readPart.bytes.length,71);assert.equal(readPart.whole.sha256,previewSha);

 // Actual multipart >16MiB D1/R2 source delta: no fake media render.
 const mediaEntry={path:'review/nihao-ma-vs-chifan-20261228/synthetic-streaming-test.mp4',sha256:previewSha,bytes:preview.length};
 const baseHead=await store.current(),nextJob=await canonicalJob({epoch:1,name:'render_video_package',args:{date:input.date},manifest:baseHead.manifest});
 const mediaClaim=await store.claim(nextJob);assert.equal(mediaClaim.state,'claimed');
 const mediaSaved=await store.putJobStream(nextJob,mediaClaim.fence,{ownerId,sha256:previewSha,bytes:preview.length,stream:new Response(preview).body});assert.equal(mediaSaved.bytes,preview.length);
 const nextManifest={...baseHead.manifest,entries:[...baseHead.manifest.entries,mediaEntry]};
 const nh=await verifiedSnapshotWeb(nextManifest),prepared={state:'prepared',value:{fixture:'synthetic-media-delta-only'},next:nh.value,receipt:{version:1,ownerId,epoch:1,sourceRevision:revision,jobDigest:nextJob.digest,snapshotDigest:baseHead.digest,nextDigest:nh.digest,delta:[{...mediaEntry,previous:null}]}};
 const dc=await store.commit(nextJob,mediaClaim.fence,prepared);assert.equal(dc.state,'committed');assert.equal((await store.current()).digest,nh.digest);
 const originalHash=await hashBytes(new Uint8Array(await new Response(await store.openBlob(ownerId,previewSha,preview.length)).arrayBuffer()));assert.equal(originalHash,previewSha);
 // Native date preparation reaches original MCP with synthetic trusted source
 // proof and existing fixture content; no provider or media is fabricated.
 const cp=new PrivateCurrentController(ctx,env,{attestGitSource:async({job})=>({kind:'github-main-source-readback',releaseCommit:'a'.repeat(40),releaseDigest:revision,snapshotDigest:job.snapshotDigest,remoteMainSha:'a'.repeat(40),remoteBranchSha:'a'.repeat(40),branch:'main',mainAncestorVerified:true,checkedAtMs:Date.now()})});
 c=cp;
 const prep=await c.enqueue(owner,{name:'prepare_video_for_date',args:{date:input.date,language:'ru'},expectedSourceDigest:nh.digest});assert.equal(prep.state,'queued');await drain();
 const rr=await c.status(owner,prep.jobDigest,'kantent.manage');
 assert.equal(rr.state,'committed');assert.ok(['partial','blocked','ready-for-review'].includes(rr.value.stage));assert.notEqual(rr.value.variants.ru.stage,'ready-for-review');
 assert.equal(rr.value.variants.ru.publishing==='nothing was published'||rr.value.variants.ru.stage==='blocked',true);

 // Actual Workerd + original source planner + two independent original locale
 // children. Simulate DO restart after the first child's D1 receipt commits
 // but before the parent checkpoint observes it.
 const prefixHead=await store.current();
 let batch=new CurrentPreparationBatch(ctx,env,c);
 const queuedBatch=await batch.enqueue(owner,{name:'prepare_video_for_date',args:{date:input.date,language:'all'},expectedSourceDigest:prefixHead.digest});
 assert.equal(queuedBatch.state,'running');
 let restarted=false,seenChild=null;
 for(let i=0;i<500;i++){
  if(await c.active())await c.tick();
  else{
   const activeBatch=await batch.active();if(!activeBatch)break;
   if(!restarted&&activeBatch.phase==='children'&&activeBatch.index===0&&activeBatch.child&&
      (await store.statusByDigest(activeBatch.child.digest))?.state==='committed'){
     seenChild=activeBatch.child.digest;
     c=new PrivateCurrentController(ctx,env,{attestGitSource:cp.attestGitSource});
     batch=new CurrentPreparationBatch(ctx,env,c,{clock:()=>expiry});await batch.tick();
     assert.equal((await batch.status(owner,queuedBatch.digest)).state,'paused');
     batch=new CurrentPreparationBatch(ctx,env,c);
     const resumed=await batch.enqueue(owner,{name:'prepare_video_for_date',args:{date:input.date,language:'all'},expectedSourceDigest:(await store.current()).digest});
     assert.equal(resumed.digest,queuedBatch.digest);assert.equal(resumed.state,'running');restarted=true;
   }
   await batch.tick();
  }
  await new Promise(r=>setTimeout(r,40));
 }
 assert.equal(await batch.active(),undefined);assert.equal(restarted,true);
 const done=await batch.status(owner,queuedBatch.digest);assert.equal(done.state,'partial');assert.equal(done.completed,2);
 assert.deepEqual(done.steps.map(x=>x.args.language),['ru','tg']);assert.equal(done.steps[0].digest,seenChild);
 assert.equal(done.sourceDigest,(await store.current()).digest);assert.equal(done.publicationAuthorized,false);
 assert.equal((await db.prepare('SELECT attempts FROM kantent_canonical_jobs WHERE owner=? AND digest=?').bind(ownerId,seenChild).first()).attempts,1);
 // The internal plan's exact verified receipt never edits its immutable source.
 const plan=await db.prepare("SELECT previous_digest,next_digest,state FROM kantent_canonical_jobs WHERE owner=? AND tool_name='current-preparation-plan-v1'").bind(ownerId).first();
 assert.equal(plan.state,'committed');assert.equal(plan.previous_digest,plan.next_digest);
 const replay=await store.statusByDigest(write.jobDigest);assert.deepEqual(replay.receipt,result.receipt);
 const readGrant='fixture-read-grant';await db.prepare('INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)').bind(readGrant,ownerId,'fixture-read-client','https://fixture.example.test/callback',resource,'["kantent.read"]',Date.now(),expiry,Date.now()).run();
 const readOwner={...owner,oauth:{...owner.oauth,grantId:readGrant,clientId:'fixture-read-client',scopes:['kantent.read']}};
 assert.equal((await c.status(readOwner,write.jobDigest,'kantent.read')).reason,'manage_required_for_draft_receipt');
 const lateOwner={...owner,oauth:{...owner.oauth,deadlineMs:Date.now()-1}};
 assert.equal((await c.enqueue(lateOwner,{name:'get_video_status',args:input})).reason,'private_current_snapshot_not_bootstrapped');
 const objectList=await bucket.list({prefix:'canonical/private/v1/'+ownerId+'/'});assert.ok(objectList.objects.length>=5);
 await db.prepare('UPDATE kantent_owner SET consent_epoch=2 WHERE id=?').bind(ownerId).run();
 assert.equal(await c.status(owner,write.jobDigest,'kantent.read'),null);
});

test('actual D1/R2 operator archive bootstrap: pinned source/locale, resumable verification, no duplicate blob copy',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'kantent-archive-import-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'archive-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',f),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture-credential','fixture-public').run();
 const expiry=Date.now()+600000;
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']};
 const primary='a'.repeat(40),alternate='b'.repeat(40);const enc=new TextEncoder();
 const rows=[];
 async function add(tree,sourceRevision,p,locale,text){
  const bytes=text instanceof Uint8Array?text:enc.encode(text),sha256=await hashBytes(bytes);await bucket.put('archive/v1/objects/'+sha256.slice(0,2)+'/'+sha256,bytes);
  rows.push({tree,sourceRevision,path:'hsk-tu-vous/'+p,locale,tier:'A',bytes:bytes.length,sha256});
 }
 const actualCalendar=JSON.parse(await fs.readFile(path.join(root,'content/calendar.json'),'utf8'));const target=actualCalendar.items.find(x=>x.date==='2026-12-28').id;
 const primaryCalendar=JSON.stringify({...actualCalendar,fixture:'primary'});
 await add('primary',primary,'content/calendar.json','unspecified',primaryCalendar);
 await add('primary',primary,'content/visual-system.json','unspecified','{"fixture":"old-policy-must-not-overlay"}');
 await add('primary',primary,'public/branding/hsk-ai-logo-1024.png','unspecified','synthetic logo fixture');
 await add('primary',primary,'public/sfx/live/manifest.json','unspecified','{"files":{}}');
 await add('primary',primary,'public/cta/fixture.mp3','ru-RU','synthetic CTA fixture, not actual audio');
 await add('primary',primary,'content/locales/tg/voice-profile.json','tg-TJ','{"fixture":"exclude-foreign-locale"}');
 await add('primary',primary,'review/'+target+'/status.json','ru-RU','{"stage":"planned"}');
 const large=new Uint8Array(19*1024*1024+41).fill(41);await add('primary',primary,'public/generated/'+target+'/voice.wav','ru-RU',large);
 await add('primary',primary,'review/unselected/old.mp4','ru-RU','not actual media');
 const metaPaths=Array.from({length:64},(_,i)=>'review/fixture-other-'+i+'/status.json');
 for(const p of metaPaths)await add('primary',primary,p,'ru-RU',JSON.stringify({stage:'planned',fixture:p}));
 const cached=['voice.wav','words.json','captions.vtt','receipt.json'].map(x=>'.cta-voice-cache/'+'f'.repeat(64)+'/'+x);
 for(const cp of cached)await add('primary',primary,cp,'unspecified','synthetic cache artifact: '+cp);
 await add('primary',primary,'.cta-voice-cache/'+'e'.repeat(64)+'/invalid.bin','unspecified','not an allowed cache entry');
 await add('uzbek',alternate,'content/calendar.json','unspecified','{"fixture":"foreign-tree"}');
 const raw=enc.encode(JSON.stringify({version:1,sourceManifestSha256:'c'.repeat(64),trees:[{id:'primary',sourceRevision:primary},{id:'uzbek',sourceRevision:alternate}],files:rows}));
 const archiveSha=await hashBytes(raw);await bucket.put('archive/v1/snapshots/'+archiveSha+'/manifest.json',raw);
 const shared=rows.filter(x=>x.tree==='primary'&&/^hsk-tu-vous\/public\/(?:branding|sfx|cta)\//.test(x.path)).map(x=>({path:x.path.slice('hsk-tu-vous/'.length),bytes:x.bytes,sha256:x.sha256})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 const sharedAssetsManifestSha256=await hashBytes(enc.encode(JSON.stringify(shared)));
 const config={archiveSha,selection:{tree:'primary',sourceRevision:primary,locales:['ru-RU'],episodeIds:[target],sharedAssetsManifestSha256}};
 const imp=createArchiveImporter({db,bucket,actor,sourceRevision:revision});
 assert.equal((await imp.begin(config)).selectedPaths,74);
 const plan=await planArchiveImport({bucket,ownerId,archiveSha,releaseRevision:revision,selection:config.selection});
 assert.deepEqual(plan.manifest.entries.map(x=>x.path),['content/calendar.json',...shared.map(e=>e.path),...cached,...metaPaths,'public/generated/'+target+'/voice.wav','review/'+target+'/status.json'].sort());
 await assert.rejects(()=>imp.finish(config),/archive-not-verified/);
 const first=await imp.verifyBatch(config,{maxObjects:1});assert.equal(first.cursor,1);
 const recovered=createArchiveImporter({db,bucket,actor,sourceRevision:revision});
 let done;for(let n=0;n<20;n++){done=await recovered.verifyBatch(config,{maxObjects:8});if(done.state==='verified')break}assert.equal(done.state,'verified');
 // Operator calls once; the same DO alarm resumes existing verification and seeds.
 const state=new Map();const ctx={storage:{get:async k=>state.get(k),put:async(k,v)=>{state.set(k,structuredClone(v))},delete:async k=>state.delete(k),setAlarm:async()=>{}}};
 const env={KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,KANTENT_CURRENT_IMPORT_SHA256:archiveSha,KANTENT_CURRENT_IMPORT_TREE:'primary',KANTENT_CURRENT_IMPORT_SOURCE_REVISION:primary,KANTENT_CURRENT_IMPORT_LOCALES_JSON:'["ru-RU"]',KANTENT_CURRENT_IMPORT_EPISODE_IDS_JSON:JSON.stringify([target]),KANTENT_CURRENT_IMPORT_SHARED_ASSETS_SHA256:sharedAssetsManifestSha256,JOBS:db,ARTIFACTS:bucket};
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:actor.scopes}};
 const boot=new CurrentBootstrapController(ctx,env);assert.equal((await boot.enqueue(owner)).state,'verified');await boot.tick();assert.equal(await boot.active(),undefined);
 const finish=await recovered.finish(config);assert.equal(finish.state,'seeded');assert.equal((await boot.enqueue(owner)).state,'current-ready');
 const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision});
 const head=await store.current();assert.equal(head.digest,finish.snapshotDigest);
 const e=head.manifest.entries.find(e=>e.path==='content/calendar.json');assert.equal(new TextDecoder().decode(await store.readBlob(ownerId,e.sha256,e.bytes)),primaryCalendar);
 assert.equal((await bucket.list({prefix:'canonical/private/v1/'+ownerId+'/blobs/'})).objects.length,0);
 // Cold actual private DO source restore with batched small metadata plus
 // large >19MiB verified archive stream. A DO restart after the first pack
 // must preserve exact cursor and must not resend already-staged blobs.
 const scopedRoot=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-current-large-'));t.after(()=>fs.rm(scopedRoot,{recursive:true,force:true}));
 const durable=new Map(),calls=[];let handler,delayOnce=true;
 const container={running:false,start(){this.running=true;handler=createCurrentHandler({root:scopedRoot,release:async()=>({sourceRevision:revision,releaseCommit:'a'.repeat(40),root,runtime:{}})});},async destroy(){this.running=false;handler=null},async setInactivityTimeout(){},
  getTcpPort(){return{fetch:async(url,init)=>{const u=new URL(url);if(u.pathname.endsWith('/blobs')){const p=JSON.parse(init.body);calls.push({type:'pack',hashes:p.items.map(x=>x.sha256)});if(delayOnce){delayOnce=false;const bad=structuredClone(p);const old=bad.items[0].data;bad.items[0].data=(old[0]==='A'?'B':'A')+old.slice(1);
       const denied=await handler(new Request(url,{...init,body:JSON.stringify(bad)}));assert.equal(denied.status,422);
       await new Promise(r=>setTimeout(r,3550));}}else if(u.pathname.endsWith('/blob'))calls.push({type:'stream',hashes:[u.searchParams.get('sha256')]});return handler(new Request(url,{...init,...(init?.body instanceof ReadableStream?{duplex:'half'}:{})}));}}}};
 const nativeCtx={container,storage:{async get(k){return durable.get(k)},async put(k,v){durable.set(k,structuredClone(v))},async delete(k){durable.delete(k)},async setAlarm(){},async transaction(fn){return fn(this)}}};
 const nativeEnv={KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{}};
 let ctl=new PrivateCurrentController(nativeCtx,nativeEnv);
 const req={name:'get_production_plan',args:{date:'2026-12-28',language:'ru'}};
 const queued=await ctl.enqueue(owner,req);assert.equal(queued.state,'queued');
 let resumed=false;for(let i=0;i<200;i++){const task=await ctl.active();if(!task)break;
  if(!resumed&&task.phase==='stage'&&task.cursor>0){ctl=new PrivateCurrentController(nativeCtx,nativeEnv);resumed=true}
  await ctl.tick();await new Promise(r=>setTimeout(r,30));
 }
 assert.equal(resumed,true);const verified=await ctl.status(owner,queued.jobDigest,'kantent.read');assert.equal(verified.state,'committed');assert.equal(verified.value.calendarItem.id,target);assert.equal(verified.receipt.nextDigest,head.digest);
 const uploaded=calls.flatMap(x=>x.hashes);assert.equal(new Set(uploaded).size,uploaded.length);assert.ok(calls.some(x=>x.type==='pack'));
 const largeHash=await hashBytes(large);assert.ok(calls.some(x=>x.type==='stream'&&x.hashes.includes(largeHash)));
 const beforeCalls=calls.length,staticJob=await ctl.enqueue(owner,{name:'recommend_skills',args:{task:'HSK lesson video'}});
 assert.equal(staticJob.state,'queued');for(let i=0;i<150&&await ctl.active();i++){await ctl.tick();await new Promise(r=>setTimeout(r,30))}
 assert.equal((await ctl.status(owner,staticJob.jobDigest,'kantent.read')).value.engine,'remotion');assert.equal(calls.length,beforeCalls);

 await assert.rejects(()=>planArchiveImport({bucket,ownerId,archiveSha,releaseRevision:revision,selection:{...config.selection,sourceRevision:alternate}}),/archive-manifest/);
 await assert.rejects(()=>planArchiveImport({bucket,ownerId,archiveSha,releaseRevision:revision,selection:{...config.selection,sharedAssetsManifestSha256:'0'.repeat(64)}}),/archive-shared-assets-proof/);
});
