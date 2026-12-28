// Node-side private child/DO mailbox. The existing current job supervisor
// owns HTTP transport; these methods expose only one fixed pending step,
// bound to exact job/fence and verified canonical source plan.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {parsePrivateVoiceContext} from '../../scripts/private-voice-broker-client.mjs';
import {parseCanonicalVoiceRequest,makeCanonicalVoiceStep,VOICE_METHODS,validProviderResponseContentType,canonicalVoiceProfileDigest} from '../../scripts/voice-provider-contract.mjs';
import {createContinuousTtsChunks} from '../../scripts/continuous-tts-plan.mjs';
import {canonicalSpokenTtsText} from '../../scripts/voice-provider-pronunciation.mjs';
import {FISH_AUDIO_FREE_TTS_MODELS,openRouterModel} from '../../scripts/openrouter-voice.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),SHA=x=>createHash('sha256').update(x).digest('hex'),fail=x=>{throw Error(x)};
async function hashFile(p){const h=createHash('sha256');let bytes=0;for await(const b of createReadStream(p)){bytes+=b.length;h.update(b)}return{sha256:h.digest('hex'),bytes}}
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function verifyCanonicalPrivateVoicePlan({context,episode,profile,cacheProof,plan,priorTakeProof}){
 if(!context||episode?.id!==context.take.episodeId||episode.languageCode!==context.take.locale||canonicalVoiceProfileDigest(profile,context.take.transport)!==context.take.profileDigest||
  SHA(episode.scenes.map(s=>s.narration.trim()).join('\n\n')+'\n')!==context.take.narrationHash||
  cacheProof?.verified!==true||!H(cacheProof.cacheManifestDigest)||cacheProof.syncComplete!==true||
  priorTakeProof?.verified!==true||!H(priorTakeProof.evidenceDigest)||!['first-take','verified-resume'].includes(priorTakeProof.state))fail('private-voice-canonical-plan-evidence');
 const mode=cacheProof.exactCachedCta===true?'continuous-with-cached-cta':'continuous-pilot';
 if(plan?.mode!==mode||plan.narrationHash!==context.take.narrationHash)fail('private-voice-cache-plan-mismatch');
 const chunks=mode==='continuous-pilot'?createContinuousTtsChunks(episode):
  [...createContinuousTtsChunks({...episode,scenes:episode.scenes.slice(0,-1)}),...createContinuousTtsChunks({...episode,scenes:[episode.scenes.at(-1)]})];
 const expected=chunks.map(c=>({textSha256:SHA(canonicalSpokenTtsText(c.text,profile.locale,FISH_AUDIO_FREE_TTS_MODELS.has(profile.ttsModel))),sceneIds:c.sceneIds}));
 if(!Array.isArray(plan.chunks)||plan.chunks.length!==expected.length||plan.chunks.some((x,i)=>Object.keys(x).sort().join(',')!=='sceneIds,textSha256'||x.textSha256!==expected[i].textSha256||!eq(x.sceneIds,expected[i].sceneIds)))fail('private-voice-canonical-plan-mismatch');
 // For an existing exact CTA-cache hit the previously approved audio is
 // reused, NOT authorized as another provider request.
 const allowedTtsTextHashes=expected.slice(0,mode==='continuous-pilot'?expected.length:expected.length-1).map(c=>c.textSha256);
 const value={mode,narrationHash:context.take.narrationHash,chunks:expected,cacheManifestDigest:cacheProof.cacheManifestDigest,
  priorTakeEvidenceDigest:priorTakeProof.evidenceDigest,allowedTtsTextHashes,model:context.take.transport==='gemini-direct'?profile.ttsModel:openRouterModel(profile.ttsModel),voice:profile.voiceName,speed:profile.locale==='uz-UZ'&&FISH_AUDIO_FREE_TTS_MODELS.has(profile.ttsModel)?1.12:1,...(context.take.transport==='gemini-direct'?{styleSha256:SHA(profile.spokenStyle??'')}: {})};
 return{accepted:true,planDigest:SHA(JSON.stringify(value)),...value};
}
export function createPrivateVoiceMailbox({workspace,context,child,verifySourceProof,verifyCanonicalPlan}){
 parsePrivateVoiceContext(JSON.stringify(context));if(!path.isAbsolute(workspace)||typeof child?.send!=='function'||typeof verifySourceProof!=='function'||typeof verifyCanonicalPlan!=='function')fail('voice-mailbox-context');
 const folder=path.join(workspace,'.voice-provider-ipc');let plan=null,pending=null,closed=false,locked=false;
 const active=()=>!closed&&Date.now()<context.deadlineMs;
 function reply(m,value,error){if(child.connected===false)return;child.send({kind:'kantent-private-voice-reply-v1',requestId:m.requestId,jobDigest:context.jobDigest,fence:context.fence,...(error?{error:'private-voice-step-blocked'}:{value})},()=>{})}
 const same=m=>active()&&m?.kind==='kantent-private-voice-request-v1'&&m.jobDigest===context.jobDigest&&m.fence===context.fence&&typeof m.requestId==='string'&&/^[a-f0-9-]{36}$/.test(m.requestId);
 async function requestFile(step){
  if(await fs.realpath(folder)!==folder)fail('voice-mailbox-path');
  const f=path.join(folder,step.stepDigest+'.request');if(await fs.realpath(f)!==f||!(await fs.lstat(f)).isFile())fail('voice-mailbox-path');return f;
 }
 async function message(m){
  if(!same(m)||locked){if(same(m))reply(m,null,true);return}
  locked=true;
  try{
   if(m.action==='source-proof'){if(!['generation','import'].includes(m.value?.mode))fail('voice-mailbox-source-mode');const proof=await verifySourceProof({context,mode:m.value.mode});if(!proof)fail('voice-mailbox-source');reply(m,proof);return}
   if(m.action==='canonical-plan'){
    if(pending)fail('voice-mailbox-running-step');const p=await verifyCanonicalPlan(m.value);
    if(p?.accepted!==true||!H(p.planDigest)||!Array.isArray(p.allowedTtsTextHashes)||!p.allowedTtsTextHashes.every(H))fail('voice-mailbox-plan-unverified');
    if(plan&&plan.planDigest!==p.planDigest)fail('voice-mailbox-plan-changed');plan=p;reply(m,{accepted:true,planDigest:p.planDigest});return;
   }
   if(m.action!=='provider-step'||!plan||pending)fail('voice-mailbox-step');
   const {step,request}=m.value??{},def=VOICE_METHODS[request?.method];
   if(!def||!request.method.startsWith(context.take.transport+'-')||!eq(makeCanonicalVoiceStep({takeDigest:context.take.takeDigest,request}),step))fail('voice-mailbox-step-binding');
   const file=await requestFile(step),stat=await fs.stat(file);
   if(stat.size!==request.bytes||stat.size>def.requestMax)fail('voice-mailbox-request-size');
   const raw=await fs.readFile(file),parsed=parseCanonicalVoiceRequest(request.method,raw);
   if(!eq(parsed,request))fail('voice-mailbox-request-mismatch');
   if(def.kind==='tts'&&(!plan.allowedTtsTextHashes.includes(request.textSha256)||plan.model!==request.model||plan.voice!==request.voice||plan.speed!==request.speed||plan.styleSha256!==request.styleSha256))fail('voice-mailbox-canonical-chunk');
   let clipProof;
   if(def.kind==='stt'){
    if(context.take.locale!=='tg-TJ')fail('voice-mailbox-remote-stt-policy');
    const ap=m.value?.clip?.audioPath,pp=m.value?.clip?.parentWav,base=typeof pp==='string'?path.posix.dirname(pp):'';
    const id=context.take.episodeId;
    const roots=['review/'+id+'/tg/gemini-production/','review/promos/'+id+'/tg/gemini-production/'];
    if(typeof ap!=='string'||typeof pp!=='string'||!roots.some(r=>base.startsWith(r)&&/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/.test(base.slice(r.length)))||
     pp!==base+'/voice.wav'||!ap.startsWith(base+'/')||[ap,pp].some(x=>x.split('/').some(y=>!y||y==='.'||y==='..'))||!/[.](?:wav|mp3)$/.test(ap))fail('voice-mailbox-clip-path');
    const exact=async p=>{const f=path.join(workspace,p);if(await fs.realpath(f)!==f||!(await fs.lstat(f)).isFile())fail('voice-mailbox-clip-path');return hashFile(f)};
    const parent=await exact(pp),audio=await exact(ap),metaPath=path.join(workspace,base,'metadata.json');
    if(await fs.realpath(metaPath)!==metaPath||!(await fs.lstat(metaPath)).isFile())fail('voice-mailbox-clip-path');
    const metadata=JSON.parse(await fs.readFile(metaPath,'utf8'));
    if(metadata.episodeId!==id||metadata.wavSha256!==parent.sha256||metadata.production!==true||audio.sha256!==request.audioSha256||audio.bytes!==request.audioBytes)fail('voice-mailbox-clip-hash');
    clipProof={verified:true,parentTakeSha256:parent.sha256,audioSha256:audio.sha256,audioBytes:audio.bytes,language:request.language,bodySha256:request.bodySha256};
   }
   pending={m,step,request,file,clipProof};
  }catch{reply(m,null,true)}finally{locked=false}
 }
 child.on('message',m=>{void message(m)});
 return{
  next(){if(!active()||!pending)return null;return{jobDigest:context.jobDigest,fence:context.fence,take:context.take,step:pending.step,request:pending.request,planDigest:plan.planDigest,canonicalPlan:plan,...(pending.clipProof?{clipProof:pending.clipProof}:{})}},
  async openRequest(stepDigest){
   if(!active()||pending?.step.stepDigest!==stepDigest)fail('voice-mailbox-step-missing');
   const h=await hashFile(pending.file);if(h.sha256!==pending.request.bodySha256||h.bytes!==pending.request.bytes)fail('voice-mailbox-body-integrity');
   return{stream:Readable.toWeb(createReadStream(pending.file)),sha256:h.sha256,bytes:h.bytes};
  },
  async deliver({stepDigest,receiptSha256,responseSha256,responseBytes,contentType,stream}){
   const s=pending;if(!active()||s?.step.stepDigest!==stepDigest||locked||!H(receiptSha256)||!H(responseSha256)||!Number.isSafeInteger(responseBytes)||responseBytes<1||responseBytes>VOICE_METHODS[s.request.method].responseMax||!validProviderResponseContentType(s.request.method,contentType)||!stream)fail('voice-mailbox-receipt');
   locked=true;const file=path.join(folder,stepDigest+'.response');
   try{
    let count=0;const h=createHash('sha256');
    const transform=new Transform({transform(chunk,_enc,cb){count+=chunk.length;if(count>responseBytes){cb(Error('voice-mailbox-large-response'));return}h.update(chunk);cb(null,chunk)},flush(cb){if(count!==responseBytes||h.digest('hex')!==responseSha256){cb(Error('voice-mailbox-response-integrity'));return}cb()}});
    try{await pipeline(Readable.fromWeb(stream),transform,createWriteStream(file,{flags:'wx',mode:0o600}))}catch(e){
     if(e.code!=='EEXIST'){await fs.unlink(file).catch(()=>{});throw e}
     if(await fs.realpath(file)!==file)fail('voice-mailbox-response-path');
    }
    const proof=await hashFile(file);if(proof.sha256!==responseSha256||proof.bytes!==responseBytes||!active())fail('voice-mailbox-response-mismatch');
    pending=null;reply(s.m,{stepDigest,receiptSha256,responseSha256,responseBytes,contentType});return{accepted:true,stepDigest};
   }finally{locked=false}
  },
  refuse(stepDigest){if(pending?.step.stepDigest!==stepDigest)return false;const s=pending;pending=null;reply(s.m,null,true);return true},
  close(){closed=true;if(pending){reply(pending.m,null,true);pending=null}}
 };
}
