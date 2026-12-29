// Test-only actual Workerd Durable Object RPC + alarm with a synthetic private
// Container port. This does not instantiate a Docker/Cloudflare Container.
import {DurableObject} from 'cloudflare:workers';
import {PrivateCurrentController} from '../../private-executor/current-controller.mjs';
import {PrivateReferenceController} from '../../private-executor/reference-stage-controller.mjs';
import {decodeVerifiedReference,sha256Hex} from '../../private-executor/reference-manifest.mjs';
export {default} from '../src/worker.mjs';
const enc=new TextEncoder();
export class SyntheticStageDO extends DurableObject {
 constructor(ctx,env){
  super(ctx,env);
  let uploaded=new Set(),manifest=null,fence=0,jobDigest=null,epoch=0,polls=0;
  const outputs={preview:enc.encode('synthetic private Worker preview bytes'),qa:enc.encode('{"synthetic":true}')};
  const refs=async()=>Object.fromEntries(await Promise.all(Object.entries(outputs).map(async([name,body])=>[name,{sha256:await sha256Hex(body),bytes:body.length}])));
  const fake={running:false,start(options){if(options.enableInternet!==false||options.env.KANTENT_REFERENCE_MANIFEST_SHA256!==env.KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256)throw Error('fixture config');this.running=true;uploaded=new Set();manifest=null;fence=0;jobDigest=null;polls=0;},
   async destroy(){this.running=false},async setInactivityTimeout(){},getTcpPort(port){if(port!==8080)throw Error('fixture port');return{fetch:async(url,options={})=>{
    if(!fake.running)throw Error('fixture stopped');const u=new URL(url),h=options.headers||{};
    if(u.pathname==='/healthz')return Response.json({ready:true,sourceRevision:'7a594c92e4e16d5ad056b58297da35a607328e49',runtimeDigest:env.KANTENT_PRIVATE_PREVIEW_RUNTIME_DIGEST,assetsManifestSha256:env.KANTENT_PRIVATE_PREVIEW_ASSETS_SHA256});
    if(h['X-Manifest-SHA256']!==env.KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256||!h['X-Job-Digest'])throw Error('fixture proof');
    const f=Number(h['X-Fence']);if(!fence){fence=f;jobDigest=h['X-Job-Digest'];epoch=Number(h['X-Epoch']);}
    if(fence!==f||jobDigest!==h['X-Job-Digest']||epoch!==Number(h['X-Epoch']))throw Error('fixture fence');
    if(u.pathname==='/v1/preview/input'){
      const name=u.searchParams.get('name'),body=options.body;
      if(name==='manifest.json')manifest=await decodeVerifiedReference(body,env.KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256);
      else {const ref=manifest?.files.find(f=>f.name===name);if(!ref||ref.bytes!==body.length||ref.sha256!==await sha256Hex(body))throw Error('fixture input')}
      uploaded.add(name);return new Response(null,{status:204});
    }
    if(u.pathname==='/v1/preview'){if(uploaded.size!==7||JSON.parse(options.body).variant!=='historical-off')throw Error('fixture inputs');
      const result={state:polls++?'complete':'running',jobDigest,epoch,fence};return Response.json(result.state==='complete'?{...result,...await refs()}:result,{status:result.state==='complete'?200:202});}
    if(u.pathname==='/v1/preview/output'){const name=u.searchParams.get('name'),ref=(await refs())[name];return new Response(outputs[name],{headers:{'content-length':String(ref.bytes),'x-artifact-sha256':ref.sha256}})}
    throw Error('fixture route');
   }}}};
  this.current=new PrivateCurrentController({container:fake,storage:ctx.storage},env);
  this.controller=new PrivateReferenceController({container:fake,storage:{setAlarm:()=>ctx.storage.setAlarm(Date.now()+30)}},env);
 }
 async enqueue(owner){return this.controller.enqueue(owner)}
 async status(owner,digest){return this.controller.status(owner,digest)}
 async enqueueCurrent(owner,args){return this.current.enqueue(owner,args)}
 async statusCurrent(owner,digest,scope){return this.current.status(owner,digest,scope)}
 async alarm(){await this.controller.tick()}
}
