// Existing Worker-side provider broker only. Private DO uses one fixed voice
// step; no new service/domain, no public route, no arbitrary target URL.
// This source remains hard off until trusted actual existing account, cost,
// source, owner and runtime proof are supplied. Tests never contact provider.
import {createHash} from 'node:crypto';
import {VOICE_METHODS,parseCanonicalVoiceRequest,makeCanonicalVoiceStep,verifyVoiceStepAuthority,validProviderResponseContentType} from '../../scripts/voice-provider-contract.mjs';
import {executeDirectGeminiVoiceStep} from './direct-gemini-voice-provider.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),SHA=x=>createHash('sha256').update(x).digest('hex'),enc=new TextEncoder(),fail=x=>{throw Error(x)};
const PART=1024*1024;
const base=a=>'canonical/private/v1/'+a.ownerId+'/voice-provider/'+a.takeDigest+'/'+a.stepDigest+'/';
const partKey=(a,e)=>base(a)+'parts/'+e.index+'-'+e.sha256;
const receiptKey=(a,h)=>base(a)+'receipts/'+h;
async function exactObject(bucket,key,bytes,sha256){
 const o=await bucket.get(key);if(!o||o.size!==bytes)fail('voice-provider-private-object-missing');
 const b=new Uint8Array(await o.arrayBuffer());if(b.byteLength!==bytes||SHA(b)!==sha256)fail('voice-provider-private-object-integrity');return b;
}
async function putExact(bucket,key,bytes,sha256){
 await bucket.put(key,bytes,{onlyIf:{etagDoesNotMatch:'*'}});
 await exactObject(bucket,key,bytes.byteLength,sha256);
}
export async function captureVoiceProviderResponse({bucket,authority,response,request}){
 const def=VOICE_METHODS[request.method],type=response.headers.get('content-type');
 if(!def||response.status!==200||!validProviderResponseContentType(request.method,type)||!response.body)fail('voice-provider-response-format');
 const header=response.headers.get('content-length');
 if(header!==null&&(!/^\d+$/.test(header)||Number(header)<1||Number(header)>def.responseMax))fail('voice-provider-response-size');
 const reader=response.body.getReader(),parts=[],whole=createHash('sha256');let block=new Uint8Array(PART),cursor=0,total=0;
 async function flush(){
  if(!cursor)return;
  const bytes=block.subarray(0,cursor),part={index:parts.length,bytes:cursor,sha256:SHA(bytes)};
  await putExact(bucket,partKey(authority,part),bytes,part.sha256);parts.push(part);block=new Uint8Array(PART);cursor=0;
 }
 try{for(;;){const r=await reader.read();if(r.done)break;
  if(!(r.value instanceof Uint8Array)||total+r.value.byteLength>def.responseMax)fail('voice-provider-large-response');
  total+=r.value.byteLength;whole.update(r.value);
  let i=0;while(i<r.value.byteLength){const n=Math.min(PART-cursor,r.value.byteLength-i);block.set(r.value.subarray(i,i+n),cursor);cursor+=n;i+=n;if(cursor===PART)await flush()}
 }
 await flush();if(!total||header!==null&&Number(header)!==total)fail('voice-provider-response-truncated');
 }catch(e){await reader.cancel().catch(()=>{});throw e}finally{reader.releaseLock()}
 const responseSha256=whole.digest('hex');
 const receipt={version:1,kind:'existing-provider-response-v1',ownerId:authority.ownerId,takeDigest:authority.takeDigest,stepDigest:authority.stepDigest,method:request.method,requestSha256:request.bodySha256,existingProviderAccountDigest:authority.existingProviderAccountDigest,contentType:type,responseBytes:total,responseSha256,parts};
 const raw=enc.encode(JSON.stringify(receipt)),receiptSha256=SHA(raw);await putExact(bucket,receiptKey(authority,receiptSha256),raw,receiptSha256);
 return{receiptSha256,responseSha256,responseBytes:total};
}
export async function openVoiceProviderReceipt({bucket,authority,request,ref,journal}){
 if(!H(ref?.receiptSha256)||!H(ref.responseSha256)||!Number.isSafeInteger(ref.responseBytes)||ref.responseBytes<1||ref.responseBytes>VOICE_METHODS[request.method].responseMax||
  !await journal.stillAuthorized(authority,request))fail('voice-provider-replay-denied');
 const ro=await bucket.get(receiptKey(authority,ref.receiptSha256));
 if(!ro||ro.size>128*1024)fail('voice-provider-receipt-missing');
 const raw=new Uint8Array(await ro.arrayBuffer());if(SHA(raw)!==ref.receiptSha256)fail('voice-provider-receipt-integrity');
 const r=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(raw));
 if(r.version!==1||r.kind!=='existing-provider-response-v1'||r.ownerId!==authority.ownerId||r.takeDigest!==authority.takeDigest||r.stepDigest!==authority.stepDigest||
  r.method!==request.method||r.requestSha256!==request.bodySha256||r.existingProviderAccountDigest!==authority.existingProviderAccountDigest||
  r.responseSha256!==ref.responseSha256||r.responseBytes!==ref.responseBytes||!validProviderResponseContentType(request.method,r.contentType)||!Array.isArray(r.parts)||
  r.parts.length!==Math.ceil(r.responseBytes/PART)||r.parts.some((e,i)=>e.index!==i||!H(e.sha256)||!Number.isSafeInteger(e.bytes)||e.bytes!==Math.min(PART,r.responseBytes-i*PART)))fail('voice-provider-receipt-binding');
 let i=0,total=0;const hash=createHash('sha256');
 const body=new ReadableStream({async pull(controller){
  try{
   if(!await journal.stillAuthorized(authority,request))fail('voice-provider-replay-revoked');
   if(i===r.parts.length){if(total!==r.responseBytes||hash.digest('hex')!==r.responseSha256)fail('voice-provider-replay-whole-hash');controller.close();return}
   const e=r.parts[i++],b=await exactObject(bucket,partKey(authority,e),e.bytes,e.sha256);total+=b.byteLength;hash.update(b);controller.enqueue(b);
  }catch(e){controller.error(e)}
 }});
 return{state:'ready',receiptSha256:ref.receiptSha256,responseSha256:r.responseSha256,responseBytes:r.responseBytes,contentType:r.contentType,
  response:new Response(body,{status:200,headers:{'content-type':r.contentType,'content-length':String(r.responseBytes),'cache-control':'no-store'}})};
}
export async function runVoiceProviderStep({enabled=false,job,fence,actor,sourceRevision,take,method,raw,authorizeStep,journal,bucket,secretForExistingAccount,providerFetch=fetch}){
 if(enabled!==true)return{state:'blocked',reason:'voice-provider-not-enabled'};
 const request=parseCanonicalVoiceRequest(method,raw),step=makeCanonicalVoiceStep({takeDigest:take.takeDigest,request});
 if(typeof authorizeStep!=='function'||typeof secretForExistingAccount!=='function'||!journal||!bucket||typeof providerFetch!=='function')fail('voice-provider-trusted-adapters');
 const proof=await authorizeStep({job,fence,actor,sourceRevision,take,step,request});
 const authority=verifyVoiceStepAuthority({job,fence,actor,sourceRevision,take,step,request,proof});
 if(!await journal.stillAuthorized(authority,request))return{state:'blocked',reason:'voice-provider-owner-stale'};
 const prior=await journal.existing(authority,request);
 if(prior?.state==='replay')return openVoiceProviderReceipt({bucket,authority,request,ref:prior,journal});
 if(prior)return prior;
 // Secret stays inside trusted Worker only; no caller-supplied key or URL.
 // Resolve existing account before reservation so absent key does not burn a
 // non-sent step. A route/account mismatch is never silently substituted.
 const credential=await secretForExistingAccount({accountDigest:authority.existingProviderAccountDigest,routeVerificationDigest:authority.routeVerificationDigest,method:request.method,model:request.model});
 if(credential?.verified!==true||credential.accountDigest!==authority.existingProviderAccountDigest||typeof credential.secret!=='string'||!credential.secret.trim())return{state:'blocked',reason:'voice-provider-existing-account-unverified'};
 const reservation=await journal.reserve(authority,request);
 if(reservation.state==='replay')return openVoiceProviderReceipt({bucket,authority,request,ref:reservation,journal});
 if(reservation.state!=='reserved')return reservation;
 if(!await journal.stillAuthorized(authority,request))return{state:'blocked',reason:'voice-provider-owner-stale-after-reservation'};
 // Exactly one outbound call per durable reservation. Even apparent timeout,
 // 429/5xx, malformed success, disconnect or response-storage failure is HOLD.
 // The canonical retry loop sees a blocked step rather than another charge.
 try{
  const remaining=Math.min(actor.deadlineMs,actor.tokenExpiryMs,authority.expiresMs)-Date.now();
  if(remaining<=0)fail('voice-provider-deadline');
  const response=method.startsWith('gemini-direct-')?await executeDirectGeminiVoiceStep({method,raw,secret:credential.secret,providerFetch,deadlineMs:Date.now()+remaining,stillAuthorized:()=>journal.stillAuthorized(authority,request)}):await providerFetch(VOICE_METHODS[method].url,{method:'POST',headers:{Authorization:'Bearer '+credential.secret,'Content-Type':'application/json'},body:raw,redirect:'error',signal:AbortSignal.timeout(Math.min(120000,remaining))});
  if(response.status!==200){
   await response.body?.cancel().catch(()=>{});
   const state=[400,401,403,404,422].includes(response.status)?'refused':'uncertain';await journal.mark(authority,request,state);
   return{state:'blocked',reason:state==='refused'?'voice-provider-refused-no-auto-retry':'voice-provider-dispatch-uncertain-no-auto-retry'};
  }
  const ref=await captureVoiceProviderResponse({bucket,authority,response,request});
  const committed=await journal.complete(authority,request,ref);
  return openVoiceProviderReceipt({bucket,authority,request,ref:committed,journal});
 }catch{
  await journal.mark(authority,request,'uncertain').catch(()=>{});
  return{state:'blocked',reason:'voice-provider-dispatch-uncertain-no-auto-retry'};
 }
}
