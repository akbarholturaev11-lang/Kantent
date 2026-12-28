// Test-only Worker wrapper. This route is never included in deployed Worker.
import worker from '../src/worker.mjs';
import {VerifiedPreviewStore} from '../../../scripts/cloud-verified-preview-store.mjs';
import {verifyRunnerServiceProof} from '../../../scripts/cloud-preview-service-auth.mjs';
export default {async fetch(request,env,ctx){
  if(new URL(request.url).pathname!=='/__local_fixture_runner')return worker.fetch(request,env,ctx);
  if(env.KANTENT_LIFECYCLE_PILOT!=='1'||request.method!=='POST')return new Response('fixture only',{status:404});
  try{
    const {claims,signature,input}=await request.json(),op=claims.operation;
    const keys=JSON.parse(env.TEST_RUNNER_KEYS),raw=Object.hasOwn(keys,claims.runnerId)?keys[claims.runnerId]:null;
    if(typeof raw!=='string'||!/^[a-f0-9]{64}$/.test(raw))throw Error('unknown_runner');
    const key=Uint8Array.from(raw.match(/../g),v=>parseInt(v,16));
    const payload=op==='put'?{sha256:input.sha256,bytes:new TextEncoder().encode(input.text).byteLength}:input;
    const runner=await verifyRunnerServiceProof({db:env.JOBS,key,expectedRunnerId:claims.runnerId,
      expectedOperation:op,expectedPayload:payload,claims,signature});
    const store=new VerifiedPreviewStore({db:env.JOBS,bucket:env.ARTIFACTS,verifiedPreviewOnly:true,requireOAuthGrant:true,
      limits:{jobBytes:16384,ownerBytes:32768,jobObjects:12,ownerObjects:24}});
    let result;
    if(op==='claim'||op==='renew')result=await store[op](runner,input.leaseMs);
    else if(op==='put')result=await store.putArtifact(runner,{body:new TextEncoder().encode(input.text),sha256:input.sha256});
    else if(op==='checkpoint')result=await store.checkpoint(runner,input);
    else throw Error('unknown_operation');
    return Response.json(result);
  }catch(e){return Response.json({error:e.message},{status:400});}
}};
