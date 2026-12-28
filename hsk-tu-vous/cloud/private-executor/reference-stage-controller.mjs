// Private controller transport. No general fetch target, no public HTTP route,
// no direct container credential. Everything is bound to the approved manifest.
import {SOURCE,digestBytes,stageRequest,ReferenceStageStore,publicStage} from './reference-stage-store.mjs';
import {decodeVerifiedReference} from './reference-manifest.mjs';
import {createPrivateRunnerTransport,privateRunnerAvailable} from './runner-transport.mjs';
const HEX=/^[a-f0-9]{64}$/,MAX_VIDEO=16*1024*1024,MAX_QA=256*1024;
const exact=(x,expected)=>typeof x==='object'&&x!==null&&Object.keys(x).length===expected.length&&expected.every(k=>Object.hasOwn(x,k));
async function boundedBytes(stream,size,max){
 if(!stream||!Number.isSafeInteger(size)||size<1||size>max)throw Error('invalid_bytes');
 const out=new Uint8Array(size),reader=stream.getReader();let offset=0;
 try{for(;;){const p=await reader.read();if(p.done)break;if(offset+p.value.byteLength>size)throw Error('oversize');out.set(p.value,offset);offset+=p.value.byteLength}
 if(offset!==size)throw Error('truncated');return out;
 }catch(e){void reader.cancel().catch(()=>{});throw e}
}
export async function readVerifiedObject(bucket,key,bytes,sha,max=262144){
 if(!HEX.test(sha))throw Error('invalid_digest');const obj=await bucket.get(key);
 if(!obj||obj.size!==bytes)throw Error('private_object_missing');
 const body=await boundedBytes(obj.body,bytes,max);if(await digestBytes(body)!==sha)throw Error('private_object_hash');return body;
}
async function getManifest(bucket,key,expectedSha){
 const obj=await bucket.get(key);if(!obj||!Number.isSafeInteger(obj.size)||obj.size<1||obj.size>65536)throw Error('manifest_invalid');
 const raw=await boundedBytes(obj.body,obj.size,65536);
 const ref=await decodeVerifiedReference(raw,expectedSha);
 const prefix=key.slice(0,-'manifest.json'.length);
 if(ref.sourceRevision!==SOURCE||ref.totalBytes>32*1024*1024||ref.files.some(f=>f.parts.some(p=>!p.key.startsWith(prefix))))throw Error('manifest_invalid');
 return {raw,files:ref.files};
}
async function wholeFile(bucket,f){
 const out=new Uint8Array(f.bytes);let offset=0;
 for(const p of f.parts){const b=await readVerifiedObject(bucket,p.key,p.bytes,p.sha256);out.set(b,offset);offset+=b.byteLength;}
 if(offset!==f.bytes||await digestBytes(out)!==f.sha256)throw Error('private_whole_hash');return out;
}
const transportId=row=>({jobDigest:row.digest,epoch:row.epoch,fence:row.fence,deadlineMs:Math.min(row.deadline_ms,row.attempt_started_ms+240000)});
const headers=row=>({'X-Job-Digest':row.digest,'X-Epoch':String(row.epoch),'X-Fence':String(row.fence),'X-Manifest-SHA256':JSON.parse(row.request_json).manifestSha256});
const same=(x,row)=>x.jobDigest===row.digest&&x.epoch===row.epoch&&x.fence===row.fence;
async function boundedJson(res,max=4096){
 const reader=res.body?.getReader();if(!reader)throw Error('container_response');
 const chunks=[];let size=0;
 try{for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>max)throw Error('container_response');chunks.push(x.value)}
 const out=new Uint8Array(size);let i=0;for(const x of chunks){out.set(x,i);i+=x.length}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(out));
 }catch(e){void reader.cancel().catch(()=>{});throw e}
}
export async function saveOutput(bucket,fetcher,row,name,ref,authorize){
 const limit=name==='preview'?MAX_VIDEO:MAX_QA;
 if(!['preview','qa'].includes(name)||!exact(ref,['sha256','bytes'])||!HEX.test(ref.sha256)||!Number.isSafeInteger(ref.bytes)||ref.bytes<1||ref.bytes>limit)throw Error('invalid_output');
 const res=await fetcher('http://container/v1/preview/output?name='+name,{headers:headers(row)});
 if(!res.ok||res.headers.get('X-Artifact-SHA256')!==ref.sha256||res.headers.get('content-length')!==String(ref.bytes))throw Error('output_headers');
 const bytes=await boundedBytes(res.body,ref.bytes,limit);
 if(await digestBytes(bytes)!==ref.sha256||!await authorize())throw Error('output_hash_or_lease');
 // One immutable key per attempt/name, not per untrusted new hash; bounded
 // orphan storage at most 3*(16MiB+256KiB), no automatic source deletion.
 const key='reference-stage/v1/'+row.epoch+'/'+row.digest+'/'+row.fence+'/'+name;
 const result=await bucket.put(key,bytes,{onlyIf:new Headers({'If-None-Match':'*'}),sha256:ref.sha256,httpMetadata:{contentType:name==='preview'?'video/mp4':'application/json',cacheControl:'private, no-store'},storageClass:'Standard'});
 if(result&&result.size!==ref.bytes)throw Error('output_size');
 await readVerifiedObject(bucket,key,ref.bytes,ref.sha256,limit);
 if(!await authorize())throw Error('output_stale');return ref;
}
export class PrivateReferenceController {
 constructor(ctx,env,{runnerFetch=fetch}={}){this.ctx=ctx;this.env=env;this.store=new ReferenceStageStore(env.JOBS);this.transport=createPrivateRunnerTransport(ctx,env,{fetcher:runnerFetch});}
 enabled(){const req=stageRequest(this.env);if(!this.env.ARTIFACTS||!privateRunnerAvailable(this.ctx,this.env))throw Error('stage_unavailable');return req}
 async enqueue(owner){
 const request=this.enabled();
 // Persist wake before D1 enqueue: an interruption between writes cannot strand a queued job.
 await this.ctx.storage.setAlarm(Date.now()+100);const row=await this.store.enqueue(owner,request);
 return row.status==='verified'?await this.status(owner,row.digest):publicStage(row);
 }
 async status(owner,digest){this.enabled();const row=await this.store.readOwner(owner,digest);if(row?.status==='verified'){const p=JSON.parse(row.receipt_json);for(const name of ['preview','qa']){const ref=p[name];await readVerifiedObject(this.env.ARTIFACTS,'reference-stage/v1/'+row.epoch+'/'+row.digest+'/'+row.fence+'/'+name,ref.bytes,ref.sha256,name==='preview'?MAX_VIDEO:MAX_QA)}if(!await this.store.readOwner(owner,digest))throw Error('stage_denied')}return publicStage(row)}
 async stop(){await this.transport.stop()}
 async tick(){
 if(this.inFlight){await this.ctx.storage.setAlarm(Date.now()+8000);return}this.inFlight=true;
 try{return await this.#tick()}finally{this.inFlight=false}
 }
 async #tick(){
 const env=this.env,ctx=this.ctx;let row=await this.store.active();
 if(!row){await this.stop();return}
 // At least one watchdog alarm exists before beginning I/O; bounded by D1 deadline/attempts.
 await ctx.storage.setAlarm(Date.now()+8000);
 try{
 let request;try{request=this.enabled()}catch{await this.store.terminate(row);await this.stop();return}const recorded=JSON.parse(row.request_json);
 if(JSON.stringify(request)!==JSON.stringify(recorded)||!await this.store.authorized(row)){await this.store.terminate(row);await this.stop();return}
 if(row.status!=='queued'&&row.attempt_started_ms+240000<=row.actual_now_ms)throw Error('attempt_deadline');
 if(row.status==='queued'||row.lease_until_ms<=row.actual_now_ms){await this.stop();const claim=await this.store.claim(row);if(!claim){await this.store.retry(row);return}row=claim;
 await this.transport.start(transportId(row),{enableInternet:false,env:{KANTENT_REFERENCE_MANIFEST_SHA256:request.manifestSha256}});return}
 if(!await this.transport.running(transportId(row)))throw Error('container_restart');
 const renewed=await this.store.renew(row);if(!renewed)throw Error('stage_stale');row=renewed;
 const fetcher=(url,opts={})=>this.transport.fetch(transportId(row),url,{...opts,signal:AbortSignal.timeout(12000)});
 let health;
 try{const h=await fetcher('http://container/healthz');if(!h.ok)throw Error('starting');health=await boundedJson(h)}
 catch(e){if(row.status==='verifying'&&row.cursor===0)return;throw e}
 if(!exact(health,['ready','sourceRevision','runtimeDigest','assetsManifestSha256'])||health.ready!==true||health.sourceRevision!==request.sourceRevision||health.runtimeDigest!==request.runtimeDigest||health.assetsManifestSha256!==request.assetsManifestSha256)throw Error('runtime_mismatch');
 if(row.status==='verifying'){
 const m=await getManifest(env.ARTIFACTS,env.KANTENT_PRIVATE_REFERENCE_KEY,request.manifestSha256);
 const f=row.cursor===0?{name:'manifest.json',body:m.raw}:{name:m.files[row.cursor-1].name,body:await wholeFile(env.ARTIFACTS,m.files[row.cursor-1])};
 if(!await this.store.renew(row))throw Error('stage_stale');
 const out=await fetcher('http://container/v1/preview/input?name='+encodeURIComponent(f.name),{method:'PUT',headers:headers(row),body:f.body});
 if(out.status!==204)throw Error('input_refused');
 await this.store.transition(row,row.cursor===6?'staged':'verifying',row.cursor+1);return
 }
 if(row.status==='staged')row=await this.store.transition(row,'rendering',7);
 if(row.status!=='rendering')throw Error('stage_invalid');
 const out=await fetcher('http://container/v1/preview',{method:'POST',headers:{...headers(row),'content-type':'application/json'},body:JSON.stringify({variant:request.variant})});
 if(![200,202].includes(out.status))throw Error('render_refused');
 const result=await boundedJson(out);
 if(!same(result,row))throw Error('runner_fence');
 if(out.status===202&&result.state==='running')return;
 if(out.status!==200||result.state!=='complete'||!exact(result,['state','jobDigest','epoch','fence','preview','qa']))throw Error('runner_result');
 const authorize=async()=>!!await this.store.renew(row);
 const preview=await saveOutput(env.ARTIFACTS,fetcher,row,'preview',result.preview,authorize);
 const qa=await saveOutput(env.ARTIFACTS,fetcher,row,'qa',result.qa,authorize);
 await this.store.transition(row,'verified',7,{tag:'reference-render-v1',proof:'r2-bytes-verified',manifestSha256:request.manifestSha256,runtimeDigest:request.runtimeDigest,assetsManifestSha256:request.assetsManifestSha256,sourceRevision:request.sourceRevision,variant:request.variant,preview,qa,quality:'not-verified'});
 await this.stop(); // watchdog next read observes terminal or a new authorized stage
 }catch{if(row)await this.store.retry(row);await this.stop();}
 }
}
