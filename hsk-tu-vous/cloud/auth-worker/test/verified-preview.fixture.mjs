// Miniflare-only harness. Never a production entrypoint or public route.
import {VerifiedPreviewStore} from '../../../scripts/cloud-verified-preview-store.mjs';
export default {async fetch(request,env){
  if(new URL(request.url).hostname!=='verified-preview.local'||request.method!=='POST')return new Response('local fixture only',{status:404});
  try{
    const {method,ctx,input,leaseMs}=await request.json();
    const s=new VerifiedPreviewStore({db:env.JOBS,bucket:env.ARTIFACTS,verifiedPreviewOnly:true});
    let result;
    switch(method){
      case 'prepare':result=await s.prepare(ctx,input);break;
      case 'get':result=await s.get(ctx,input);break;
      case 'claim':result=await s.claim(ctx,leaseMs);break;
      case 'renew':result=await s.renew(ctx,leaseMs);break;
      case 'put':result=await s.putArtifact(ctx,{body:new TextEncoder().encode(input.text),sha256:input.sha256});break;
      case 'checkpoint':result=await s.checkpoint(ctx,input);break;
      case 'pause':result=await s.pause(ctx,input);break;
      case 'resume':result=await s.resume(ctx,input);break;
      case 'cancel':result=await s.cancel(ctx,input);break;
      case 'verified':result=await s.verifiedResult(ctx,input);break;
      default:return Response.json({error:'unknown_fixture_method'},{status:400});
    }
    return Response.json(result);
  }catch(e){return Response.json({error:e.message},{status:400});}
}};
