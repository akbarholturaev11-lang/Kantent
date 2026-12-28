// Ticket-bound, same-origin playback for already-authorized exact owner review. No object-key API.
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {dataPath} from '../../private-executor/canonical-snapshot-contract.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),F=()=>{throw Error('owner_presentation_invalid')};
const M={video:['video/mp4'],audio:['audio/mpeg','audio/wav'],cover:['image/jpeg','image/png','image/webp'],captions:['text/plain'],post:['text/plain']};
export function reviewRows(items){
 if(items===undefined)return[];if(!Array.isArray(items)||items.length>25)F();const by=new Map();
 for(const f of items){
  if(!f||!Object.hasOwn(M,f.role)||!M[f.role].includes(f.mime)||!dataPath(f.path)||!H(f.sha256)||!Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>512*1024**2||
   !/^[A-Za-z0-9 _.-]{1,80}$/.test(f.label)||typeof f.label!=='string')F();
  const k=[f.role,f.sha256,f.bytes,f.mime].join('/');const row=by.get(k);
  if(row){if(!row.labels.includes(f.label))row.labels.push(f.label)}else by.set(k,{role:f.role,labels:[f.label],path:f.path,sha256:f.sha256,bytes:f.bytes,mime:f.mime});
 }
 return [...by.values()];
}
export const reviewEnvelope=s=>{const x=JSON.parse(s);if(Array.isArray(x))return{display:x,items:[]};if(x?.version!==1||!Array.isArray(x.display)||!Array.isArray(x.items))F();return x};
export const reviewPublic=x=>x.items.map(({role,labels,bytes,mime,sha256},slot)=>({slot,role,labels,bytes,mime,sha256}));
const now="CAST(unixepoch('subsec')*1000 AS INTEGER)";
export const allDeliveredSql='NOT EXISTS(SELECT 1 FROM json_each(kantent_owner_exact_approvals.display_json,\'$.items\') AS i WHERE NOT EXISTS(SELECT 1 FROM kantent_owner_presented_media d WHERE d.request_id=kantent_owner_exact_approvals.request_id AND d.slot=i.key AND d.digest=json_extract(i.value,\'$.sha256\') AND d.bytes=json_extract(i.value,\'$.bytes\')))';
export async function deliveryComplete(env,pending){
 const e=reviewEnvelope(pending.display_json);if(!e.items.length)return true;
 const r=await env.JOBS.prepare('SELECT 1 ok FROM kantent_owner_exact_approvals WHERE request_id=? AND '+allDeliveredSql).bind(pending.request_id).first();return !!r;
}
export async function exactReviewBytes(env,pending,slot,deadline,pendingAgain){
 if(!Number.isSafeInteger(slot)||slot<0||slot>24)F();const items=reviewEnvelope(pending.display_json).items;
 const descriptor=items[slot];if(!descriptor)F();
 const actor={verified:true,ownerId:pending.owner,epoch:pending.epoch,grantId:pending.grant_id,clientId:pending.grant_client,resource:pending.grant_resource,tokenExpiryMs:pending.expires_ms,deadlineMs:Math.min(deadline,pending.expires_ms),scopes:['kantent.manage']};
 const store=createCanonicalD1Store({db:env.JOBS,bucket:env.ARTIFACTS,actor,sourceRevision:pending.release_digest,scope:'kantent.manage'});
 const current=await store.current();if(current?.digest!==pending.snapshot_digest)F();
 const entry=current.manifest.entries.find(e=>e.path===descriptor.path&&!e.deleted);
 if(entry?.sha256!==descriptor.sha256||entry.bytes!==descriptor.bytes)F();
 const verified=await store.openBlob(actor.ownerId,entry.sha256,entry.bytes);
 const stream=verified.pipeThrough(new TransformStream({
  transform(chunk,ctl){ctl.enqueue(chunk)},
  async flush(){
   // openBlob verifies streaming SHA/length before this flush; mark delivery, NOT a visual/audio verdict.
   const p=await pendingAgain(env,pending.request_id,Math.min(Date.now()+10000,pending.expires_ms));
   if(!p||p.request_digest!==pending.request_digest)F();
   await env.JOBS.prepare('INSERT INTO kantent_owner_presented_media(request_id,slot,digest,bytes,delivered_ms) VALUES(?,?,?,?,'+now+') ON CONFLICT(request_id,slot) DO NOTHING').bind(pending.request_id,slot,entry.sha256,entry.bytes).run();
  }
 }));
 return new Response(stream,{headers:{'Content-Type':descriptor.mime,'Content-Length':String(entry.bytes),'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
}
