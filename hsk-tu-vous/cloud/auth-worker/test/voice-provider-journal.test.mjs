import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {createHash} from 'node:crypto';
import {createVoiceProviderJournal} from '../../private-executor/voice-provider-journal.mjs';
import {runVoiceProviderStep,captureVoiceProviderResponse,openVoiceProviderReceipt} from '../../private-executor/voice-provider-broker.mjs';
import {canonicalVoiceTake,parseCanonicalVoiceRequest,makeCanonicalVoiceStep,verifyVoiceStepAuthority,PRIVATE_VOICE_BEARER_SENTINEL,canonicalVoiceRequestFromFetch} from '../../../scripts/voice-provider-contract.mjs';
import {synthesizeOpenRouterWav} from '../../../scripts/openrouter-voice.mjs';
import {isValidWavBuffer} from '../../../scripts/voice-checkpoint.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),ownerId='kantent_owner',resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const H=x=>createHash('sha256').update(x).digest('hex'),enc=new TextEncoder(),sourceRevision=H('fixture release'),snapshotDigest=H('fixture snapshot'),job={name:'generate_voice',ownerId,epoch:1,snapshotDigest,digest:H('fixture job'),args:{date:'2027-01-04',language:'ru',forceNewTake:false}},fence=1;
const take=canonicalVoiceTake({ownerId,episodeId:'synthetic-fixture',locale:'ru-RU',profileDigest:H('fixture profile runtime config'),narrationHash:H('fixture narration'),transport:'openrouter'});
const body=text=>enc.encode(JSON.stringify({model:'fish-audio/s3-pro:free',input:text,voice:'SyntheticVoice',response_format:'pcm'}));
function context(actor,raw,overrides={}){
 const request=parseCanonicalVoiceRequest('openrouter-tts-v1',raw),step=makeCanonicalVoiceStep({takeDigest:take.takeDigest,request});
 const proof={verified:true,ownerId,epoch:1,jobDigest:job.digest,snapshotDigest,sourceRevision,fence,grantId:actor.grantId,clientId:actor.clientId,resource,takeDigest:take.takeDigest,stepDigest:step.stepDigest,method:request.method,bodySha256:request.bodySha256,profileDigest:take.profileDigest,narrationHash:take.narrationHash,episodeId:take.episodeId,locale:take.locale,model:request.model,planDigest:H('synthetic existing canonical plan'),existingProviderAccountDigest:H('synthetic existing account'),routeVerificationDigest:H('synthetic zero-price proof fixture'),maxAdditionalCostMicros:0,existingAuthorizedRoute:true,cacheCompleteVerified:true,checkedAtMs:Date.now(),expiresMs:actor.deadlineMs,profileApprovedOrDesignatedSample:true,voice:request.voice,textSha256:request.textSha256,speed:request.speed,firstTakeOrVerifiedResume:true,canonicalChunkDigest:H('synthetic canonical chunk'),localWhisperVerified:true,...overrides};
 return{request,step,proof};
}
test('real Workerd D1/R2 provider reservation/replay with synthetic stored PCM; no actual provider contact; ambiguous dispatch cannot retry',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'voice-provider-local',compatibilityDate:'2026-12-17',manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},env:{JOBS:{type:'d1',id:'voice-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0009_cloud_voice_provider_journal.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',f),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 const now=Date.now(),expiry=now+600000;
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture-credential','fixture-public').run();
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',now,expiry,now).run();
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']};
 await db.prepare('INSERT INTO kantent_canonical_heads(owner,source_revision,snapshot_digest) VALUES(?,?,?)').bind(ownerId,sourceRevision,snapshotDigest).run();
 await db.prepare("INSERT INTO kantent_canonical_jobs(owner,digest,source_revision,previous_digest,epoch,scope,initiating_grant,initiating_client,initiating_resource,fence,attempts,state,lease_until_ms) VALUES(?,?,?,?,?,'kantent.manage',?,?,?,?,1,'running',?)").bind(ownerId,job.digest,sourceRevision,snapshotDigest,1,actor.grantId,actor.clientId,resource,fence,expiry).run();
 const journal=createVoiceProviderJournal({db,actor,job,fence,sourceRevision});
 const raw=body('synthetic local PCM fixture'),c=context(actor,raw),a=verifyVoiceStepAuthority({job,fence,actor,sourceRevision,take,...c});
 const competing=await Promise.all([journal.reserve(a,c.request),journal.reserve(a,c.request)]);assert.equal(competing.filter(x=>x.state==='reserved').length,1);assert.equal(competing.filter(x=>x.state==='blocked').length,1);
 // Synthetic local test bytes, NOT generated by or attributed to provider.
 const pcm=new Uint8Array(2*1024*1024+2);for(let i=0;i<pcm.length;i+=2){pcm[i]=i/2%251;pcm[i+1]=0}
 const stored=await captureVoiceProviderResponse({bucket,authority:a,request:c.request,response:new Response(pcm,{headers:{'content-type':'audio/pcm;rate=24000;channels=1','content-length':String(pcm.length)}})});
 assert.equal(stored.responseSha256,H(pcm));await journal.complete(a,c.request,stored);
 let outbound=0,secretReads=0;
 const run=async(raw,enabled=true,overrides={})=>{const x=context(actor,raw,overrides);return runVoiceProviderStep({enabled,job,fence,actor,sourceRevision,take,method:'openrouter-tts-v1',raw,journal,bucket,authorizeStep:async()=>x.proof,secretForExistingAccount:async()=>{secretReads++;return{verified:true,accountDigest:x.proof.existingProviderAccountDigest,secret:'synthetic-not-a-real-key'}},providerFetch:async()=>{outbound++;throw Error('synthetic interrupted transport; no network')}})};
 const off=await run(body('disabled'),false);assert.equal(off.reason,'voice-provider-not-enabled');assert.equal(outbound,0);assert.equal(secretReads,0);
 // Reuse the original canonical provider parser on exact local fixture
 // readback. The injected fetch does NOT contact any provider.
 const wav=await synthesizeOpenRouterWav({apiKey:PRIVATE_VOICE_BEARER_SENTINEL,model:'fish-audio/s3-pro:free',voice:'SyntheticVoice',text:'synthetic local PCM fixture',fetchImpl:async(url,options)=>{
  const parsed=canonicalVoiceRequestFromFetch(url,options);assert.equal(parsed.request.bodySha256,c.request.bodySha256);const r=await run(parsed.raw);assert.equal(r.state,'ready');return r.response;
 }});
 assert.ok(isValidWavBuffer(wav));assert.equal(H(wav.subarray(44)),H(pcm));assert.equal(outbound,0);assert.equal(secretReads,0);
 const changed=body('synthetic ambiguous dispatch fixture');
 await assert.rejects(()=>run(changed,true,{maxAdditionalCostMicros:1}),/authority-unverified/);
 await assert.rejects(()=>run(changed,true,{localWhisperVerified:false}),/whisper-required/);
 assert.equal(outbound,0);
 const uncertain=await run(changed);assert.equal(uncertain.reason,'voice-provider-dispatch-uncertain-no-auto-retry');assert.equal(outbound,1);
 const retry=await run(changed);assert.equal(retry.reason,'voice-provider-dispatch-uncertain-no-auto-retry');assert.equal(outbound,1);
 const stale=createVoiceProviderJournal({db,actor,job,fence:2,sourceRevision});assert.equal(await stale.stillAuthorized({...a,fence:2},c.request),false);
 await db.prepare('UPDATE kantent_owner_grants SET revoked_ms=? WHERE id=?').bind(Date.now(),actor.grantId).run();
 await assert.rejects(()=>openVoiceProviderReceipt({bucket,authority:a,request:c.request,ref:{...stored},journal}),/replay-denied/);
});
test('fixed transport rejects wrong URL, real bearer, substituted voice and remote RU/UZ STT',async()=>{
 assert.throws(()=>canonicalVoiceRequestFromFetch('https://example.test/voice',{method:'POST',headers:{authorization:'Bearer '+PRIVATE_VOICE_BEARER_SENTINEL,'content-type':'application/json'},body:'{}'}),/fetch-denied/);
 assert.throws(()=>canonicalVoiceRequestFromFetch('https://openrouter.ai/api/v1/audio/speech',{method:'POST',headers:{authorization:'Bearer externally-supplied','content-type':'application/json'},body:'{}'}),/fetch-denied/);
 const raw=body('synthetic exact text'),actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:Date.now()+600000,deadlineMs:Date.now()+600000,scopes:['kantent.manage']};
 const c=context(actor,raw,{voice:'OtherVoice'});assert.throws(()=>verifyVoiceStepAuthority({job,fence,actor,sourceRevision,take,...c}),/canonical-plan/);
 const audio=Buffer.from([82,73,70,70,0,0,0,0,87,65,86,69]),stt=enc.encode(JSON.stringify({model:'google/gemini-3.5-transcribe',input_audio:{data:audio.toString('base64'),format:'wav'},response_format:'verbose_json',timestamp_granularities:['word'],language:'ru'}));
 const rq=parseCanonicalVoiceRequest('openrouter-stt-v1',stt),step=makeCanonicalVoiceStep({takeDigest:take.takeDigest,request:rq}),proof={...context(actor,raw).proof,method:rq.method,model:rq.model,bodySha256:rq.bodySha256,stepDigest:step.stepDigest,audioSha256:rq.audioSha256,audioBytes:rq.audioBytes,language:'ru',parentTakeSha256:H('synthetic parent'),canonicalDerivedClipVerified:true};
 assert.throws(()=>verifyVoiceStepAuthority({job,fence,actor,sourceRevision,take,request:rq,step,proof}),/remote-stt-policy/);
});
