import {z} from 'zod';
import {verifiedLifecycleOwner} from './lifecycle-integration.mjs';
import {bootstrapEnabled} from '../../private-executor/current-bootstrap.mjs';
import {currentEnabled,currentScope,currentNames,currentInventory} from '../../private-executor/current-controller.mjs';
export {currentEnabled};
export function registerCurrentCanonicalTools(mcp,env,ctx,deadline){
 if(!currentEnabled(env)||!ctx.auth?.scope?.includes('kantent.read'))return;
 const stub=()=>env.PRIVATE_PREVIEW_STAGE.getByName('kantent_owner');
 const result=v=>({content:[{type:'text',text:JSON.stringify(v)}]});
 const invoke=(scope,fn)=>async args=>{try{
  const s=typeof scope==='function'?scope(args):scope;if(!s)throw Error('blocked');
  const owner=await verifiedLifecycleOwner(env,ctx,deadline,s),out=await fn(owner,args,s);
  if(!out)throw Error('not_found');await verifiedLifecycleOwner(env,ctx,deadline,s);return result(out);
 }catch{return{isError:true,...result({error:'current_request_denied'})}}};
 if(bootstrapEnabled(env)&&ctx.auth.scope.includes('kantent.manage'))mcp.registerTool('current.bootstrap',{description:'Start or resume the operator-pinned verified private owner snapshot bootstrap. One authorized task, automatic bounded batches, no container start or caller paths.',inputSchema:z.strictObject({})},invoke('kantent.manage',owner=>stub().bootstrapCurrent(owner)));
 mcp.registerTool('current.capabilities',{description:'Canonical current-source operation inventory; staged operations require the actual verified private snapshot.',inputSchema:z.strictObject({})},invoke('kantent.read',async()=>({capabilities:currentInventory(),sourceRevision:env.KANTENT_CURRENT_RELEASE_SHA256})));
 mcp.registerTool('current.execute',{description:'Queue one canonical existing operation. Read calls need only kantent.read. Draft writes and delegated owner-policy corrections require kantent.manage and expectedSourceDigest returned by the preceding read. Arguments are validated by the original MCP schema and handler. Delegated policy wording is not verified direct owner quotation. No scheduling or publishing.',inputSchema:z.strictObject({name:z.enum(currentNames),args:z.record(z.string(),z.unknown()),expectedSourceDigest:z.string().regex(/^[a-f0-9]{64}$/).optional()})},invoke(a=>currentScope(a.name),(owner,args)=>stub().enqueueCurrent(owner,args)));
 mcp.registerTool('current.get',{description:'Poll private canonical operation and retrieve exact source/readback or durable draft receipt.',inputSchema:z.strictObject({digest:z.string().regex(/^[a-f0-9]{64}$/)})},invoke('kantent.read',(owner,a,s)=>stub().statusCurrent(owner,a.digest,s)));
}
