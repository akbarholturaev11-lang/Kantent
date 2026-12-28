import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';import {Miniflare} from 'miniflare';
import {createArchiveImporter} from '../../private-executor/canonical-archive-import.mjs';
import {hashBytes} from '../../private-executor/canonical-snapshot-contract.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),ownerId='kantent_owner',revision='a'.repeat(64),resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
test('warm full-catalog batch proves all bytes atomically; cold restart rereads the manifest; revoke wins',async t=>{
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

 const primary='d'.repeat(40),enc=new TextEncoder(),rows=[],contents=new Map();
 const objectKey=h=>'archive/v1/objects/'+h.slice(0,2)+'/'+h;
 for(let i=0;i<69;i++){const bytes=enc.encode('synthetic archive item '+i);const sha256=await hashBytes(bytes);const name=i===0?'content/calendar.json':i===1?'public/branding/hsk-ai-logo-1024.png':i===2?'public/sfx/live/manifest.json':'content/fixtures/fixture-'+i+'.json';
  rows.push({tree:'primary',sourceRevision:primary,path:'hsk-tu-vous/'+name,locale:'unspecified',tier:'A',bytes:bytes.length,sha256});
  contents.set(sha256,bytes);await bucket.put(objectKey(sha256),bytes);
 }
 const raw=enc.encode(JSON.stringify({version:1,sourceManifestSha256:'c'.repeat(64),trees:[{id:'primary',sourceRevision:primary}],files:rows}));
 const sha=await hashBytes(raw),key='archive/v1/snapshots/'+sha+'/manifest.json';
 await bucket.put(key,raw);
 const shared=rows.filter(x=>x.path.startsWith('hsk-tu-vous/public/')).map(x=>({path:x.path.slice('hsk-tu-vous/'.length),bytes:x.bytes,sha256:x.sha256}));
 const cfg={archiveSha:sha,selection:{tree:'primary',sourceRevision:primary,locales:['ru-RU'],episodeIds:[],sharedAssetsManifestSha256:await hashBytes(enc.encode(JSON.stringify(shared)))}};
 let mapReads=0,commits=0,bad=false;
 const dbWire={prepare:(...v)=>db.prepare(...v),batch:(...v)=>{commits++;return db.batch(...v)}};
 const r2Wire={get:async(k)=>{if(k===key)mapReads++;const v=await bucket.get(k);if(bad&&k.startsWith('archive/v1/objects/')){const data=new Uint8Array(v.size);return{size:v.size,body:new Blob([data]).stream()}}return v}};
 const start=memo=>createArchiveImporter({db:dbWire,bucket:r2Wire,actor,sourceRevision:revision,memo});
 let imp=start({});const initial=await imp.begin(cfg);assert.equal(initial.objects,69);assert.equal(mapReads,1);
 bad=true;await assert.rejects(imp.verifyBatch(cfg,{maxObjects:32}),/stream-integrity/);assert.equal(commits,0);
 assert.equal((await db.prepare('SELECT cursor FROM kantent_canonical_imports').first()).cursor,0);assert.equal((await db.prepare('SELECT COUNT(*) n FROM kantent_canonical_archive_objects').first()).n,0);
 bad=false;const first=await imp.verifyBatch(cfg,{maxObjects:32});assert.equal(first.cursor,32);assert.equal(mapReads,1);assert.equal(commits,1);
 // Reconstruct the controller as after an eviction. Only membership/cursor survives; the new in-memory pin is independently reverified.
 imp=start({});const second=await imp.verifyBatch(cfg,{maxObjects:32});assert.equal(second.cursor,64);assert.equal(commits,2);assert.equal(mapReads,2);
 await db.prepare('UPDATE kantent_owner_grants SET revoked_ms=1 WHERE id=?').bind(actor.grantId).run();
 await assert.rejects(imp.verifyBatch(cfg,{maxObjects:32}),/archive-owner-expired/);assert.equal(commits,2);assert.equal(mapReads,2);
 await db.prepare('UPDATE kantent_owner_grants SET revoked_ms=NULL WHERE id=?').bind(actor.grantId).run();
 const end=await imp.verifyBatch(cfg,{maxObjects:32});assert.equal(end.state,'verified');assert.equal(end.cursor,69);assert.equal(commits,3);assert.equal(mapReads,2);
 const count=await db.prepare('SELECT COUNT(*) n FROM kantent_canonical_archive_objects').first();assert.equal(count.n,69);
});
