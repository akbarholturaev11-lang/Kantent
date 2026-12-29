// HMAC-authenticated private runner endpoint. No owner bearer, no browser calls,
// no direct DB/R2 credentials. Fixed synthetic fixture only; disabled by default.
import {fixtureRequest,guardedPreviewStore,runnerKeys,lifecycleEnabled} from './lifecycle-integration.mjs';
import {verifyRunnerServiceProof,canonicalServiceClaims} from '../../../scripts/cloud-preview-service-auth.mjs';
import {verifiedPreviewDigest} from '../../../scripts/cloud-verified-preview-store.mjs';
const MAX_BODY=65536;
const deny=(status=400)=>Response.json({error:'request_denied'},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fields=(o,ks)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
async function boundedJson(req,deadline){
 const length=req.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BODY))throw Error('invalid_body');
 if(!req.body)throw Error('invalid_body');const reader=req.body.getReader();let size=0,chunks=[],timer;
 try {const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),Math.max(1,Math.min(5000,deadline-Date.now())))});
 for(;;){const item=await Promise.race([reader.read(),timeout]);if(item.done)break;size+=item.value.byteLength;if(size>MAX_BODY)throw Error('invalid_body');chunks.push(item.value)}
 const out=new Uint8Array(size);let i=0;for(const chunk of chunks){out.set(chunk,i);i+=chunk.byteLength}
 if(Date.now()>=deadline)throw Error('deadline');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(out));
 }catch(e){void reader.cancel().catch(()=>{});throw e}finally{clearTimeout(timer)}
}
export async function handlePreviewRunner(request,env,deadline){
 if(!lifecycleEnabled(env))return deny(404);
 if(request.method!=='POST'||new URL(request.url).search||request.headers.has('origin')||request.headers.has('authorization')||
 request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json'||!request.headers.get('cf-connecting-ip'))return deny(403);
 try{
 const ip=request.headers.get('cf-connecting-ip'),keyId=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('preview-runner:'+ip))),x=>x.toString(16).padStart(2,'0')).join('');
 if(!(await env.KANTENT_RATE.limit({key:keyId})).success)return deny(429);
 const raw=await boundedJson(request,deadline);if(!fields(raw,['claims','signature','input']))return deny();
 const claims=canonicalServiceClaims(raw.claims),{signature,input}=raw,op=claims.operation;
 if(claims.digest!==await verifiedPreviewDigest(fixtureRequest))return deny();
 const keys=runnerKeys(env);if(!keys||!Object.hasOwn(keys,claims.runnerId))return deny();
 const key=Uint8Array.from(keys[claims.runnerId].match(/../g),x=>parseInt(x,16));
 let payload=input,body;
 if(op==='claim'||op==='renew'){if(!fields(input,['leaseMs'])||!Number.isSafeInteger(input.leaseMs))return deny();}
 else if(op==='put'){if(!fields(input,['text','sha256'])||typeof input.text!=='string'||!/^[a-f0-9]{64}$/.test(input.sha256))return deny();
 body=new TextEncoder().encode(input.text);payload={sha256:input.sha256,bytes:body.byteLength};if(body.byteLength>16384)return deny(413);}
 else if(op==='checkpoint'){if(!fields(input,['stage','artifacts'])||typeof input.stage!=='string'||!Array.isArray(input.artifacts)||input.artifacts.length>8)return deny();}
 else return deny();
 if(Date.now()>=deadline)return deny(408);
 const verified=await verifyRunnerServiceProof({db:env.JOBS,key,expectedRunnerId:claims.runnerId,expectedOperation:op,expectedPayload:payload,claims,signature});
 if(Date.now()>=deadline)return deny(408);
 const runner={...verified,serviceExpiresMs:Math.min(verified.serviceExpiresMs,deadline)};
 const store=guardedPreviewStore(env);let result;
 if(op==='claim'||op==='renew')result=await store[op](runner,input.leaseMs);
 else if(op==='put')result=await store.putArtifact(runner,{body,sha256:input.sha256});
 else result=await store.checkpoint(runner,input);
 return Response.json(result,{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch{return deny()}
}
