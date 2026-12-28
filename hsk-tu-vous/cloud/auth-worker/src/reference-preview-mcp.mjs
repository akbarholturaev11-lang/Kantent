import {z} from 'zod';
import {verifiedLifecycleOwner,lifecycleManageScope} from './lifecycle-integration.mjs';
import {stageRequest} from '../../private-executor/reference-stage-store.mjs';
export function referenceStageEnabled(env){
 try{stageRequest(env);return !!env.PRIVATE_PREVIEW_STAGE&&!!env.JOBS&&!!env.ARTIFACTS}catch{return false}
}
// This source module is not registered in the existing live 3-tool Worker.
// Future owner lifecycle consent and exact stage deployment wiring required.
export function registerReferencePreview(mcp,env,ctx,deadline){
 if(!referenceStageEnabled(env)||!ctx.auth?.scope?.includes(lifecycleManageScope))return;
 const invoke=(fn)=>async args=>{try{
 const owner=await verifiedLifecycleOwner(env,ctx,deadline,lifecycleManageScope);
 const stub=env.PRIVATE_PREVIEW_STAGE.getByName('kantent_owner');
 const result=await fn(stub,owner,args);
 await verifiedLifecycleOwner(env,ctx,deadline,lifecycleManageScope);
 if(!result)throw Error('stage_denied');
 return{content:[{type:'text',text:JSON.stringify(result)}]};
 }catch{return{isError:true,content:[{type:'text',text:JSON.stringify({error:'request_denied'})}]}}};
 mcp.registerTool('reference.preview.prepare',{description:'Queue one explicitly configured approved private historical reference preview; no publishing or paid provider',inputSchema:z.strictObject({})},invoke((stub,owner)=>stub.enqueue(owner)));
 mcp.registerTool('reference.preview.get',{description:'Read verified private reference preview byte receipt, not semantic/visual approval',inputSchema:z.strictObject({digest:z.string().regex(/^[a-f0-9]{64}$/)})},invoke((stub,owner,args)=>stub.status(owner,args.digest)));
}
