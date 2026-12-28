// Fixed existing provider-only protocol, shared by private runner and Worker.
// No generic URL, bearer credential, caller-selected provider, or price claim.
import {createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),ID=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x),PLAIN=x=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const SHA=x=>createHash('sha256').update(x).digest('hex'),enc=new TextEncoder(),fail=x=>{throw Error(x)};
export const PRIVATE_VOICE_BEARER_SENTINEL='kantent-private-broker-no-credential';
export const VOICE_METHODS=Object.freeze({
 'openrouter-tts-v1':Object.freeze({url:'https://openrouter.ai/api/v1/audio/speech',requestMax:256*1024,responseMax:128*1024*1024,kind:'tts'}),
 'gemini-direct-tts-v1':Object.freeze({url:'https://generativelanguage.googleapis.com/v1beta/interactions',requestMax:256*1024,responseMax:128*1024*1024,kind:'tts'}),
 'gemini-direct-stt-v1':Object.freeze({url:null,requestMax:32*1024*1024,responseMax:16*1024*1024,kind:'stt'}),
 'openrouter-stt-v1':Object.freeze({url:'https://openrouter.ai/api/v1/audio/transcriptions',requestMax:32*1024*1024,responseMax:16*1024*1024,kind:'stt'})
});
const freeFish=new Set(['fish-audio/s3-pro:free','fish-audio/s2.1-pro-free:free']),ttsModels=new Set([...freeFish,'google/gemini-3.8-flash-lite-tts','google/gemini-3.8-flash-tts']);
const exactKeys=(o,required,optional=[])=>PLAIN(o)&&required.every(k=>Object.hasOwn(o,k))&&Object.keys(o).every(k=>required.includes(k)||optional.includes(k));
export function canonicalVoiceProfileDigest(profile,transport=profile?.transport??'openrouter'){
 if(!profile||!ID(profile.profileId)||!['ru-RU','tg-TJ','uz-UZ'].includes(profile.locale)||!ID(profile.voiceName)||typeof profile.ttsModel!=='string'||!Number.isSafeInteger(profile.sampleRateHz)||!Number.isSafeInteger(profile.channels)||!Number.isSafeInteger(profile.mp3BitrateKbps))fail('voice-profile-identity');
 const keys=['profileId','locale','provider','ttsModel','voiceName','transcriptionModel','spokenStyle','outputFormat','mp3BitrateKbps','sampleRateHz','channels'];
 const stable=Object.fromEntries(keys.map(k=>[k,profile[k]??null]));if(profile.transport&&profile.transport!==transport||!['openrouter','gemini-direct'].includes(transport))fail('voice-profile-transport');stable.transport=transport;
 return SHA(JSON.stringify(stable));
}
export function canonicalVoiceTake({ownerId,episodeId,locale,profileDigest,narrationHash,transport}){
 if(!ID(ownerId)||typeof episodeId!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(episodeId)||!['ru-RU','tg-TJ','uz-UZ'].includes(locale)||!H(profileDigest)||!H(narrationHash)||!['openrouter','gemini-direct'].includes(transport)||transport==='gemini-direct'&&locale!=='tg-TJ')fail('voice-take-identity');
 // Stable across fenced attempts, grant change, and snapshot revision after
 // checkpoint. New-take override requires separate exact owner policy and is
 // NOT supported by this zero-new-cost path.
 const value={version:1,ownerId,episodeId,locale,profileDigest,narrationHash,transport};
 return{...value,takeDigest:SHA(JSON.stringify(value))};
}
export function parseCanonicalVoiceRequest(method,raw){
 const def=VOICE_METHODS[method];if(!def||!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>def.requestMax)fail('voice-provider-request-size');
 let p;try{p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}catch{fail('voice-provider-request-json')}
 if(method==='gemini-direct-tts-v1'){
  const u=p?.input?.[0],c=u?.content?.[0],g=p?.generation_config?.speech_config?.[0],a=c?.annotations;
  if(!exactKeys(p,['model','input','response_format','generation_config'])||p.model!=='gemini-3.8-flash-tts'||!Array.isArray(p.input)||p.input.length!==1||!exactKeys(u,['type','content'])||u.type!=='user_input'||!Array.isArray(u.content)||u.content.length!==1||!exactKeys(c,['type','text'],['annotations'])||c.type!=='text'||typeof c.text!=='string'||!c.text.trim()||c.text.length>24000||a!==undefined&&(!Array.isArray(a)||a.length!==1||!exactKeys(a[0],['type','style'])||a[0].type!=='speech_metadata'||typeof a[0].style!=='string'||a[0].style.length>4000)||!exactKeys(p.response_format,['type'])||p.response_format.type!=='audio'||!exactKeys(p.generation_config,['speech_config'])||!Array.isArray(p.generation_config.speech_config)||p.generation_config.speech_config.length!==1||!exactKeys(g,['voice'])||!ID(g.voice))fail('voice-provider-direct-tts-shape');
  return{method,bodySha256:SHA(raw),bytes:raw.byteLength,model:p.model,voice:g.voice,textSha256:SHA(c.text),speed:1,styleSha256:SHA(a?.[0]?.style??'')};
 }
 if(method==='gemini-direct-stt-v1'){
  if(!exactKeys(p,['model','input_audio','language_codes'])||p.model!=='gemini-3.5-transcribe'||!Array.isArray(p.language_codes)||p.language_codes.length<1||p.language_codes.length>2||new Set(p.language_codes).size!==p.language_codes.length||p.language_codes.some(x=>!['tg-TJ','cmn-Hans-CN'].includes(x)))fail('voice-provider-direct-stt-shape');
  const q={model:'google/gemini-3.5-transcribe',input_audio:p.input_audio,response_format:'verbose_json',timestamp_granularities:['word']};
  const b=parseCanonicalVoiceRequest('openrouter-stt-v1',enc.encode(JSON.stringify(q)));
  return{...b,method,bodySha256:SHA(raw),bytes:raw.byteLength,model:p.model,language:JSON.stringify(p.language_codes)};
 }
 if(def.kind==='tts'){
  if(!exactKeys(p,['model','input','voice','response_format'],['speed'])||!ttsModels.has(p.model)||typeof p.input!=='string'||!p.input.trim()||p.input.length>24000||!ID(p.voice)||p.response_format!=='pcm'||(p.speed!==undefined&&p.speed!==1.12))fail('voice-provider-tts-shape');
  return{method,bodySha256:SHA(raw),bytes:raw.byteLength,model:p.model,voice:p.voice,textSha256:SHA(p.input),speed:p.speed??1};
 }
 if(!exactKeys(p,['model','input_audio','response_format','timestamp_granularities'],['language'])||p.model!=='google/gemini-3.5-transcribe'||
  !exactKeys(p.input_audio,['data','format'])||!['mp3','wav'].includes(p.input_audio.format)||typeof p.input_audio.data!=='string'||!p.input_audio.data.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(p.input_audio.data)||p.input_audio.data.length%4!==0||
  p.response_format!=='verbose_json'||JSON.stringify(p.timestamp_granularities)!=='["word"]'||p.language!==undefined&&!['ru','tg','uz','zh'].includes(p.language))fail('voice-provider-stt-shape');
 const bytes=Buffer.from(p.input_audio.data,'base64'),header=bytes.subarray(0,12);if(bytes.toString('base64')!==p.input_audio.data)fail('voice-provider-stt-base64');
 if(bytes.length<12||(p.input_audio.format==='wav'?new TextDecoder().decode(header.subarray(0,4))!=='RIFF'||new TextDecoder().decode(header.subarray(8,12))!=='WAVE':!(header[0]===73&&header[1]===68&&header[2]===51||header[0]===255&&(header[1]&224)===224)))fail('voice-provider-stt-format');
 return{method,bodySha256:SHA(raw),bytes:raw.byteLength,model:p.model,audioSha256:SHA(bytes),audioBytes:bytes.length,format:p.input_audio.format,language:p.language??null};
}
export function makeCanonicalVoiceStep({takeDigest,request}){
 if(!H(takeDigest)||!VOICE_METHODS[request?.method]||!H(request.bodySha256)||!Number.isSafeInteger(request.bytes))fail('voice-step-identity');
 const value={version:1,takeDigest,method:request.method,bodySha256:request.bodySha256};
 return{...value,stepDigest:SHA(JSON.stringify(value))};
}
export function canonicalVoiceRequestFromFetch(url,options){
 const method=typeof url==='string'&&Object.keys(VOICE_METHODS).find(k=>VOICE_METHODS[k].url===url);
 const headers=new Headers(options?.headers);
 // Child's canonical helper gets only the conspicuous sentinel. A real key
 // here would be a release misconfiguration; fail rather than transmitting.
 if(!method||options?.method!=='POST'||(method==='gemini-direct-tts-v1'?headers.get('x-goog-api-key')!==PRIVATE_VOICE_BEARER_SENTINEL||headers.get('api-revision')!=='2026-05-20':headers.get('authorization')!=='Bearer '+PRIVATE_VOICE_BEARER_SENTINEL)||headers.get('content-type')!=='application/json'||typeof options.body!=='string')fail('voice-private-fetch-denied');
 const raw=enc.encode(options.body),request=parseCanonicalVoiceRequest(method,raw);return{request,raw};
}
export function verifyVoiceStepAuthority({job,fence,actor,sourceRevision,take,step,request,proof,now=Date.now()}){
 if(!job||job.name!=='generate_voice'||job.ownerId!==actor?.ownerId||job.epoch!==actor.epoch||job.args?.forceNewTake===true||actor?.verified!==true||!actor.scopes?.includes('kantent.manage')||
  !H(job.digest)||!H(job.snapshotDigest)||!H(sourceRevision)||!Number.isSafeInteger(fence)||fence<1||!Number.isSafeInteger(actor.deadlineMs)||actor.deadlineMs<=now||!Number.isSafeInteger(actor.tokenExpiryMs)||actor.tokenExpiryMs<=now||!ID(actor.grantId)||typeof actor.clientId!=='string'||typeof actor.resource!=='string'||
  take?.ownerId!==job.ownerId||canonicalVoiceTake(take).takeDigest!==take.takeDigest||JSON.stringify(makeCanonicalVoiceStep({takeDigest:take.takeDigest,request}))!==JSON.stringify(step))fail('voice-step-job-binding');
 if(!request.method.startsWith(take.transport+'-'))fail('voice-step-transport');
 const q={ownerId:job.ownerId,epoch:job.epoch,jobDigest:job.digest,snapshotDigest:job.snapshotDigest,sourceRevision,fence,grantId:actor.grantId,clientId:actor.clientId,resource:actor.resource,takeDigest:take.takeDigest,stepDigest:step.stepDigest,method:request.method,bodySha256:request.bodySha256,profileDigest:take.profileDigest,narrationHash:take.narrationHash,episodeId:take.episodeId,locale:take.locale,model:request.model};
 if(!PLAIN(proof)||proof.verified!==true||Object.entries(q).some(([k,v])=>proof[k]!==v)||!H(proof.planDigest)||!H(proof.existingProviderAccountDigest)||!H(proof.routeVerificationDigest)||
  (!Number.isSafeInteger(proof.maxAdditionalCostMicros)||proof.maxAdditionalCostMicros<0||proof.maxAdditionalCostMicros>0&&(!H(proof.existingBudgetDigest)||!Number.isSafeInteger(proof.existingBudgetMicros)||proof.existingBudgetMicros<proof.maxAdditionalCostMicros))||proof.existingAuthorizedRoute!==true||proof.cacheCompleteVerified!==true||!Number.isSafeInteger(proof.checkedAtMs)||proof.checkedAtMs>now||now-proof.checkedAtMs>300000||
  !Number.isSafeInteger(proof.expiresMs)||proof.expiresMs<=now||proof.expiresMs>actor.deadlineMs||proof.profileApprovedOrDesignatedSample!==true)fail('voice-step-authority-unverified');
 if(VOICE_METHODS[request.method].kind==='tts'){
  if(proof.voice!==request.voice||proof.textSha256!==request.textSha256||proof.speed!==request.speed||proof.firstTakeOrVerifiedResume!==true||!H(proof.canonicalChunkDigest))fail('voice-tts-canonical-plan');
 }else{
  if(!H(proof.parentTakeSha256)||proof.audioSha256!==request.audioSha256||proof.audioBytes!==request.audioBytes||proof.language!==request.language||proof.canonicalDerivedClipVerified!==true||take.locale!=='tg-TJ')fail('voice-remote-stt-policy');
 }
 // RU + UZ must have their existing local Whisper route verified before any
 // TTS; never fall back to a remote provider merely because runtime is absent.
 if(VOICE_METHODS[request.method].kind==='tts'&&['ru-RU','uz-UZ'].includes(take.locale)&&proof.localWhisperVerified!==true)fail('voice-whisper-required');
 return{...q,planDigest:proof.planDigest,routeVerificationDigest:proof.routeVerificationDigest,existingProviderAccountDigest:proof.existingProviderAccountDigest,expiresMs:proof.expiresMs,maxAdditionalCostMicros:proof.maxAdditionalCostMicros,existingBudgetDigest:proof.existingBudgetDigest??null,existingBudgetMicros:proof.existingBudgetMicros??0};
}
export function validProviderResponseContentType(method,type){
 const mime=typeof type==='string'&&type.length<=512?type.split(';')[0].trim().toLowerCase():'';
 return method==='openrouter-tts-v1'?['audio/pcm','application/octet-stream'].includes(mime):['openrouter-stt-v1','gemini-direct-tts-v1','gemini-direct-stt-v1'].includes(method)&&mime==='application/json';
}
