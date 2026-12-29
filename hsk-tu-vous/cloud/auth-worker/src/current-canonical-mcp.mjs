import {publicationMediaEnabled,issuePublicationMedia} from '../../integrations/current-publication-media.mjs';
import {STANDALONE_PROJECTS} from '../../private-executor/standalone-project-contract.mjs';
import {z} from 'zod';
import {registerCurrentNamedTools} from './current-named-tools.mjs';
import {registerEditorialGuidance} from './current-editorial-guidance.mjs';
import {verifiedLifecycleOwner} from './lifecycle-integration.mjs';
import {bootstrapEnabled} from '../../private-executor/current-bootstrap.mjs';
import {currentEnabled,currentScope,currentNames,currentInventory} from '../../private-executor/current-controller.mjs';
export {currentEnabled};
const base64=bytes=>{let raw='';for(let i=0;i<bytes.length;i+=0x8000)raw+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(raw)};
export function registerCurrentCanonicalTools(mcp,env,ctx,deadline){
 if(!currentEnabled(env)||!ctx.auth?.scope?.includes('kantent.read'))return;
 registerEditorialGuidance(mcp,env,ctx,deadline);
 const stub=()=>env.PRIVATE_PREVIEW_STAGE.getByName('kantent_owner');
 const result=v=>({content:[{type:'text',text:JSON.stringify(v)}]});
 const invoke=(scope,fn)=>async args=>{try{
  const s=typeof scope==='function'?scope(args):scope;if(!s)throw Error('blocked');
  const owner=await verifiedLifecycleOwner(env,ctx,deadline,s),out=await fn(owner,args,s);
  if(!out)throw Error('not_found');await verifiedLifecycleOwner(env,ctx,deadline,s);return result(out);
 }catch{return{isError:true,...result({error:'current_request_denied'})}}};
 if(bootstrapEnabled(env)&&ctx.auth.scope.includes('kantent.manage'))mcp.registerTool('current.bootstrap',{description:'Start or resume the operator-pinned verified private owner snapshot bootstrap. One authorized task, automatic bounded batches, no container start or caller paths.',inputSchema:z.strictObject({})},invoke('kantent.manage',owner=>stub().bootstrapCurrent(owner)));
 if(ctx.auth.scope.includes('kantent.manage')){
  if(publicationMediaEnabled(env))mcp.registerTool('current.publication.media',{description:'Issue one short-lived exact already-approved media object for the selected originally authorized Zernio target. Does not upload, post or schedule. Verify the live connected account and existing post/slot through connected Zernio before any separately authorized dispatch.',inputSchema:z.strictObject({approvalJobDigest:z.string().regex(/^[a-f0-9]{64}$/),language:z.enum(['ru','tg','uz']),platform:z.enum(['instagram','facebook','youtube','tiktok','threads']),accountId:z.string().regex(/^[a-f0-9]{24}$/),role:z.enum(['video','cover'])})},invoke('kantent.manage',(owner,args)=>issuePublicationMedia({env,owner,deadline,args})));
  mcp.registerTool('current.preview',{description:'Queue an actual current-source private Remotion draft preview from exact approved imported voice/cues and snapshot. Never approves, publishes, or substitutes missing source media.',inputSchema:z.strictObject({id:z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),language:z.enum(['ru','tg','uz']),expectedSourceDigest:z.string().regex(/^[a-f0-9]{64}$/)})},invoke('kantent.manage',(owner,args)=>stub().enqueueCurrentPreview(owner,args)));
  mcp.registerTool('current.hyperframes.preview',{description:'Render one original owner-restored standalone HyperFrames project using its exact locked engine, authored media and original quality. Private preview + QA only; no publish, external media or provider calls.',inputSchema:z.strictObject({project:z.enum(STANDALONE_PROJECTS),expectedSourceDigest:z.string().regex(/^[a-f0-9]{64}$/)})},invoke('kantent.manage',(owner,args)=>stub().enqueueCurrentStandalone(owner,args)));
  mcp.registerTool('current.preview.part',{description:'Retrieve one verified owner-private binary preview/QA part from the exact committed preview receipt. Reassemble by receipt index/hash; not a public URL or approval.',inputSchema:z.strictObject({digest:z.string().regex(/^[a-f0-9]{64}$/),role:z.enum(['preview','qa']),index:z.number().int().min(0).max(128)})},async args=>{try{
   const owner=await verifiedLifecycleOwner(env,ctx,deadline,'kantent.manage'),out=await stub().currentPreviewPart(owner,args.digest,args.role,args.index);
   await verifiedLifecycleOwner(env,ctx,deadline,'kantent.manage');if(!out||!(out.bytes instanceof Uint8Array)||out.bytes.length!==out.part?.bytes||out.bytes.length>1024*1024)throw Error('part_denied');
   return{content:[{type:'text',text:JSON.stringify({part:out.part,role:out.role,whole:out.whole})},{type:'resource',resource:{uri:'kantent-private://preview/'+args.digest+'/'+args.role+'/'+args.index,mimeType:'application/octet-stream',blob:base64(out.bytes)}}]};
  }catch{return{isError:true,...result({error:'current_request_denied'})}}});
 }
 mcp.registerTool('current.capabilities',{description:'Canonical current-source operation inventory; staged operations require the actual verified private snapshot.',inputSchema:z.strictObject({})},invoke('kantent.read',async()=>({capabilities:currentInventory(),sourceRevision:env.KANTENT_CURRENT_RELEASE_SHA256})));
 const executeCurrent=invoke(a=>currentScope(a.name,a.args),(owner,args)=>stub().enqueueCurrent(owner,args));
 registerCurrentNamedTools(mcp,{currentNames,currentInventory,currentScope,scopes:ctx.auth.scope,invoke:executeCurrent});
 mcp.registerTool('current.execute',{description:'Queue one canonical existing operation. Read calls need only kantent.read. Draft writes, native no-publish preparation/render, and delegated owner-policy corrections require kantent.manage and expectedSourceDigest returned by the preceding read. Arguments are validated by the original MCP schema and handler. Today or multi-locale preparation is checkpointed as exact canonical child packages and automatically resumes through the same private job lane. Delegated policy wording is not verified direct owner quotation. ai_control args only {command}: original status/analytics/SHOP/learning are read-only; next-week inventory/pause/resume need manage. Voice import and generation need manage: exact owner snapshot artifacts or an existing take, fresh provider only through enabled verified runtime with quota. Exact owner-decision operations first return a verified private review ticket; after the same owner confirms with Passkey, poll current.get to resume that identical job. No scheduling or publishing.',inputSchema:z.strictObject({name:z.enum(currentNames),args:z.record(z.string(),z.unknown()),expectedSourceDigest:z.string().regex(/^[a-f0-9]{64}$/).optional()})},executeCurrent);
 mcp.registerTool('current.get',{description:'Poll private canonical operation/receipt; exact owner decisions resume the same verified job only after Passkey confirmation. Optional artifactSha256 retrieves one exact owner-private QA frame or kept Expert sample artifact from this receipt only.',inputSchema:z.strictObject({digest:z.string().regex(/^[a-f0-9]{64}$/),artifactSha256:z.string().regex(/^[a-f0-9]{64}$/).optional()})},async args=>{
  if(!args.artifactSha256)return invoke('kantent.read',(owner,a,s)=>stub().statusCurrent(owner,a.digest,s))(args);
  try{
   const owner=await verifiedLifecycleOwner(env,ctx,deadline,'kantent.read');
   const out=await stub().artifactCurrent(owner,args.digest,args.artifactSha256);
   await verifiedLifecycleOwner(env,ctx,deadline,'kantent.read');
   const a=out?.artifact,b=out?.bytes;
   if(!a||a.sha256!==args.artifactSha256||!(b instanceof Uint8Array)||b.length!==a.bytes||b.length>4*1024*1024)throw Error('artifact_denied');
   const receipt={type:'text',text:JSON.stringify({sha256:a.sha256,role:a.role,bytes:a.bytes,mimeType:a.mimeType,...(a.role==='scene-frame'?{frame:a.frame,view:a.view}:{})})};
   if(a.mimeType==='image/png')return{content:[receipt,{type:'image',data:base64(b),mimeType:a.mimeType}]};
   if(a.mimeType==='audio/mpeg')return{content:[receipt,{type:'audio',data:base64(b),mimeType:a.mimeType}]};
   if(a.mimeType==='text/vtt'&&b.length<=256*1024)return{content:[receipt,{type:'text',text:new TextDecoder('utf-8',{fatal:true}).decode(b)}]};
   throw Error('artifact_denied');
  }catch{return{isError:true,...result({error:'current_request_denied'})}}
 });
}
