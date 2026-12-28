import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {Miniflare} from 'miniflare';import {createHash} from 'node:crypto';
import {originalEditorialGuide,registerEditorialGuidance,EDITORIAL_GUIDES} from '../src/current-editorial-guidance.mjs';
import {verifiedSnapshotWeb} from '../../private-executor/canonical-snapshot-contract.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex'),origin='https://kantent-cloud.hsk-ai-shop.workers.dev',release='a'.repeat(64);
test('remote original editorial guide uses exact authorized snapshot with D1/R2, no Mac or Container',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'guides',compatibilityDate:'2026-12-17',manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default{fetch(){return new Response("source fixture")}}'}}},env:{JOBS:{type:'d1',id:'guide'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql']){const s=(await readFile(new URL('../../migrations/'+f,import.meta.url),'utf8')).replace(/^--.*$/gm,'');for(const stmt of s.split(/;\s*(?=CREATE |ALTER |$)/g).filter(x=>x.trim()))await db.prepare(stmt).run()}
 const ownerId='kantent_owner',resource=origin+'/mcp',expiry=Date.now()+60000,entry={path:'content/WORKFLOW.md'},raw=Buffer.from('# Workflow\nA synthetic source fixture, not owner data.\n');
 await db.prepare('INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)').bind(ownerId,'example','test-public').run();
 await db.prepare('INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)').bind('guide-grant',ownerId,'fixture-client','https://fixture.invalid/callback',resource,'["kantent.read"]',Date.now(),expiry,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'guide-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read']}};
 Object.assign(entry,{bytes:raw.length,sha256:hash(raw)});const snap=await verifiedSnapshotWeb({version:1,sourceRevision:release,ownerId,entries:[entry]});
 const root='canonical/private/v1/'+ownerId+'/';await bucket.put(root+'blobs/'+entry.sha256,raw);await bucket.put(root+'snapshots/'+snap.digest,JSON.stringify(snap.value));
 await db.prepare('INSERT INTO kantent_canonical_heads(owner,source_revision,snapshot_digest) VALUES(?,?,?)').bind(ownerId,release,snap.digest).run();
 const context={env:{JOBS:db,ARTIFACTS:bucket,KANTENT_CURRENT_RELEASE_SHA256:release},ctx:{},deadline:expiry,name:'WORKFLOW',verifyOwner:async()=>owner};
 const g=await originalEditorialGuide(context);assert.equal(g.text,raw.toString());assert.equal(g.sha256,entry.sha256);assert.equal(g.snapshotDigest,snap.digest);
 await assert.rejects(()=>originalEditorialGuide({...context,name:'../secrets'}),/guide_denied/);
 await assert.rejects(()=>originalEditorialGuide({...context,expectedSnapshotDigest:'b'.repeat(64)}),/guide_snapshot_changed/);
 await assert.rejects(()=>originalEditorialGuide({...context,name:'SKILLS'}),/guide_unavailable/);
 const resources=[],tools=[];registerEditorialGuidance({registerResource:(n,u)=>resources.push(u),registerTool:n=>tools.push(n)},context.env,{},expiry);assert.equal(resources.length,EDITORIAL_GUIDES.length);assert.deepEqual(tools,['current.guidance']);
 await db.prepare('UPDATE kantent_owner_grants SET revoked_ms=1 WHERE id=?').bind('guide-grant').run();
 await assert.rejects(()=>originalEditorialGuide(context),/guide_snapshot_changed/);
});
