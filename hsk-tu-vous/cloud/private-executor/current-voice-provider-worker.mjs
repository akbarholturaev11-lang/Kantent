// Same private DO/Worker broker; no extra service or public endpoint. Real
// existing account and actual operator-pinned zero-additional-cost evidence
// must be configured, otherwise ordinary import/reuse remain available and
// fresh provider operation is explicitly HOLD.
import {readOpenRouterFreeVoiceRoute} from './openrouter-live-free-route.mjs';
import {hashBytes,verifiedSnapshotWeb,ctaCachePath} from './canonical-snapshot-contract.mjs';
import {canonicalVoiceProfileDigest,canonicalVoiceTake,parseCanonicalVoiceRequest,makeCanonicalVoiceStep,VOICE_METHODS} from '../../scripts/voice-provider-contract.mjs';
import {createVoiceProviderJournal} from './voice-provider-journal.mjs';
import {runVoiceProviderStep} from './voice-provider-broker.mjs';
import {voiceScopeFromCalendar} from './current-voice-operation-contract.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true}),fail=x=>{throw Error(x)};
const hash=x=>hashBytes(enc.encode(typeof x==='string'?x:JSON.stringify(x)));
const held={enabled:false};
async function boundedR2(bucket,key,sha,max=16*1024*1024){
 const o=await bucket.get(key);if(!o||o.size>max)fail('voice-private-proof-missing');const b=new Uint8Array(await o.arrayBuffer());if(await hashBytes(b)!==sha)fail('voice-private-proof-hash');return JSON.parse(dec.decode(b));
}
export async function currentVoiceCacheProof({env,task,snapshot,store}){
 // Verified original archive bootstrap membership, not merely a nonempty cache
 // directory. Preserve every prior seeded cache object byte-for-byte.
 const row=await env.JOBS.prepare("SELECT snapshot_digest,archive_digest FROM kantent_canonical_imports WHERE owner=? AND source_revision=? AND state='seeded' AND cursor=objects LIMIT 1").bind(task.actor.ownerId,env.KANTENT_CURRENT_RELEASE_SHA256).first();
 if(!row||!H(row.snapshot_digest)||!H(row.archive_digest))fail('voice-cache-bootstrap-unverified');
 const old=await verifiedSnapshotWeb(await boundedR2(env.ARTIFACTS,'canonical/private/v1/'+task.actor.ownerId+'/snapshots/'+row.snapshot_digest,row.snapshot_digest));
 if(old.digest!==row.snapshot_digest||old.value.ownerId!==task.actor.ownerId||old.value.sourceRevision!==env.KANTENT_CURRENT_RELEASE_SHA256)fail('voice-cache-bootstrap-binding');
 const entries=snapshot.manifest.entries.filter(e=>!e.deleted&&ctaCachePath(e.path)),current=new Map(entries.map(e=>[e.path,e]));
 for(const e of old.value.entries.filter(e=>!e.deleted&&ctaCachePath(e.path))){const found=current.get(e.path);if(!found||found.sha256!==e.sha256||found.bytes!==e.bytes)fail('voice-cache-old-entry-changed')}
 // New cache entries are independently complete and immutable at source CAS.
 const seeded=new Set(old.value.entries.filter(e=>!e.deleted&&ctaCachePath(e.path)).map(e=>e.path)),dirs=new Set(entries.filter(e=>!seeded.has(e.path)).map(e=>e.path.split('/').slice(0,2).join('/')));
 for(const dir of dirs)for(const n of ['voice.wav','words.json','captions.vtt','receipt.json'])if(!current.has(dir+'/'+n)||seeded.has(dir+'/'+n))fail('voice-cache-new-entry-incomplete');
 const status=await store.status(task.job),head=await store.current();if(status?.state!=='running'||status.fence!==task.fence||head?.digest!==snapshot.digest)fail('voice-cache-stale');
 return{verified:true,syncComplete:true,ownerId:task.actor.ownerId,sourceRevision:env.KANTENT_CURRENT_RELEASE_SHA256,cacheManifestDigest:await hash(entries),files:entries.length,seedSnapshotDigest:old.digest};
}
async function exactSnapshotJson(snapshot,store,p){
 const e=snapshot.manifest.entries.find(x=>x.path===p&&!x.deleted);
 if(!e||e.bytes>16*1024*1024)fail('voice-source-metadata-unseeded');
 const b=await store.readBlob(snapshot.manifest.ownerId,e.sha256,e.bytes);if(b.length!==e.bytes||await hashBytes(b)!==e.sha256)fail('voice-source-metadata-sha');
 return JSON.parse(dec.decode(b));
}
export async function currentVoiceScopeWeb({job,snapshot,store}){
 const cal=await exactSnapshotJson(snapshot,store,'content/calendar.json');return voiceScopeFromCalendar(job,cal,snapshot.manifest);
}
// Verified evidence is operator-pinned exact PRIVATE receipt from a genuine
// existing provider account/pricing readback. No API pricing claim is inferred
// from a :free model name or from an MCP payload. No such receipt is installed
// by this source. Short TTL requires actual independent refresh before dispatch.
async function pinnedRouteReceipt(env,transport='openrouter'){
 const direct=transport==='gemini-direct';
 if(direct&&env.KANTENT_CURRENT_GEMINI_DIRECT_ENABLED!=='1')return null;
 const sha=direct?env.KANTENT_CURRENT_GEMINI_ROUTE_RECEIPT_SHA256:env.KANTENT_CURRENT_VOICE_ROUTE_RECEIPT_SHA256,key=direct?env.GEMINI_API_KEY:env.OPENROUTER_API_KEY;
 if(env.KANTENT_CURRENT_VOICE_PROVIDER_STAGE!=='1'||!H(sha)||typeof key!=='string'||!key.trim())return null;
 const r=await boundedR2(env.ARTIFACTS,'authority/voice-provider-route/'+sha+'.json',sha,128*1024),now=Date.now();
 if(r?.kind!==(direct?'verified-existing-gemini-direct-authority-v1':'verified-existing-openrouter-zero-incremental-cost-v1')||r.proofSource!=='existing-provider-account-readback'||r.existingAuthorized!==true||!H(r.accountDigest)||r.credentialFingerprint!==await hash(key)||!H(r.providerReadbackSha256)||!Number.isSafeInteger(r.checkedAtMs)||r.checkedAtMs>now||now-r.checkedAtMs>300000||
  !Number.isSafeInteger(r.expiresMs)||r.expiresMs<=now||r.expiresMs>r.checkedAtMs+300000||!Array.isArray(r.routes)||!r.routes.length||r.routes.length>16)return null;
 const readback=await boundedR2(env.ARTIFACTS,'authority/voice-provider-readback/'+r.providerReadbackSha256+'.json',r.providerReadbackSha256,512*1024);
 if(!readback||readback.kind!=='existing-provider-account-readback-v1'||readback.accountDigest!==r.accountDigest||readback.credentialFingerprint!==r.credentialFingerprint||readback.checkedAtMs!==r.checkedAtMs)return null;
 return{...r,receiptSha256:sha};
}
async function routeReceipt(env,transport,readFetcher){let pinned;try{pinned=await pinnedRouteReceipt(env,transport)}catch{};return pinned||(transport==='openrouter'?readOpenRouterFreeVoiceRoute(env,readFetcher):null)}
const modelSlug=p=>p.ttsModel.startsWith('fish-audio/')?p.ttsModel:'google/'+p.ttsModel;
const routeFor=(r,method,model,locale)=>r.routes.find(x=>x.method===method&&x.model===model&&x.locale===locale&&Number.isSafeInteger(x.maximumAdditionalCostMicros)&&x.maximumAdditionalCostMicros>=0&&(x.maximumAdditionalCostMicros===0||H(r.existingBudgetDigest)&&Number.isSafeInteger(r.existingBudgetMicros)&&r.existingBudgetMicros>=x.maximumAdditionalCostMicros)&&H(x.routeEvidenceDigest));
export function createCurrentVoiceWorkerProvider(env,{fetcher=fetch,readFetcher=fetch}={}){
 return{
  async prepare({task,snapshot,store}){
   if(task.job.name!=='generate_voice')return held;
   try{
    const scope=await currentVoiceScopeWeb({job:task.job,snapshot,store}),profile=await exactSnapshotJson(snapshot,store,scope.profile);
    const locale={ru:'ru-RU',tg:'tg-TJ',uz:'uz-UZ'}[scope.lang],transport=profile.transport??env.KANTENT_CURRENT_VOICE_DEFAULT_TRANSPORT??'openrouter',model=transport==='gemini-direct'?profile.ttsModel:modelSlug(profile);
    if(!['openrouter','gemini-direct'].includes(transport)||transport==='gemini-direct'&&locale!=='tg-TJ')return held;const receipt=await routeReceipt(env,transport,readFetcher);if(!receipt)return held;
    if(profile.locale!==locale||!['approved','pending-owner-approval'].includes(profile.status)||profile.modelDecisionRequired===true||
     profile.status==='pending-owner-approval'&&profile.sampleEpisodeId!==scope.id||!routeFor(receipt,transport+'-tts-v1',model,locale))return held;
    // A Tajik fresh take either uses local Whisper DTW alignment (when explicitly
    // enabled on the verified Linux runner via KANTENT_TG_LOCAL_WHISPER=1) or
    // must have an approved STT route receipt before purchasing TTS.
    if(locale==='tg-TJ'&&env.KANTENT_TG_LOCAL_WHISPER!=='1'&&!routeFor(receipt,transport+'-stt-v1',transport==='gemini-direct'?'gemini-3.5-transcribe':'google/gemini-3.5-transcribe',locale))return held;
    const cacheProof=await currentVoiceCacheProof({env,task,snapshot,store});
    return{enabled:true,transport,cacheProof,scope,profile:{digest:canonicalVoiceProfileDigest(profile,transport),...(transport==='gemini-direct'?{styleSha256:await hash(profile.spokenStyle??'')}: {}),status:profile.status,sampleEpisodeId:profile.sampleEpisodeId??null,locale,model,voice:profile.voiceName,speed:locale==='uz-UZ'&&profile.ttsModel.startsWith('fish-audio/')?1.12:1},accountDigest:receipt.accountDigest,routeReceiptSha256:receipt.receiptSha256};
   }catch{return held}
  },
  async dispatch({task,snapshot,store,pending,raw}){
   const v=task.voiceRuntime;if(v?.enabled!==true)return{state:'blocked'};
   const receipt=await routeReceipt(env,v.transport,readFetcher);
   if(!receipt||receipt.accountDigest!==v.accountDigest||receipt.receiptSha256!==v.routeReceiptSha256)fail('voice-route-proof-stale');
   if(pending.jobDigest!==task.job.digest||pending.fence!==task.fence)fail('voice-step-fence');
   const request=parseCanonicalVoiceRequest(pending.request.method,raw),take=canonicalVoiceTake(pending.take),step=makeCanonicalVoiceStep({takeDigest:take.takeDigest,request});
   if(JSON.stringify(request)!==JSON.stringify(pending.request)||JSON.stringify(step)!==JSON.stringify(pending.step)||take.takeDigest!==pending.take.takeDigest||take.ownerId!==task.actor.ownerId||take.episodeId!==v.scope.id||take.locale!==v.profile.locale||take.profileDigest!==v.profile.digest||take.transport!==v.transport)fail('voice-step-source');
   const p=pending.canonicalPlan;
   if(!p||p.planDigest!==pending.planDigest||p.narrationHash!==take.narrationHash||p.cacheManifestDigest!==v.cacheProof.cacheManifestDigest||!H(p.priorTakeEvidenceDigest)||p.model!==v.profile.model||p.voice!==v.profile.voice||p.speed!==v.profile.speed||p.styleSha256!==v.profile.styleSha256)fail('voice-step-plan');
   const planValue={mode:p.mode,narrationHash:p.narrationHash,chunks:p.chunks,cacheManifestDigest:p.cacheManifestDigest,priorTakeEvidenceDigest:p.priorTakeEvidenceDigest,allowedTtsTextHashes:p.allowedTtsTextHashes,model:p.model,voice:p.voice,speed:p.speed,...(p.styleSha256?{styleSha256:p.styleSha256}:{})};
   if(await hash(planValue)!==p.planDigest)fail('voice-step-plan-digest');
   const route=routeFor(receipt,request.method,request.model,take.locale);if(!route)fail('voice-step-route');
   const q={ownerId:task.actor.ownerId,epoch:task.actor.epoch,jobDigest:task.job.digest,snapshotDigest:task.job.snapshotDigest,sourceRevision:snapshot.manifest.sourceRevision,fence:task.fence,grantId:task.actor.grantId,clientId:task.actor.clientId,resource:task.actor.resource,takeDigest:take.takeDigest,stepDigest:step.stepDigest,method:request.method,bodySha256:request.bodySha256,profileDigest:take.profileDigest,narrationHash:take.narrationHash,episodeId:take.episodeId,locale:take.locale,model:request.model};
   const journal=createVoiceProviderJournal({db:env.JOBS,actor:task.actor,job:task.job,fence:task.fence,sourceRevision:snapshot.manifest.sourceRevision});
   let stage;
   if(VOICE_METHODS[request.method].kind==='tts'){
    const chunk=p.chunks?.find(c=>c.textSha256===request.textSha256);
    if(!chunk||!p.allowedTtsTextHashes?.includes(request.textSha256)||request.voice!==v.profile.voice||request.speed!==v.profile.speed||request.model!==v.profile.model||request.styleSha256!==v.profile.styleSha256)fail('voice-step-canonical-chunk');
    const w=pending.whisperProof;
    const localWhisperVerified=['ru-RU','uz-UZ','tg-TJ'].includes(take.locale)?w?.verified===true&&w.actualModelLoadVerified===true&&w.locale===take.locale&&w.releaseDigest===snapshot.manifest.sourceRevision&&H(w.binSha256)&&H(w.modelSha256):false;
    stage={voice:request.voice,textSha256:request.textSha256,speed:request.speed,canonicalChunkDigest:await hash(chunk),firstTakeOrVerifiedResume:true,localWhisperVerified};
   }else{
    // Pinned private canonical runner must independently hash actual saved
    // parent WAV plus exact derived clip and bind the same request body.
    const clip=pending.clipProof;
    if(take.locale!=='tg-TJ'||clip?.verified!==true||clip.audioSha256!==request.audioSha256||clip.audioBytes!==request.audioBytes||clip.language!==request.language||!H(clip.parentTakeSha256)||clip.bodySha256!==request.bodySha256)fail('voice-stt-clip-proof');
    stage={parentTakeSha256:clip.parentTakeSha256,audioSha256:request.audioSha256,audioBytes:request.audioBytes,language:request.language,canonicalDerivedClipVerified:true};
   }
   const proof={...q,...stage,verified:true,planDigest:p.planDigest,existingProviderAccountDigest:receipt.accountDigest,routeVerificationDigest:route.routeEvidenceDigest,maxAdditionalCostMicros:route.maximumAdditionalCostMicros,existingBudgetDigest:receipt.existingBudgetDigest,existingBudgetMicros:receipt.existingBudgetMicros,existingAuthorizedRoute:true,cacheCompleteVerified:true,profileApprovedOrDesignatedSample:true,checkedAtMs:receipt.checkedAtMs,expiresMs:Math.min(receipt.expiresMs,task.deadline)};
   return runVoiceProviderStep({enabled:true,job:task.job,fence:task.fence,actor:task.actor,sourceRevision:snapshot.manifest.sourceRevision,take,method:request.method,raw,journal,bucket:env.ARTIFACTS,authorizeStep:async()=>proof,
    secretForExistingAccount:async x=>({verified:x.accountDigest===receipt.accountDigest,accountDigest:receipt.accountDigest,secret:v.transport==='gemini-direct'?env.GEMINI_API_KEY:env.OPENROUTER_API_KEY}),providerFetch:fetcher});
  }
 };
}
