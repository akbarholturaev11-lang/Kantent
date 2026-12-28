import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {Miniflare} from 'miniflare';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {hashBytes} from '../../private-executor/canonical-snapshot-contract.mjs';
import {canonicalJob} from '../../private-executor/canonical-workspace.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),ownerId='kantent_owner',revision='a'.repeat(64),resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
test('actual Workerd D1/R2 derived QA artifacts are owner/job/receipt/fence bounded; snapshot pointer unchanged',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'kantent-media-local',compatibilityDate:'2026-12-17',manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},env:{JOBS:{type:'d1',id:'media-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',f),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const now=Date.now(),expiry=now+600000;
 for(const o of [ownerId]){
  await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(o,o+'-credential','fixture-public').run();
  await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind(o+'-grant',o,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',now,expiry,now).run();
 }
 const actor={verified:true,ownerId,epoch:1,grantId:ownerId+'-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']};
 const store=(scope,who=actor)=>createCanonicalD1Store({db,bucket,actor:who,scope,sourceRevision:revision});
 const m={version:1,ownerId,sourceRevision:revision,entries:[]},d=await store('kantent.manage').seed(m);
 const j=await canonicalJob({name:'inspect_spoken_scene',args:{id:'synthetic',language:'ru',query:'hello'},manifest:m,epoch:1}),r=store('kantent.read'),claim=await r.claim(j);assert.equal(claim.state,'claimed');
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-d1-media-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const refs=[];
 for(const [view,size] of [['full','1080x1920'],['phone','270x480']]){
  const f=path.join(local,view+'.png');execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=c=red:s='+size,'-frames:v','1','-threads','1',f]);const bytes=new Uint8Array(await fs.readFile(f)),e={origin:'derived',role:'scene-frame',frame:1,view,mimeType:'image/png',sha256:await hashBytes(bytes),bytes:bytes.length};
  await assert.rejects(()=>r.putReadArtifact(j,claim.fence+1,e,bytes),/artifact-write-denied/);
  await assert.rejects(()=>store('kantent.manage').putReadArtifact(j,claim.fence,e,bytes),/artifact-write-denied/);
  await r.putReadArtifact(j,claim.fence,e,bytes);await assert.rejects(()=>r.readArtifact(j.digest,e.sha256),/artifact-receipt-missing/);refs.push(e);
 }
 const receipt=await r.finishRead(j,claim.fence,{state:'verified',jobDigest:j.digest,sourceDigest:d,value:{mediaAvailable:true},artifacts:refs});
 assert.deepEqual(receipt.receipt.artifacts,refs);assert.equal(receipt.receipt.nextDigest,d);assert.equal((await r.current()).digest,d);
 assert.equal(await hashBytes((await r.readArtifact(j.digest,refs[0].sha256)).bytes),refs[0].sha256);
 await assert.rejects(()=>r.readArtifact(j.digest,'f'.repeat(64)),/artifact-not-in-receipt/);
 await assert.rejects(()=>store('kantent.read',{...actor,ownerId:'other_owner',grantId:'other_owner-grant'}).readArtifact(j.digest,refs[0].sha256),/artifact-receipt-missing/);
 await assert.rejects(()=>r.putReadArtifact(j,claim.fence,refs[0],new Uint8Array(refs[0].bytes)),/artifact-write-denied/);
 await db.prepare('UPDATE kantent_owner_grants SET revoked_ms=? WHERE id=?').bind(Date.now(),actor.grantId).run();
 await assert.rejects(()=>r.readArtifact(j.digest,refs[0].sha256),/artifact-receipt-missing/);
});
