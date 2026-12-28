// Fixed original direct Gemini Interactions and resumable Files protocol.
// No caller URL/credential, no blind retries, no alternate model or account.
import {parseCanonicalVoiceRequest} from '../../scripts/voice-provider-contract.mjs';
import {Buffer} from 'node:buffer';
const ROOT='https://generativelanguage.googleapis.com',INTERACTIONS=ROOT+'/v1beta/interactions',FILES=ROOT+'/upload/v1beta/files';
const fail=()=>{throw Error('direct-gemini-provider-protocol')};
async function boundedJson(r,max=512*1024){
 if(r.status!==200||!r.body)fail();
 const reader=r.body.getReader();let total=0;const chunks=[];
 try{for(;;){const x=await reader.read();if(x.done)break;total+=x.value.length;if(total>max)fail();chunks.push(x.value)}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function executeDirectGeminiVoiceStep({method,raw,secret,providerFetch,deadlineMs,stillAuthorized}){
 const pay=parseCanonicalVoiceRequest(method,raw);
 if(!method.startsWith('gemini-direct-')||typeof secret!=='string'||!secret||typeof stillAuthorized!=='function')fail();
 const json={'x-goog-api-key':secret,'Api-Revision':'2026-05-20','Content-Type':'application/json'};
 const call=async(url,options,cleanup=false)=>{
  const remaining=deadlineMs-Date.now();if(remaining<=0||!cleanup&&!await stillAuthorized())fail();
  return providerFetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(Math.min(remaining,120000))});
 };
 if(pay.method==='gemini-direct-tts-v1')return call(INTERACTIONS,{method:'POST',headers:json,body:raw});
 const p=JSON.parse(new TextDecoder().decode(raw)),audio=Buffer.from(p.input_audio.data,'base64'),mime=p.input_audio.format==='wav'?'audio/wav':'audio/mpeg';
 const start=await call(FILES,{method:'POST',headers:{...json,'X-Goog-Upload-Protocol':'resumable','X-Goog-Upload-Command':'start','X-Goog-Upload-Header-Content-Length':String(audio.length),'X-Goog-Upload-Header-Content-Type':mime},body:JSON.stringify({file:{display_name:'hsk-private-voice-'+pay.audioSha256}})});
 if(start.status!==200)fail();
 const upload=new URL(start.headers.get('x-goog-upload-url')??'');
 if(upload.origin!==ROOT||upload.pathname!=='/upload/v1beta/files'||upload.username||upload.password||upload.hash||[...upload.searchParams.keys()].some(k=>!['upload_id','upload_protocol'].includes(k))||upload.searchParams.getAll('upload_id').length!==1||!upload.searchParams.get('upload_id'))fail();
 await start.body?.cancel().catch(()=>{});
 const finalized=await call(upload.href,{method:'POST',headers:{'Content-Length':String(audio.length),'X-Goog-Upload-Offset':'0','X-Goog-Upload-Command':'upload, finalize','Content-Type':mime},body:audio});
 const f=(await boundedJson(finalized)).file;
 if(!f||!/^files\/[a-z0-9-]{1,128}$/.test(f.name)||f.uri!==ROOT+'/v1beta/'+f.name)fail();
 let result,deleted=false;
 try{result=await call(INTERACTIONS,{method:'POST',headers:json,body:JSON.stringify({model:p.model,input:[{type:'audio',uri:f.uri,mime_type:mime}],generation_config:{transcription_config:{language_codes:p.language_codes,mode:{type:'verbatim',timestamp_granularities:['word']}}}})});}
 finally{try{const del=await call(ROOT+'/v1beta/'+f.name,{method:'DELETE',headers:json},true);deleted=del.ok;await del.body?.cancel().catch(()=>{})}catch{/* exact provider file expires, no replay */}}
 if(!result.ok)return result;
 const data=await boundedJson(result,16*1024*1024);return Response.json({...data,kantent_private_upload_deleted:deleted});
}
