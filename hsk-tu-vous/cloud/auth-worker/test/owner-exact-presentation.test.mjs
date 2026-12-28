import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,generateKeyPairSync,sign} from 'node:crypto';
import {readFile} from 'node:fs/promises';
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
test('actual same-origin review delivery gates one Passkey; absent/stale/foreign/forged material denied',async t=>{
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
 const bucket=await mf.getR2Bucket('ARTIFACTS'), raw=[Buffer.from('synthetic presentation video bytes'),Buffer.from('synthetic captions text')],items=raw.map((b,i)=>({role:i?'captions':'video',label:'Instagram',path:'review/fixture/'+(i?'captions.srt':'video.mp4'),sha256:hash(b).toString('hex'),bytes:b.length,mime:i?'text/plain':'video/mp4'}));
 const {verifiedSnapshotWeb}=await import('../../private-executor/canonical-snapshot-contract.mjs');
 const manifest=await verifiedSnapshotWeb({version:1,ownerId,sourceRevision:release,entries:items.map(({path,sha256,bytes})=>({path,sha256,bytes}))});const snap=manifest.digest;
 for(let n=0;n<items.length;n++)await bucket.put('canonical/private/v1/'+ownerId+'/blobs/'+items[n].sha256,raw[n]);
 await bucket.put('canonical/private/v1/'+ownerId+'/snapshots/'+snap,JSON.stringify(manifest.value));
 await db.prepare('INSERT INTO kantent_canonical_heads(owner,source_revision,snapshot_digest) VALUES(?,?,?)').bind(ownerId,release,snap).run();
 const env={JOBS:db,ARTIFACTS:bucket,KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:release};
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,scopes:['kantent.read','kantent.manage'],expiresMs:expiry,deadlineMs:expiry}};
 const args={date:'2026-12-28',language:'ru',publicationIntent:{mode:'scheduled'}};
 const capability='approve_video_package';
 // Fixture backend evidence only; production has no registered candidate loader
 // or exact approval operation yet. A provisional visual HOLD is not eligible.
 const candidate=async query=>({...query,kind:'final-platform-package-v1',evidenceDigest:evidence,technicalVerdict:'PASS',visualVerdict:'AWAITING_OWNER_REVIEW',presentation:items,publicationAuthorized:false,
 display:['Synthetic final exact package fixture','Instagram example account; no actual media or publication']});
 await assert.rejects(()=>stageOwnerExactApproval({env,owner,capability,args,snapshotDigest:snap,loadVerifiedCandidate:async q=>({...await candidate(q),visualVerdict:'HOLD'})}),/exact_package_not_ready/);
 await assert.rejects(()=>stageOwnerExactApproval({env,owner:{...owner,oauth:{...owner.oauth,scopes:['kantent.read']}},capability,args,snapshotDigest:snap,loadVerifiedCandidate:candidate}),/exact_approval_owner_required/);
 const ticket=await stageOwnerExactApproval({env,owner,capability,args,snapshotDigest:snap,loadVerifiedCandidate:candidate});
 assert.equal(ticket.state,'owner-confirmation-required');assert.equal(new URL(ticket.url).hash,'#'+ticket.requestId);assert.deepEqual(ticket.elicitation,{mode:'url',elicitationId:ticket.requestId,message:'Review the exact candidate and confirm once with your existing Kantent Passkey. This records proof only.',url:ticket.url});
 const request=(p,opts={})=>mf.dispatchFetch(origin+p,{...opts,headers:{'cf-connecting-ip':'198.51.100.10',...opts.headers}});
 const post=(p,body,other=origin)=>request(p,{method:'POST',headers:{origin:other,'content-type':'application/json'},body:JSON.stringify(body)});
 const page=await request('/owner/exact-approval');assert.equal(page.status,200);assert.match(await page.text(),/existing Passkey/);
 assert.equal((await post('/owner/exact-approval/options',{requestId:ticket.requestId},'https://evil.example')).status,403);
 assert.equal((await post('/owner/exact-approval/options',{requestId:ticket.requestId,ownerConfirmed:true})).status,403);
 const proofInput={env,owner,requestId:ticket.requestId,capability,args,snapshotDigest:snap,evidenceDigest:evidence};
 assert.equal(await verifiedOwnerExactApproval(proofInput),null);
 assert.equal((await post('/owner/exact-approval/options',{requestId:ticket.requestId})).status,409);
 const plan=await post('/owner/exact-approval/presentation',{requestId:ticket.requestId});assert.equal(plan.status,200);const v=await plan.json();assert.equal(v.items.length,2);assert.equal(v.items[0].path,undefined);assert.equal(v.requestDigest,ticket.requestDigest);
 const bad=await post('/owner/exact-approval/media',{requestId:ticket.requestId,slot:0},'https://evil.example');assert.equal(bad.status,403);
 for(let i=0;i<2;i++){const res=await post('/owner/exact-approval/media',{requestId:ticket.requestId,slot:i});assert.equal(res.status,200);assert.equal(res.headers.get('Cache-Control'),'private, no-store');assert.deepEqual(Buffer.from(await res.arrayBuffer()),raw[i]);}
 const pp=await db.prepare('SELECT COUNT(*) n FROM kantent_owner_presented_media WHERE request_id=?').bind(ticket.requestId).first();assert.equal(pp.n,2);
 const option=await post('/owner/exact-approval/options',{requestId:ticket.requestId});assert.equal(option.status,200,await option.clone().text());const opt=await option.json();
 assert.equal(opt.proposal.requestDigest,ticket.requestDigest);assert.equal(opt.proposal.evidenceDigest,evidence);
 const wrong=await post('/owner/exact-approval/finish',{id:opt.id,response:{ownerConfirmed:true}});assert.equal(wrong.status,400);
 assert.equal(await verifiedOwnerExactApproval(proofInput),null);
 const client=Buffer.from(JSON.stringify({type:'webauthn.get',challenge:opt.options.challenge,origin,crossOrigin:false}));
 const counter=Buffer.alloc(4);counter.writeUInt32BE(1);
 const auth=Buffer.concat([hash(new URL(origin).hostname),Buffer.from([0x05]),counter]);
 const response={id:b64(cred),rawId:b64(cred),type:'public-key',clientExtensionResults:{},response:{clientDataJSON:b64(client),authenticatorData:b64(auth),signature:b64(sign('sha256',Buffer.concat([auth,hash(client)]),pair.privateKey)),userHandle:null}};
 const completed=await post('/owner/exact-approval/finish',{id:opt.id,response});assert.equal(completed.status,200,await completed.clone().text());
 const value=await completed.json();assert.equal(value.confirmed,true);assert.equal(value.contentChanged,false);assert.equal(value.published,false);
 assert.equal((await post('/owner/exact-approval/finish',{id:opt.id,response})).status,403);
 const proof=await verifiedOwnerExactApproval(proofInput);assert.equal(proof.request_digest,ticket.requestDigest);
 assert.equal(await verifiedOwnerExactApproval({...proofInput,args:{...args,date:'2026-12-29'}}),null);
 assert.equal(await verifiedOwnerExactApproval({...proofInput,evidenceDigest:'d'.repeat(64)}),null);
 assert.equal((await db.prepare('SELECT snapshot_digest FROM kantent_canonical_heads WHERE owner=?').bind(ownerId).first()).snapshot_digest,snap);
 await db.prepare('UPDATE kantent_canonical_heads SET snapshot_digest=? WHERE owner=?').bind('d'.repeat(64),ownerId).run();
 assert.equal(await verifiedOwnerExactApproval(proofInput),null);
 await db.prepare('UPDATE kantent_canonical_heads SET snapshot_digest=? WHERE owner=?').bind(snap,ownerId).run();
 await db.prepare('UPDATE kantent_owner_grants SET revoked_ms=? WHERE id=?').bind(Date.now(),'fixture-grant').run();
 assert.equal(await verifiedOwnerExactApproval(proofInput),null);
});
