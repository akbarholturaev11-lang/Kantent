import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';import {Miniflare} from 'miniflare';
import {zernioFixture,callCanonical} from '../../integrations/current-zernio-fixture.mjs';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {verifiedSnapshotWeb,hashBytes} from '../../private-executor/canonical-snapshot-contract.mjs';
import {stageOwnerExactApproval,confirmOwnerExactApproval} from '../src/owner-exact-approval.mjs';
import {lifecycleDigest} from '../../../scripts/cloud-lifecycle-registry.mjs';
import {issuePublicationMedia,servePublicationMedia,loadConnectedPublicationHandoff} from '../../integrations/current-publication-media.mjs';
import {prepareCurrentZernioReadback,executeCurrentZernioReadback} from '../../integrations/current-zernio-readback.mjs';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),ownerId='kantent_owner',release='a'.repeat(64),resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp',origin=new URL(resource).origin;
const sha=x=>createHash('sha256').update(x).digest('hex'),enc=new TextEncoder();
async function setup(t){
 const f=await zernioFixture(t),approval=f.baseApproval,target=approval.publicationIntent.platforms[0],mediaPath=path.relative(f.w,path.join(f.folder,'video.mp4'));
 const mf=new Miniflare({workers:[{config:{name:'kantent-publication-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'publication-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const file of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql','0013_cloud_publication_media_capabilities.sql']){
  const sql=(await fs.readFile(path.join(source,'cloud/migrations',file),'utf8')).replace(/^--.*$/gm,'');for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const expiry=Date.now()+600000;
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture-credential','fixture-public').run();
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:owner.oauth.scopes},store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:release});
 const bytes=await fs.readFile(path.join(f.w,mediaPath)),map=await fs.readFile(path.join(f.w,'content/publication-destinations.json'));
 const entries=[{path:mediaPath,sha256:sha(bytes),bytes:bytes.length},{path:'content/publication-destinations.json',sha256:sha(map),bytes:map.length}];
 await store.putBlob({ownerId,sha256:sha(bytes),bytes:new Uint8Array(bytes)});await store.putBlob({ownerId,sha256:sha(map),bytes:new Uint8Array(map)});
 // Reset only the isolated synthetic fixture's previous result, not any
 // real archive. This models the first connected handoff after approval.
 await fs.writeFile(path.join(f.folder,'approval.json'),JSON.stringify(approval));
 const statusPath=path.join(f.folder,'status.json'),status=JSON.parse(await fs.readFile(statusPath,'utf8'));
 status.stage='owner-approved-for-zernio-publishing';await fs.writeFile(statusPath,JSON.stringify(status));
 await fs.rm(path.join(f.folder,'publications.json'),{force:true});
 await fs.writeFile(path.join(f.w,'content/feedback/publications.json'),JSON.stringify({schemaVersion:1,records:[]}));
 for(const rel of ['content/calendar.json','content/feedback/publications.json',...['episode.json','status.json','post.md','captions.srt'].map(x=>path.relative(f.w,path.join(f.folder,x)))]){
  const raw=await fs.readFile(path.join(f.w,rel));entries.push({path:rel,sha256:sha(raw),bytes:raw.length});await store.putBlob({ownerId,sha256:sha(raw),bytes:new Uint8Array(raw)});
 }
 const initial={version:1,ownerId,sourceRevision:release,entries},prev=await store.seed(initial),name='approve_video_package',args={date:'2027-01-04',language:'ru',publicationIntent:approval.publicationIntent},evidence='e'.repeat(64);
 const env={JOBS:db,ARTIFACTS:bucket,KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:release,KANTENT_ZERNIO_DESTINATIONS_SHA256:sha(map),KANTENT_PUBLICATION_MEDIA_ENABLED:'1'};
 const ticket=await stageOwnerExactApproval({env,owner,capability:name,args,snapshotDigest:prev,loadVerifiedCandidate:async q=>({...q,kind:'final-platform-package-v1',evidenceDigest:evidence,display:['Synthetic original exact approval fixture'],technicalVerdict:'PASS',visualVerdict:'PASS',publicationAuthorized:false})});
 const challenge='x'.repeat(43);await db.prepare("INSERT INTO kantent_owner_challenges(id,kind,expires_ms)VALUES(?,'consent',?)").bind(challenge,expiry).run();
 assert(await confirmOwnerExactApproval(env,{requestId:ticket.requestId,requestDigest:ticket.requestDigest,epoch:1,challengeId:challenge},expiry));
 const toolDigest=await lifecycleDigest({name,ownerId,payload:args}),digest=await hashBytes(enc.encode(JSON.stringify({toolDigest,snapshotDigest:prev,sourceRevision:release,epoch:1}))),j={ownerId,epoch:1,name,args,snapshotDigest:prev,digest,exactApproval:{requestId:ticket.requestId,evidenceDigest:evidence}};
 const claim=await store.claim(j);assert.equal(claim.state,'claimed');
 const b=enc.encode(JSON.stringify(approval)),entry={path:path.relative(f.w,path.join(f.folder,'approval.json')),sha256:sha(b),bytes:b.length};
 await store.putJobBlob(j,claim.fence,{ownerId,sha256:entry.sha256,bytes:b});
 const next={...initial,entries:[...entries,entry]},nextDigest=(await verifiedSnapshotWeb(next)).digest;
 const prepared={state:'prepared',value:{approval,published:false},receipt:{version:1,ownerId,epoch:1,jobDigest:digest,snapshotDigest:prev,sourceRevision:release,nextDigest,delta:[{...entry,previous:null}]},next};
 const committed=await store.commit(j,claim.fence,prepared);assert.equal(committed.state,'committed');
 const request={env,owner,deadline:expiry,args:{approvalJobDigest:digest,language:'ru',platform:target.platform,accountId:target.accountId,role:'video'}};
 return{db,bucket,actor,store,env,request,bytes,initial,next,entry,nextDigest,digest,fixture:f,target};
}
test('actual D1 exact proof consumed + private R2 verified MP4, HEAD and ranges preserve same specific expiring opaque capability; no provider calls',async t=>{
 const f=await setup(t);
 await assert.rejects(()=>issuePublicationMedia({...f.request,owner:{...f.request.owner,oauth:{...f.request.owner.oauth,scopes:['kantent.read']}}}));
 await assert.rejects(()=>issuePublicationMedia({...f.request,args:{...f.request.args,accountId:'f'.repeat(24)}}));
 const result=await issuePublicationMedia(f.request);assert.equal(result.sha256,sha(f.bytes));assert.equal(result.publicationDispatched,false);assert(result.providerPreflightRequired);assert(!result.mediaUrl.includes(sha(f.bytes)));
 const url=result.mediaUrl,h=await servePublicationMedia(new Request(url,{method:'HEAD'}),f.env);assert.equal(h.status,200);assert.equal(h.headers.get('content-length'),String(f.bytes.length));
 const r=await servePublicationMedia(new Request(url,{headers:{Range:'bytes=5-20'}}),f.env);assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'bytes 5-20/'+f.bytes.length);assert.deepEqual(Buffer.from(await r.arrayBuffer()),f.bytes.subarray(5,21));
 const suffix=await servePublicationMedia(new Request(url,{headers:{Range:'bytes=-15'}}),f.env);assert.equal(suffix.status,206);assert.deepEqual(Buffer.from(await suffix.arrayBuffer()),f.bytes.subarray(-15));
 const full=await servePublicationMedia(new Request(url),f.env);assert.equal(full.status,200);assert.equal(sha(Buffer.from(await full.arrayBuffer())),sha(f.bytes));
 assert.equal((await servePublicationMedia(new Request(url,{headers:{Range:'bytes=0-1,5-9'}}),f.env)).status,416);
 assert.equal((await servePublicationMedia(new Request(url+'?key=anything'),f.env)).status,404);assert.equal((await servePublicationMedia(new Request(origin+'/publication-media/'+'x'.repeat(43)),f.env)).status,404);
 // An unrelated legitimate new immutable head should not invalidate this same approved file.
 const unrelated=enc.encode('{"synthetic":"unrelated"}'),ref={path:'review/other/status.json',sha256:sha(unrelated),bytes:unrelated.length};
 await f.store.putBlob({ownerId,sha256:ref.sha256,bytes:unrelated});
 const next=(await verifiedSnapshotWeb({...f.next,entries:[...f.next.entries,ref]}));await f.bucket.put('canonical/private/v1/'+ownerId+'/snapshots/'+next.digest,enc.encode(JSON.stringify(next.value)));
 await f.db.prepare('UPDATE kantent_canonical_heads SET snapshot_digest=? WHERE owner=?').bind(next.digest,ownerId).run();
 assert.equal((await servePublicationMedia(new Request(url,{method:'HEAD'}),f.env)).status,200);
 // Revoke actual grant; opaque capability ceases immediately.
 await f.db.prepare('UPDATE kantent_owner_grants SET revoked_ms=? WHERE id=?').bind(Date.now(),'fixture-grant').run();assert.equal((await servePublicationMedia(new Request(url),f.env)).status,404);
 const row=await f.db.prepare('SELECT token_sha,media_sha FROM kantent_publication_media_capabilities').first();assert.equal(row.media_sha,sha(f.bytes));assert(!url.includes(row.token_sha));
});

test('new connected first receipt is verified by actual immutable handoff URL in provider GET; wrong source HOLD, native recorder no caller evidence',async t=>{
 const f=await setup(t),handoff=await issuePublicationMedia(f.request),head=await f.store.current(),postId='7'.repeat(24),args={date:'2027-01-04',language:'ru',platforms:[{platform:f.target.platform,accountId:f.target.accountId,accountName:f.target.accountName,postId,status:'failed',verifiedAt:'forged',resultVerifiedBy:'forged'}]},name='record_zernio_publication';
 const toolDigest=await lifecycleDigest({name,ownerId,payload:args}),digest=await hashBytes(enc.encode(JSON.stringify({toolDigest,snapshotDigest:head.digest,sourceRevision:release,epoch:1}))),job={ownerId,epoch:1,name,args,snapshotDigest:head.digest,digest},fence=1;
 const publishedAt=new Date().toISOString(),guard=async q=>q.ownerId===ownerId&&q.jobDigest===digest&&q.snapshotDigest===head.digest&&q.epoch===1&&q.fence===1&&q.scope==='kantent.manage';
 let sourceUrl=origin+'/publication-media/'+'x'.repeat(43),calls=0;
 const q={job,manifest:head.manifest,fence,guard,destinationsSha256:f.env.KANTENT_ZERNIO_DESTINATIONS_SHA256,env:{...f.env,ZERNIO_RU_API_KEY:'synthetic-key-not-real'},
 loadBlob:(o,h,n)=>f.store.readBlob(o,h,n),loadConnectedHandoff:x=>loadConnectedPublicationHandoff(f.env,x),
 fetcher:async(url,init)=>{calls++;assert.equal(init.method,'GET');assert.equal(url,'https://zernio.com/api/v1/posts/'+postId);
 return Response.json({post:{id:postId,status:'published',publishedAt,content:f.target.caption,mediaItems:[{type:'video',url:sourceUrl}],platforms:[{platform:f.target.platform,accountId:f.target.accountId,status:'published',platformPostId:'native-synthetic-connected'}]}})}};
 await assert.rejects(()=>prepareCurrentZernioReadback(q),/unverified/);
 sourceUrl=handoff.mediaUrl;const envelope=await prepareCurrentZernioReadback(q);assert.equal(envelope.verifiedArgs.platforms[0].status,'published');assert.equal(calls,2);
 const result=await executeCurrentZernioReadback({...q,envelope,callCanonical:(n,a)=>callCanonical(f.fixture.w,n,a)});
 assert.equal(result.value.publicationDispatched,false);assert.equal(result.value.publications.records[0].platforms[0].postId,postId);assert.equal(result.value.publications.records[0].platforms[0].status,'published');
});
