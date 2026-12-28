// Existing editorial files explicitly referenced by the canonical stdio runbook.
// Remote agents cannot read Mac paths; this is read-only and never starts a Container.
import {z} from 'zod';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {verifiedLifecycleOwner} from './lifecycle-integration.mjs';
export const EDITORIAL_GUIDES=['WORKFLOW','EDITING_SPEC','EPISODE_SCHEMA','GRAPHIC_SCENES','EXPERIMENTS','PROMO_WORKFLOW','SKILLS'];
const fixed=new Set(EDITORIAL_GUIDES),H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uri=n=>'kantent://current/content/'+n+'.md';
export async function originalEditorialGuide({env,ctx,deadline,name,expectedSnapshotDigest,verifyOwner=verifiedLifecycleOwner}){
 if(!fixed.has(name)||expectedSnapshotDigest!==undefined&&!H(expectedSnapshotDigest))throw Error('guide_denied');
 const o=await verifyOwner(env,ctx,deadline,'kantent.read'),a=o.oauth,actor={verified:true,ownerId:o.ownerId,epoch:o.epoch,grantId:a.grantId,clientId:a.clientId,resource:a.resource,tokenExpiryMs:a.expiresMs,deadlineMs:Math.min(a.deadlineMs,deadline),scopes:a.scopes};
 const store=createCanonicalD1Store({db:env.JOBS,bucket:env.ARTIFACTS,actor,scope:'kantent.read',sourceRevision:env.KANTENT_CURRENT_RELEASE_SHA256});
 const current=await store.current();if(!current||expectedSnapshotDigest&&current.digest!==expectedSnapshotDigest)throw Error('guide_snapshot_changed');
 const file=current.manifest.entries.find(x=>x.path==='content/'+name+'.md'&&!x.deleted);
 if(!file||!Number.isSafeInteger(file.bytes)||file.bytes<1||file.bytes>1024**2)throw Error('guide_unavailable');
 const bytes=await store.readBlob(o.ownerId,file.sha256,file.bytes);
 const after=await store.current();if(!after||after.digest!==current.digest)throw Error('guide_snapshot_changed');
 await verifyOwner(env,ctx,deadline,'kantent.read');
 return{uri:uri(name),path:file.path,snapshotDigest:current.digest,sha256:file.sha256,text:new TextDecoder('utf-8',{fatal:true}).decode(bytes)};
}
export function registerEditorialGuidance(mcp,env,ctx,deadline){
 const fetchGuide=(name,pin)=>originalEditorialGuide({env,ctx,deadline,name,expectedSnapshotDigest:pin});
 for(const n of EDITORIAL_GUIDES)if(typeof mcp.registerResource==='function')mcp.registerResource('guide-'+n.toLowerCase(),uri(n),{title:'Kantent: '+n,mimeType:'text/markdown',description:'Exact original authoring guide in the private current snapshot.'},async()=>{
  const g=await fetchGuide(n);return{contents:[{uri:g.uri,mimeType:'text/markdown',text:g.text}]};
 });
 mcp.registerTool('current.guidance',{description:'Read the exact original editorial guide named by the production plan. No local Mac required. Page until nextOffset is null. No state change.',inputSchema:z.strictObject({name:z.enum(EDITORIAL_GUIDES),offset:z.number().int().min(0).max(1000000).optional(),expectedSnapshotDigest:z.string().regex(/^[a-f0-9]{64}$/).optional()})},
 async a=>{try{const g=await fetchGuide(a.name,a.expectedSnapshotDigest),off=a.offset??0;if(off>g.text.length)throw Error('guide_page');const text=g.text.slice(off,off+10000);return{content:[{type:'text',text:JSON.stringify({path:g.path,uri:g.uri,snapshotDigest:g.snapshotDigest,sha256:g.sha256,offset:off,nextOffset:off+text.length<g.text.length?off+text.length:null,text})}]}}catch{return{isError:true,content:[{type:'text',text:'Original guide unavailable, snapshot changed, or read permission expired.'}]}}});
}
