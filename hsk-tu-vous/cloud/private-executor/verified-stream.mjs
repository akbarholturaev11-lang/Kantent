// Bounded streaming SHA256 for Workers (nodejs_compat) and Node tests.
// No whole-media buffering; a consumer receives verified completion only
// after exact bytes and hash match. Never return an unverified success.
import {createHash} from 'node:crypto';
export function checkedByteStream(body,{bytes,sha256,maxBytes=512*1024*1024}){
 if(!body||!Number.isSafeInteger(bytes)||bytes<0||bytes>maxBytes||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))throw Error('stream-descriptor');
 const h=createHash('sha256');let count=0;
 return body.pipeThrough(new TransformStream({
  transform(chunk,controller){if(!(chunk instanceof Uint8Array)||count+chunk.byteLength>bytes)throw Error('stream-size');count+=chunk.byteLength;h.update(chunk);controller.enqueue(chunk)},
  flush(){if(count!==bytes||h.digest('hex')!==sha256)throw Error('stream-integrity')}
 }));
}
export async function verifyStream(body,descriptor){
 const reader=checkedByteStream(body,descriptor).getReader();
 try{for(;;){if((await reader.read()).done)break}}finally{reader.releaseLock()}
 return true;
}
export async function storeBoundedPreviewParts({body,bytes,sha256,putPart,blockBytes=1024*1024,maxBytes=128*1024*1024}){
 if(typeof putPart!=='function'||!Number.isSafeInteger(blockBytes)||blockBytes<65536||blockBytes>4*1024*1024||!Number.isSafeInteger(bytes)||bytes<1||bytes>maxBytes)throw Error('preview-parts');
 const stream=checkedByteStream(body,{bytes,sha256,maxBytes});const reader=stream.getReader(),parts=[];
 let block=new Uint8Array(Math.min(blockBytes,bytes)),cursor=0,total=0;
 async function flush(){
  if(!cursor)return;const chunk=block.subarray(0,cursor),h=createHash('sha256').update(chunk).digest('hex');
  const ref={index:parts.length,bytes:cursor,sha256:h},receipt=await putPart(ref,chunk);
  if(receipt?.sha256!==h||receipt.bytes!==cursor)throw Error('preview-part-receipt');
  parts.push(ref);total+=cursor;block=new Uint8Array(Math.min(blockBytes,bytes-total));cursor=0;
 }
 try{
  for(;;){const r=await reader.read();if(r.done)break;let offset=0;
   while(offset<r.value.byteLength){const size=Math.min(block.length-cursor,r.value.byteLength-offset);
    if(size<1)throw Error('preview-parts-overflow');block.set(r.value.subarray(offset,offset+size),cursor);cursor+=size;offset+=size;
    if(cursor===block.length)await flush();
   }
  }
  await flush();if(total!==bytes)throw Error('preview-parts-size');
  return{bytes,sha256,parts};
 }catch(e){await reader.cancel().catch(()=>{});throw e}finally{reader.releaseLock()}
}
