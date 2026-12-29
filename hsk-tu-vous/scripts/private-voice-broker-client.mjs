// Child-side fixed private provider IPC. Local CLI behavior stays untouched
// unless launched by the private supervisor. No credential or outbound fetch.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createReadStream} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {parseCanonicalVoiceRequest,canonicalVoiceRequestFromFetch,canonicalVoiceTake,canonicalVoiceProfileDigest,makeCanonicalVoiceStep,validProviderResponseContentType,VOICE_METHODS,PRIVATE_VOICE_BEARER_SENTINEL} from './voice-provider-contract.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),G=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x),fail=x=>{throw Error(x)};
async function hashFile(file){const h=createHash('sha256');let bytes=0;for await(const b of createReadStream(file)){bytes+=b.length;h.update(b)}return{sha256:h.digest('hex'),bytes}}
export function parsePrivateVoiceContext(raw){
 let c;try{c=JSON.parse(raw)}catch{fail('private-voice-context')}
 if(!c||!H(c.jobDigest)||!H(c.snapshotDigest)||!H(c.releaseDigest)||!G(c.releaseCommit)||!Number.isSafeInteger(c.fence)||c.fence<1||!Number.isSafeInteger(c.deadlineMs)||c.deadlineMs<=Date.now()||
  canonicalVoiceTake(c.take).takeDigest!==c.take.takeDigest)fail('private-voice-context');
 return c;
}
export function privateVoiceBrokerClient({workspace,env=process.env,ipc=process}={}){
 if(env.KANTENT_PRIVATE_VOICE_IPC!=='1')return null;
 if(typeof ipc.send!=='function'||typeof ipc.on!=='function'||typeof workspace!=='string'||!path.isAbsolute(workspace))fail('private-voice-ipc-missing');
 const context=parsePrivateVoiceContext(env.KANTENT_PRIVATE_VOICE_CONTEXT),folder=path.join(workspace,'.voice-provider-ipc');
 const pending=new Map();
 ipc.on('message',m=>{
  const p=pending.get(m?.requestId);if(!p||m.kind!=='kantent-private-voice-reply-v1'||m.jobDigest!==context.jobDigest||m.fence!==context.fence)return;
  pending.delete(m.requestId);clearTimeout(p.timer);
  if(m.error)p.reject(Error('private-voice-provider-blocked'));else p.resolve(m.value);
 });
 const ask=(action,value)=>new Promise((resolve,reject)=>{
  const remaining=context.deadlineMs-Date.now();if(remaining<=0){reject(Error('private-voice-deadline'));return}
  const requestId=randomUUID(),timer=setTimeout(()=>{pending.delete(requestId);reject(Error('private-voice-provider-hold'))},Math.min(remaining,120000));
  pending.set(requestId,{resolve,reject,timer});
  ipc.send({kind:'kantent-private-voice-request-v1',action,requestId,jobDigest:context.jobDigest,fence:context.fence,value},err=>{if(err){clearTimeout(timer);pending.delete(requestId);reject(Error('private-voice-ipc-failed'))}});
 });
 async function sourceProof(mode='generation'){
  const p=await ask('source-proof',{mode});
  if(p?.localHeadSha!==context.releaseCommit||p?.dirtySourceSha256!==context.snapshotDigest||p?.releaseDigest!==context.releaseDigest||p?.branchSafety!=='cloud-private-voice-'+(mode==='import'?'import':'generation')+'-source-attested'||p.publicationAuthorized!==false||
   !Number.isFinite(Date.parse(p.verifiedAt))||Date.parse(p.verifiedAt)>Date.now()||Date.now()-Date.parse(p.verifiedAt)>300000)fail('private-voice-source-proof');
  return p;
 }
 const client={
  context,apiKey:PRIVATE_VOICE_BEARER_SENTINEL,sourceProof,
  close(){for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('private-voice-ipc-closed'))}pending.clear();if(ipc.connected&&typeof ipc.disconnect==='function')ipc.disconnect();},
  assertProfile(profile,id,locale){
   if(id!==context.take.episodeId||locale!==context.take.locale||canonicalVoiceProfileDigest(profile,context.take.transport)!==context.take.profileDigest||
    !['approved','pending-owner-approval'].includes(profile.status)||(profile.status==='pending-owner-approval'&&profile.sampleEpisodeId!==id))fail('private-voice-profile-proof');
  },
  async commitCanonicalPlan(plan){
   if(plan?.narrationHash!==context.take.narrationHash||!Array.isArray(plan.chunks)||plan.chunks.length<1||plan.chunks.length>2||!plan.chunks.every(x=>H(x.textSha256)&&Array.isArray(x.sceneIds)&&x.sceneIds.length>0)||
     !['continuous-pilot','continuous-with-cached-cta'].includes(plan.mode))fail('private-voice-plan');
   const r=await ask('canonical-plan',plan);if(r?.accepted!==true||!H(r.planDigest))fail('private-voice-plan-unverified');return r.planDigest;
  },
  async transcribeGemini({model,audioPath,parentWav,languageCodes}){
   const raw=new TextEncoder().encode(JSON.stringify({model,input_audio:{data:(await fs.readFile(audioPath)).toString('base64'),format:audioPath.endsWith('.wav')?'wav':'mp3'},language_codes:languageCodes}));
   const request=parseCanonicalVoiceRequest('gemini-direct-stt-v1',raw);
   const response=await client.submit(request,raw,{audioPath,parentWav});
   return response.json();
  },
  async fetch(url,options,clipPaths){
   const {request,raw}=canonicalVoiceRequestFromFetch(url,options);
   return client.submit(request,raw,clipPaths);
  },
  async submit(request,raw,clipPaths){
   if(!request.method.startsWith(context.take.transport+'-'))fail('private-voice-transport');
   const step=makeCanonicalVoiceStep({takeDigest:context.take.takeDigest,request});
   await fs.mkdir(folder,{mode:0o700,recursive:true});if(await fs.realpath(folder)!==folder)fail('private-voice-ipc-directory');
   const file=path.join(folder,step.stepDigest+'.request');
   await fs.writeFile(file,raw,{flag:'wx',mode:0o600}).catch(e=>{if(e.code!=='EEXIST')throw e});
   if(await fs.realpath(file)!==file)fail('private-voice-ipc-file');
   const d=await hashFile(file);if(d.sha256!==request.bodySha256||d.bytes!==request.bytes)fail('private-voice-ipc-request-mismatch');
   let clip;
   if(VOICE_METHODS[request.method].kind==='stt'){
    if(context.take.locale!=='tg-TJ'||!clipPaths?.audioPath||!clipPaths?.parentWav)fail('private-voice-stt-clip-required');
    const ap=path.relative(workspace,clipPaths.audioPath),pp=path.relative(workspace,clipPaths.parentWav),parent=path.posix.dirname(pp);
    if(!pp.startsWith('review/')||!pp.endsWith('/voice.wav')||!ap.startsWith(parent+'/')||[ap,pp].some(p=>p.includes('..')||path.isAbsolute(p)))fail('private-voice-stt-clip-path');
    // Parent independently re-hashes these fixed internal paths from the
    // original canonical saved take; they never become MCP or Worker paths.
    clip={audioPath:ap,parentWav:pp};
   }
   const r=await ask('provider-step',{step,request,...(clip?{clip}:{})});
   if(r?.stepDigest!==step.stepDigest||!H(r.receiptSha256)||!H(r.responseSha256)||!Number.isSafeInteger(r.responseBytes)||r.responseBytes<1||r.responseBytes>VOICE_METHODS[request.method].responseMax||!validProviderResponseContentType(request.method,r.contentType))fail('private-voice-ipc-receipt');
   const result=path.join(folder,step.stepDigest+'.response');if(await fs.realpath(result)!==result)fail('private-voice-ipc-response-file');
   const h=await hashFile(result);if(h.sha256!==r.responseSha256||h.bytes!==r.responseBytes)fail('private-voice-ipc-response-integrity');
   return new Response(Readable.toWeb(createReadStream(result)),{status:200,headers:{'content-type':r.contentType,'content-length':String(r.responseBytes),'cache-control':'no-store'}});
  }
 };
 return client;
}
