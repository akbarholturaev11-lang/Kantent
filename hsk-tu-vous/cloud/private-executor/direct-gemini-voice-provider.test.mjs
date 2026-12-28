import test from 'node:test';
import assert from 'node:assert/strict';
import {executeDirectGeminiVoiceStep} from './direct-gemini-voice-provider.mjs';
import {parseCanonicalVoiceRequest} from '../../scripts/voice-provider-contract.mjs';
const enc=x=>new TextEncoder().encode(JSON.stringify(x)),root='https://generativelanguage.googleapis.com';
const wav=Buffer.from('524946460000000057415645','hex'),raw=enc({model:'gemini-3.5-transcribe',input_audio:{data:wav.toString('base64'),format:'wav'},language_codes:['tg-TJ','cmn-Hans-CN']});
test('exact direct Gemini synthetic upload, transcription, and cleanup only',async()=>{
 const calls=[];const r=await executeDirectGeminiVoiceStep({method:'gemini-direct-stt-v1',raw,secret:'synthetic',deadlineMs:Date.now()+10000,stillAuthorized:async()=>true,providerFetch:async(url,o)=>{
  calls.push([url,o.method]);assert.equal(o.redirect,'error');
  if(calls.length===1)return new Response(null,{headers:{'x-goog-upload-url':root+'/upload/v1beta/files?upload_id=test'}});
  if(calls.length===2){assert.deepEqual(Buffer.from(o.body),wav);return Response.json({file:{name:'files/test',uri:root+'/v1beta/files/test'}})}
  if(calls.length===3){assert.deepEqual(JSON.parse(o.body).generation_config.transcription_config.language_codes,['tg-TJ','cmn-Hans-CN']);return Response.json({output_text:'synthetic'})}
  return new Response(null,{status:200});
 }});
 assert.equal((await r.json()).kantent_private_upload_deleted,true);
 assert.deepEqual(calls.map(x=>x[1]),['POST','POST','POST','DELETE']);
});
test('direct upload URL injection and wrong language denied',async()=>{
 let calls=0;await assert.rejects(executeDirectGeminiVoiceStep({method:'gemini-direct-stt-v1',raw,secret:'synthetic',deadlineMs:Date.now()+10000,stillAuthorized:async()=>true,providerFetch:async()=>{calls++;return new Response(null,{headers:{'x-goog-upload-url':'https://example.invalid/upload/v1beta/files?upload_id=test'}})}}));assert.equal(calls,1);
 assert.throws(()=>parseCanonicalVoiceRequest('gemini-direct-stt-v1',enc({model:'gemini-3.5-transcribe',input_audio:{data:wav.toString('base64'),format:'wav'},language_codes:['en-US']})));
});
test('direct original speech shape and fixed credentials stay Worker only',async()=>{
 const body=enc({model:'gemini-3.8-flash-tts',input:[{type:'user_input',content:[{type:'text',text:'Synthetic',annotations:[{type:'speech_metadata',style:'test'}]}]}],response_format:{type:'audio'},generation_config:{speech_config:[{voice:'Kore'}]}});
 const p=parseCanonicalVoiceRequest('gemini-direct-tts-v1',body);assert.equal(p.voice,'Kore');let calls=0;
 await executeDirectGeminiVoiceStep({method:p.method,raw:body,secret:'synthetic',deadlineMs:Date.now()+10000,stillAuthorized:async()=>true,providerFetch:async(url,o)=>{calls++;assert.equal(url,root+'/v1beta/interactions');assert.equal(o.headers['x-goog-api-key'],'synthetic');return Response.json({})}});assert.equal(calls,1);
});
