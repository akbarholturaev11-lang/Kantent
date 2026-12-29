import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {PrivateCurrentController,currentNames,currentScope} from '../../private-executor/current-controller.mjs';
import {createCurrentHandler} from '../../private-executor/current-service.mjs';
import {createCurrentVoiceWorkerProvider} from '../../private-executor/current-voice-provider-worker.mjs';
import {verifiedSnapshotWeb,hashBytes} from '../../private-executor/canonical-snapshot-contract.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),ownerId='kantent_owner',revision='a'.repeat(64),releaseCommit='b'.repeat(40),resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp',date='2027-01-04',H=x=>createHash('sha256').update(x).digest('hex');
const vttTime=ms=>new Date(ms).toISOString().slice(11,23);
async function fixture(t){
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-voice-transport-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const src=path.join(local,'source-fixture');await fs.mkdir(src);
 for(const n of ['scripts','content','src'])await fs.cp(path.join(root,n),path.join(src,n),{recursive:true});
 await fs.symlink(await fs.realpath(path.join(root,'node_modules')),path.join(src,'node_modules'),'dir');
 const lib=await import(pathToFileURL(path.join(src,'scripts/lib.mjs')).href);
 const {item,episode}=await lib.getRunEpisodeByDate(date),id=item.id,review='review/'+id,folder=review+'/voice-imports/synthetic-fixture';
 episode.voiceTextHash=lib.narrationHash(episode);await lib.writeJson(path.join(src,review,'episode.json'),episode);
 await fs.mkdir(path.join(src,folder),{recursive:true});
 const audioPath=folder+'/voice.wav',captionsPath=folder+'/captions.vtt',words=episode.scenes.flatMap(s=>s.narration.trim().split(/\s+/)),step=300,voiceDuration=(words.length*step+300)/1000;
 // Synthetic test tone, NOT actual owner voice. High-resolution WAV proves
 // full exact >16MiB source/output streams without degrading or re-encoding.
 execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','sine=frequency=440:duration='+voiceDuration,'-ar','192000','-ac','2','-c:a','pcm_s24le',path.join(src,audioPath)]);
 const vtt='WEBVTT\n\n'+words.map((w,i)=>vttTime(i*step)+' --> '+vttTime(i*step+250)+'\n'+w).join('\n\n')+'\n';await fs.writeFile(path.join(src,captionsPath),vtt);
 const entries=[],blobs=new Map();
 for(const p of ['content/calendar.json','content/voice-profile.json','content/locales/tg/voice-profile.json',review+'/episode.json',review+'/status.json',audioPath,captionsPath]){
  const b=await fs.readFile(path.join(src,p));const e={path:p,sha256:H(b),bytes:b.length};entries.push(e);blobs.set(e.sha256,b);
 }
 const manifest={version:1,ownerId,sourceRevision:revision,entries};return{local,manifest,blobs,id,review,audioPath,captionsPath,words,voiceTextHash:episode.voiceTextHash};
}
test('actual direct TG private transport + canonical import and reuse',async t=>{
 assert.ok(currentNames.includes('import_voice_artifacts'));assert.ok(currentNames.includes('generate_voice'));assert.equal(currentScope('generate_voice'),'kantent.manage');
 const f=await fixture(t),audio=f.manifest.entries.find(e=>e.path===f.audioPath),captions=f.manifest.entries.find(e=>e.path===f.captionsPath);assert.ok(audio.bytes>16*1024*1024);
 const mf=new Miniflare({workers:[{config:{name:'kantent-voice-local',compatibilityDate:'2026-12-17',manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},env:{JOBS:{type:'d1',id:'voice-wire-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const n of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql','0009_cloud_voice_provider_journal.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',n),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const now=Date.now(),expiry=now+600000;
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture-credential','fixture-public').run();
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',now,expiry,now).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:owner.oauth.scopes};
 const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision});
 // Synthetic local fixture bootstrap: exact private objects written and
 // verified before operator seed; no real owner data or external upload.
 const snapshot=await verifiedSnapshotWeb(f.manifest),plan=H('synthetic fixture verified archive plan');
 for(const [sha,b] of f.blobs)await bucket.put('canonical/private/v1/'+ownerId+'/blobs/'+sha,b);
 await db.prepare("INSERT INTO kantent_canonical_imports(owner,plan_digest,archive_digest,snapshot_digest,source_revision,epoch,cursor,objects,state) VALUES(?,?,?,?,?,?,?,?,'verified')").bind(ownerId,plan,H('synthetic fixture archive'),snapshot.digest,revision,1,f.blobs.size,f.blobs.size).run();
 const initial=await store.seed(f.manifest,{archivePlanDigest:plan});assert.equal(initial,snapshot.digest);await db.prepare("UPDATE kantent_canonical_imports SET state='seeded' WHERE plan_digest=?").bind(plan).run();
 const data=new Map(),calls=[];let handler;
 const container={running:false,start(options){this.running=true;assert.equal(options.enableInternet,false);assert.equal(Object.hasOwn(options.env,'OPENROUTER_API_KEY'),false);handler=createCurrentHandler({root:f.local,release:async()=>({sourceRevision:revision,releaseCommit,root,runtime:{}})});},async destroy(){this.running=false;handler=null},async setInactivityTimeout(){},
  getTcpPort(port){assert.equal(port,8080);return{fetch:(url,init)=>{calls.push(new URL(url).pathname);return handler(new Request(url,{...init,...(init?.body instanceof ReadableStream?{duplex:'half'}:{})}))}}}};
 const storage={async get(k){return data.get(k)},async put(k,v){data.set(k,structuredClone(v))},async delete(k){data.delete(k)},async setAlarm(){},async transaction(fn){return fn(this)}};
 const ctx={container,storage},env={KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{}};
 let attestations=0;
 const config={attestGitSource:async({job})=>{attestations++;return{kind:'github-main-source-readback',releaseCommit,releaseDigest:revision,snapshotDigest:job.snapshotDigest,remoteMainSha:releaseCommit,remoteBranchSha:releaseCommit,branch:'main',mainAncestorVerified:true,checkedAtMs:Date.now()}}};
 let c=new PrivateCurrentController(ctx,env,config);
 async function drain(){for(let i=0;i<500;i++){if(!await c.active())return;await c.tick();await new Promise(r=>setTimeout(r,30));}throw Error('voice-controller-not-drained')}
 const args={date,language:'ru',audioPath:f.audioPath,captionsPath:f.captionsPath};
 assert.equal((await c.enqueue(owner,{name:'import_voice_artifacts',args,expectedSourceDigest:'f'.repeat(64)})).reason,'source_snapshot_changed');
 await assert.rejects(()=>c.enqueue(owner,{name:'import_voice_artifacts',args:{...args,audioPath:'/tmp/foreign.wav'},expectedSourceDigest:initial}),/current-voice-artifact-args/);
 const q=await c.enqueue(owner,{name:'import_voice_artifacts',args,expectedSourceDigest:initial});assert.equal(q.state,'queued');await drain();
 const imported=await c.status(owner,q.jobDigest,'kantent.manage');assert.equal(imported?.state,'committed',JSON.stringify(imported));assert.equal(imported.value.audioSha256,audio.sha256);assert.equal(imported.value.captionsSha256,captions.sha256);assert.equal(imported.value.captionCount,f.words.length);assert.equal(imported.value.providerRequests,0);assert.equal(imported.value.publicationAuthorized,false);assert.equal(attestations,1);
 assert.ok(imported.receipt.delta.some(e=>e.path.endsWith('/voice.wav')&&e.bytes===audio.bytes));const after=await store.current();assert.notEqual(after.digest,initial);
 const actual=await hashBytes(new Uint8Array(await new Response(await store.openBlob(ownerId,audio.sha256,audio.bytes)).arrayBuffer()));assert.equal(actual,audio.sha256);
 // New DO/controller, same durable source and prior receipt; native reuse
 // does not need a new owner confirmation or provider key/source fetch.
 c=new PrivateCurrentController(ctx,env,config);
 const reusedQ=await c.enqueue(owner,{name:'generate_voice',args:{date,language:'ru'},expectedSourceDigest:after.digest});assert.equal(reusedQ.state,'queued');await drain();
 const reused=await c.status(owner,reusedQ.jobDigest,'kantent.manage');assert.equal(reused?.state,'committed',JSON.stringify(reused));assert.equal(reused.value.reusedImportedVoice,true);assert.equal(reused.value.providerRequests,0);assert.deepEqual(reused.receipt.delta,[]);assert.equal((await store.current()).digest,after.digest);assert.equal(attestations,1);
 const replay=await c.enqueue(owner,{name:'generate_voice',args:{date,language:'ru'},expectedSourceDigest:after.digest});assert.equal(replay.state,'committed');assert.deepEqual(replay.receipt,reused.receipt);
 const fresh=await c.enqueue(owner,{name:'generate_voice',args:{date:'2027-01-06',language:'ru'},expectedSourceDigest:after.digest});assert.equal(fresh.state,'queued');await drain();
 const hold=await c.status(owner,fresh.jobDigest,'kantent.manage');assert.equal(hold?.state,'committed');assert.equal(hold.value.state,'blocked');assert.equal(hold.value.reason,'fresh-voice-provider-not-enabled');assert.deepEqual(hold.receipt.delta,[]);assert.equal(hold.value.providerRequests,0);
 assert.equal((await store.current()).digest,after.digest);assert.equal(calls.some(x=>x.includes('provider-step')),false);
 const rows=await db.prepare('SELECT count(*) n FROM kantent_voice_provider_steps').first();assert.equal(rows.n,0);
 // Controlled local-only provider transport fixture: actual Worker broker,
 // D1 journal, private R2 receipt and original forked generator. A synthetic
 // tone response is NOT real generated speech or actual provider output.
 // Stop at the real TG STT request (simulate an unanswered local stub) rather
 // than invent words/claim voice alignment. Preserve the canonical checkpoint.
 const fakeKey='synthetic-local-noncredential',account=H('synthetic local account'),fingerprint=H(fakeKey),checkedAt=Date.now();
 const readback={kind:'existing-provider-account-readback-v1',accountDigest:account,credentialFingerprint:fingerprint,checkedAtMs:checkedAt,fixture:'synthetic-only'};
 const rawReadback=Buffer.from(JSON.stringify(readback)),readSha=H(rawReadback);await bucket.put('authority/voice-provider-readback/'+readSha+'.json',rawReadback);
 const route={kind:'verified-existing-gemini-direct-authority-v1',proofSource:'existing-provider-account-readback',existingAuthorized:true,accountDigest:account,credentialFingerprint:fingerprint,providerReadbackSha256:readSha,checkedAtMs:checkedAt,expiresMs:checkedAt+240000,routes:[
  {method:'gemini-direct-tts-v1',model:'gemini-3.8-flash-tts',locale:'tg-TJ',maximumAdditionalCostMicros:0,routeEvidenceDigest:H('synthetic TTS evidence')},
  {method:'gemini-direct-stt-v1',model:'gemini-3.5-transcribe',locale:'tg-TJ',maximumAdditionalCostMicros:0,routeEvidenceDigest:H('synthetic STT evidence')}
 ]};
 const routeRaw=Buffer.from(JSON.stringify(route)),routeSha=H(routeRaw);await bucket.put('authority/voice-provider-route/'+routeSha+'.json',routeRaw);
 const syntheticEnv={...env,KANTENT_CURRENT_VOICE_PROVIDER_STAGE:'1',KANTENT_CURRENT_GEMINI_ROUTE_RECEIPT_SHA256:routeSha,GEMINI_API_KEY:fakeKey,KANTENT_CURRENT_GEMINI_DIRECT_ENABLED:'1',KANTENT_CURRENT_VOICE_DEFAULT_TRANSPORT:'gemini-direct'};
 let tts=0,stt=0;
 const pcm=Buffer.alloc(24000*2*20);for(let i=0;i<pcm.length/2;i++)pcm.writeInt16LE(Math.round(3000*Math.sin(i*2*Math.PI*440/24000)),i*2);
 const testProvider=createCurrentVoiceWorkerProvider(syntheticEnv,{fetcher:async(url,options)=>{
  assert.equal(options.headers['x-goog-api-key'],fakeKey);assert.equal(options.redirect,'error');
  if(url==='https://generativelanguage.googleapis.com/v1beta/interactions'){tts++;assert.equal(JSON.parse(Buffer.from(options.body).toString()).model,'gemini-3.8-flash-tts');const w=Buffer.alloc(44+pcm.length);w.write('RIFF');w.writeUInt32LE(w.length-8,4);w.write('WAVEfmt ',8);w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(1,22);w.writeUInt32LE(24000,24);w.writeUInt32LE(48000,28);w.writeUInt16LE(2,32);w.writeUInt16LE(16,34);w.write('data',36);w.writeUInt32LE(pcm.length,40);pcm.copy(w,44);return Response.json({output_audio:{data:w.toString('base64')}})}
  if(url==='https://generativelanguage.googleapis.com/upload/v1beta/files'){stt++;assert.match(JSON.parse(Buffer.from(options.body).toString()).file.display_name,/hsk-private-voice-/);throw Error('synthetic local interrupted STT; no network')}
  throw Error('unapproved URL');
 }});
 c=new PrivateCurrentController(ctx,syntheticEnv,{...config,voiceProvider:testProvider});
 const controlled=await c.enqueue(owner,{name:'generate_voice',args:{date:'2027-01-06',language:'tg'},expectedSourceDigest:after.digest});assert.equal(controlled.state,'queued');await drain();
 const held=await c.status(owner,controlled.jobDigest,'kantent.manage');assert.equal(held?.state,'committed',JSON.stringify(held));assert.equal(held.value.state,'voice-held-preserve-checkpoint',JSON.stringify(held.value));assert.equal(tts,1);assert.equal(stt,1);
 assert.ok(held.receipt.delta.some(x=>x.path.endsWith('/checkpoint.json')));assert.ok(held.receipt.delta.some(x=>x.path.endsWith('/voice.wav')));assert.ok(calls.includes('/v1/current/provider-step'));assert.ok(calls.includes('/v1/current/provider-request'));assert.ok(calls.includes('/v1/current/provider-receipt'));assert.ok(calls.includes('/v1/current/provider-refuse'));
 const journal=await db.prepare('SELECT method,state FROM kantent_voice_provider_steps ORDER BY method').all();
 assert.deepEqual(journal.results,[{method:'gemini-direct-stt-v1',state:'uncertain'},{method:'gemini-direct-tts-v1',state:'complete'}]);

});
