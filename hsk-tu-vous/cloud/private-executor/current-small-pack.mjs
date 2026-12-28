// Bounded batches of small immutable blobs over the SAME private port.
// Every exact hash and byte count remains independently verified.
import {hashBytes} from './canonical-snapshot-contract.mjs';
export const SMALL_ITEM_BYTES=64*1024,SMALL_PACK_BYTES=1024*1024,SMALL_PACK_ITEMS=48;
export function nextSmallPack(refs,cursor){
 const out=[];let total=0;
 for(let i=cursor;i<refs.length&&out.length<SMALL_PACK_ITEMS;i++){
  const r=refs[i];if(!Number.isSafeInteger(r.bytes)||r.bytes<0||r.bytes>SMALL_ITEM_BYTES||total+r.bytes>SMALL_PACK_BYTES)break;
  out.push(r);total+=r.bytes;
 }
 return out.length>1?out:[];
}
export function encodeBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s)}
export async function loadSmallPack(refs,read){
 if(!Array.isArray(refs)||refs.length<2||refs.length>SMALL_PACK_ITEMS||refs.reduce((n,r)=>n+r.bytes,0)>SMALL_PACK_BYTES)throw Error('current_small_pack');
 const items=[];
 for(let i=0;i<refs.length;i+=8){
  const group=await Promise.all(refs.slice(i,i+8).map(async r=>{
   if(!Number.isSafeInteger(r.bytes)||r.bytes<0||r.bytes>SMALL_ITEM_BYTES)throw Error('current_small_pack');
   const b=await read(r);if(!(b instanceof Uint8Array)||b.byteLength!==r.bytes||await hashBytes(b)!==r.sha256)throw Error('current_small_pack_hash');
   return{sha256:r.sha256,bytes:r.bytes,data:encodeBase64(b)};
  }));items.push(...group)
 }
 return{version:1,items};
}
export function decodeSmallPack(value,refs){
 if(!value||value.version!==1||!Array.isArray(value.items)||value.items.length<2||value.items.length>SMALL_PACK_ITEMS||new Set(value.items.map(x=>x.sha256)).size!==value.items.length)throw Error('current_small_pack');
 const map=new Map(refs.filter(x=>!x.deleted).map(r=>[r.sha256,r]));let total=0;
 return value.items.map(x=>{
  const r=map.get(x.sha256);if(!r||x.bytes!==r.bytes||x.bytes>SMALL_ITEM_BYTES||x.bytes<0||typeof x.data!=='string'||x.data.length>Math.ceil(x.bytes/3)*4||Object.keys(x).sort().join(',')!=='bytes,data,sha256')throw Error('current_small_pack_ref');
  const decoded=Uint8Array.from(atob(x.data),c=>c.charCodeAt(0));
  if(decoded.length!==x.bytes||encodeBase64(decoded)!==x.data||(total+=decoded.length)>SMALL_PACK_BYTES)throw Error('current_small_pack_bytes');
  return{sha256:x.sha256,bytes:x.bytes,data:decoded};
 });
}
