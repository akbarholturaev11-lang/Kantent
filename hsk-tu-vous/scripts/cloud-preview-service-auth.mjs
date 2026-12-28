// Internal service proof verifier for the future private runner transport.
// No endpoint or live key; never accept a runner context from an MCP payload.
const NOW="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const ID=/^[A-Za-z0-9_-]{1,96}$/, SHA=/^[a-f0-9]{64}$/;
const OPS=new Set(['claim','renew','put','checkpoint']);
const te=new TextEncoder();
const match=(s,r)=>typeof s==='string'&&r.exec(s)?.[0]===s;
const int=x=>Number.isSafeInteger(x)&&x>=0;
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
function canonical(v,depth=0){
  if(depth>10)throw Error('invalid_service_payload');
  if(v===null||typeof v==='string'||typeof v==='boolean'||Number.isSafeInteger(v))return JSON.stringify(v);
  if(Array.isArray(v))return '['+v.map(x=>canonical(x,depth+1)).join(',')+']';
  if(!v||typeof v!=='object'||![null,Object.prototype].includes(Object.getPrototypeOf(v)))throw Error('invalid_service_payload');
  const keys=Object.keys(v).sort();
  if(keys.some(k=>['__proto__','prototype','constructor'].includes(k)))throw Error('invalid_service_payload');
  return '{'+keys.map(k=>JSON.stringify(k)+':'+canonical(v[k],depth+1)).join(',')+'}';
}
export async function servicePayloadDigest(payload){
  const bytes=te.encode(canonical(payload));if(bytes.byteLength>65536)throw Error('invalid_service_payload');
  return hex(await crypto.subtle.digest('SHA-256',bytes));
}
export function canonicalServiceClaims(input){
  const keys=['version','ownerId','epoch','digest','runnerId','fence','operation','payloadSha256','issuedAt','expiresAt','nonce'];
  if(!input||typeof input!=='object'||![null,Object.prototype].includes(Object.getPrototypeOf(input))||
    Reflect.ownKeys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(Object.getOwnPropertyDescriptor(input,k)||{},'value')))throw Error('invalid_service_proof');
  const c=Object.fromEntries(keys.map(k=>[k,input[k]]));
  if(c.version!==1||c.ownerId!=='kantent_owner'||!int(c.epoch)||!match(c.digest,SHA)||!match(c.runnerId,ID)||
    !int(c.fence)||!OPS.has(c.operation)||(c.operation==='claim'?c.fence!==0:c.fence<1)||!match(c.payloadSha256,SHA)||
    !int(c.issuedAt)||!int(c.expiresAt)||c.expiresAt<=c.issuedAt||c.expiresAt-c.issuedAt>120000||!match(c.nonce,ID)||
    c.nonce.length<24)throw Error('invalid_service_proof');
  return c;
}
export async function verifyRunnerServiceProof({db,key,expectedRunnerId,expectedOperation,expectedPayload,claims,signature}){
  const c=canonicalServiceClaims(claims);
  if(!(key instanceof Uint8Array)||key.byteLength!==32||!match(signature,SHA)||c.runnerId!==expectedRunnerId||
    c.operation!==expectedOperation||c.payloadSha256!==await servicePayloadDigest(expectedPayload))throw Error('invalid_service_proof');
  const mac=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const sig=Uint8Array.from(signature.match(/../g),v=>parseInt(v,16));
  if(!await crypto.subtle.verify('HMAC',mac,sig,te.encode(JSON.stringify(c))))throw Error('invalid_service_proof');
  // DB time and one-use nonce, atomic transaction. Only expired nonce metadata
  // is pruned; no artifact/customer data or owner grants are deleted.
  const b=await db.batch([
    db.prepare(`DELETE FROM cloud_preview_service_nonce WHERE (runner_id,nonce) IN (SELECT runner_id,nonce FROM cloud_preview_service_nonce WHERE runner_id=? AND expires_ms<=${NOW} LIMIT 128)`).bind(c.runnerId),
    db.prepare(`INSERT INTO cloud_preview_service_nonce(runner_id,nonce,expires_ms)
      SELECT ?,?,? WHERE ?<=${NOW}+5000 AND ?>${NOW}
      AND (SELECT count(*) FROM cloud_preview_service_nonce WHERE runner_id=?)<256
      ON CONFLICT(runner_id,nonce) DO NOTHING RETURNING nonce`).bind(c.runnerId,c.nonce,c.expiresAt,c.issuedAt,c.expiresAt,c.runnerId)]);
  if(b[1]?.results?.length!==1)throw Error('service_proof_expired_replayed_or_limited');
  return{verifiedService:true,ownerId:c.ownerId,epoch:c.epoch,digest:c.digest,runnerId:c.runnerId,
    ...(c.operation==='claim'?{}:{fence:c.fence}),serviceOperation:c.operation,serviceExpiresMs:c.expiresAt,servicePayloadSha256:c.payloadSha256};
}
