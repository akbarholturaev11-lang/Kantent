// V2 source-only adapter. No endpoint, provider, scheduler, publication or
// credential handling. Context is INTERNAL, derived from verified owner/service
// auth by a future transport, never accepted directly from an MCP payload.
import {validateJobRequest} from './cloud-job-protocol.mjs';
const TABLE='cloud_verified_preview_jobs';
const NOW="(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))";
const KEY='owner=? AND epoch=? AND digest=?';
const CURRENT='EXISTS(SELECT 1 FROM kantent_owner WHERE id='+TABLE+'.owner AND active=1 AND consent_epoch='+TABLE+'.epoch)';
const ACTIVE="status='running' AND runner_id=? AND fence=? AND lease_until_ms>max(observed_ms,"+NOW+")";
const STAGES=['source-verified','checkpoint-verified','preview-verified'];
const SHA=/^[a-f0-9]{64}$/;
const ID=/^[a-zA-Z0-9_-]{1,96}$/;
const MAX_BYTES=16*1024*1024; // Bounded draft, not a streaming large-media path.
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const json=x=>encoder.encode(JSON.stringify(x));
function exact(v,keys) {
  if(!v||typeof v!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(v))||
    Reflect.ownKeys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(Object.getOwnPropertyDescriptor(v,k)||{},'value')))
    throw Error('invalid_fields');
  return v;
}
function match(v,re){if(typeof v!=='string'||re.exec(v)?.[0]!==v)throw Error('invalid_value');return v;}
function integer(v,min=0,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(v)||v<min||v>max)throw Error('invalid_integer');return v;}
function owner(ctx,scope){
  if(!ctx||ctx.verifiedOwner!==true||ctx.ownerId!=='kantent_owner'||!Array.isArray(ctx.scopes)||!ctx.scopes.includes(scope))throw Error('owner_scope_required');
  return{o:ctx.ownerId,e:integer(ctx.epoch)};
}
function runner(ctx,needFence=true){
  if(!ctx||ctx.verifiedService!==true||ctx.ownerId!=='kantent_owner')throw Error('runner_identity_required');
  return{o:ctx.ownerId,e:integer(ctx.epoch),d:match(ctx.digest,SHA),r:match(ctx.runnerId,ID),
    ...(needFence?{f:integer(ctx.fence,1)}:{})};
}
async function sha(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');}
export async function verifiedPreviewDigest(req){return sha(json({version:2,request:validateJobRequest(req)}));}
const expectedNames={
  'source-verified':['source','voice','profile','cue','assets'],
  'checkpoint-verified':['checkpoint'],
  'preview-verified':['preview','qa']
};
function refs(stage,items,request){
  const names=expectedNames[stage];
  if(!names||!Array.isArray(items)||items.length!==names.length)throw Error('invalid_stage_artifacts');
  const map=new Map();
  for(const input of items){
    const a=exact(input,['name','sha256','bytes']);
    if(!names.includes(a.name)||map.has(a.name))throw Error('invalid_artifact_name');
    const ref={name:a.name,sha256:match(a.sha256,SHA),bytes:integer(a.bytes,1,MAX_BYTES)};
    map.set(a.name,ref);
    if(stage==='source-verified'&&request.inputs[a.name+'Sha256']!==ref.sha256)throw Error('source_hash_mismatch');
  }
  return names.map(n=>map.get(n));
}
function decode(row){
  if(!row)throw Error('job_or_epoch_not_found');
  return {version:2,ownerId:row.owner,epoch:row.epoch,digest:row.digest,request:JSON.parse(row.request_json),status:row.status,
    fence:row.fence,attempts:row.attempts,runnerId:row.runner_id,leaseUntil:row.lease_until_ms,
    checkpoints:JSON.parse(row.checkpoints_json)};
}
export class VerifiedPreviewStore {
  #db;#bucket;
  constructor({db,bucket,verifiedPreviewOnly=false}={}){
    if(verifiedPreviewOnly!==true||typeof db?.prepare!=='function'||typeof db?.batch!=='function'||
       typeof bucket?.put!=='function'||typeof bucket?.get!=='function')throw Error('verified_preview_bindings_required');
    this.#db=db;this.#bucket=bucket;
  }
  #stmt(sql,...args){return this.#db.prepare(sql).bind(...args);}
  async #batch(stmts){
    const out=await this.#db.batch(stmts);
    if(!Array.isArray(out)||out.length!==stmts.length||out.some(x=>x.success===false||!Array.isArray(x.results)))throw Error('store_failure');
    return out.map(x=>x.results);
  }
  #select(o,e,d){return this.#stmt('SELECT *, '+NOW+' AS actual_now_ms FROM '+TABLE+' WHERE '+KEY+' AND '+CURRENT,o,e,d);}
  #advance(o,e,d){return this.#stmt('UPDATE '+TABLE+' SET observed_ms=max(observed_ms,'+NOW+') WHERE '+KEY+' AND '+CURRENT,o,e,d);}
  async #get(o,e,d){return decode((await this.#batch([this.#select(o,e,d)]))[0][0]);}
  async #change(x,sql,...args){
    const {o,e,d}=x;const out=await this.#batch([this.#advance(o,e,d),this.#stmt(sql,...args),this.#select(o,e,d)]);
    return{changed:out[1].length===1,row:decode(out[2][0]),observed:Math.max(out[2][0].observed_ms,out[2][0].actual_now_ms)};
  }
  async #active(x){
    const out=await this.#batch([this.#advance(x.o,x.e,x.d),this.#select(x.o,x.e,x.d)]);
    const raw=out[1][0],row=decode(raw);
    if(row.status!=='running'||row.runnerId!==x.r||row.fence!==x.f||row.leaseUntil<=Math.max(raw.observed_ms,raw.actual_now_ms))throw Error('stale_runner_lease');
    return row;
  }
  #key(x,h){return 'verified-preview/v2/'+x.o+'/'+x.e+'/'+x.d+'/objects/'+match(h,SHA);}
  async #read(x,ref){
    const bytes=integer(ref.bytes,1,MAX_BYTES),hash=match(ref.sha256,SHA);
    const object=await this.#bucket.get(this.#key(x,hash));
    if(!object||object.size!==bytes||typeof object.arrayBuffer!=='function')throw Error('artifact_missing_or_size');
    const body=new Uint8Array(await object.arrayBuffer());
    if(body.byteLength!==bytes||await sha(body)!==hash)throw Error('artifact_hash_mismatch');
    return body;
  }
  async #put(x,body,expectedHash){
    if(!(body instanceof Uint8Array))throw Error('artifact_bytes_required');
    integer(body.byteLength,1,MAX_BYTES);const bytes=new Uint8Array(body);
    const hash=match(expectedHash,SHA);if(await sha(bytes)!==hash)throw Error('artifact_hash_mismatch');
    // Atomic create-only R2 write. Null means existing object; verify readback
    // rather than overwriting. Native checksum plus independent byte hash.
    await this.#bucket.put(this.#key(x,hash),bytes,{onlyIf:new Headers({'If-None-Match':'*'}),sha256:hash,
      httpMetadata:{contentType:'application/octet-stream',cacheControl:'private, no-store'},storageClass:'Standard'});
    const ref={sha256:hash,bytes:bytes.byteLength};await this.#read(x,ref);return ref;
  }
  async prepare(ctx,request){
    const {o,e}=owner(ctx,'kantent.preview.write'),canonical=validateJobRequest(request),d=await verifiedPreviewDigest(canonical);
    const out=await this.#batch([
      this.#stmt('INSERT INTO '+TABLE+'(owner,epoch,digest,request_json,observed_ms) SELECT ?,?,?,?,'+NOW+' WHERE EXISTS(SELECT 1 FROM kantent_owner WHERE id=? AND active=1 AND consent_epoch=?) ON CONFLICT(owner,digest) DO NOTHING',o,e,d,JSON.stringify(canonical),o,e),
      this.#select(o,e,d)
    ]);
    return decode(out[1][0]);
  }
  async get(ctx,digest){const {o,e}=owner(ctx,'kantent.preview.read');return this.#get(o,e,match(digest,SHA));}
  async claim(ctx,leaseMs=300000){
    const x=runner(ctx,false);integer(leaseMs,1,900000);
    const {changed,row}=await this.#change(x,`UPDATE ${TABLE} SET status=CASE WHEN attempts>=3 THEN 'blocked' ELSE 'running' END,
      runner_id=CASE WHEN attempts>=3 THEN NULL ELSE ? END,fence=fence+1,attempts=CASE WHEN attempts>=3 THEN attempts ELSE attempts+1 END,
      observed_ms=max(observed_ms,${NOW}),lease_until_ms=CASE WHEN attempts>=3 THEN 0 ELSE max(observed_ms,${NOW})+? END WHERE ${KEY} AND ${CURRENT}
      AND (status='queued' OR (status='running' AND lease_until_ms<=max(observed_ms,${NOW}))) RETURNING digest`,x.r,leaseMs,x.o,x.e,x.d);
    if(!changed)throw Error('not_claimable');return row;
  }
  async renew(ctx,leaseMs=300000){
    const x=runner(ctx);integer(leaseMs,1,900000);
    const {changed,row}=await this.#change(x,`UPDATE ${TABLE} SET observed_ms=max(observed_ms,${NOW}),lease_until_ms=max(lease_until_ms,max(observed_ms,${NOW})+?) WHERE ${KEY} AND ${CURRENT} AND ${ACTIVE} RETURNING digest`,leaseMs,x.o,x.e,x.d,x.r,x.f);
    if(!changed)throw Error('stale_runner_lease');return row;
  }
  async putArtifact(ctx,input){
    const {body,sha256}=exact(input,['body','sha256']);
    const x=runner(ctx);await this.#active(x);
    const ref=await this.#put(x,body,sha256);
    // An epoch/fence change while R2 is writing can leave an orphan object,
    // but its receipt can never attach to the newer epoch/lease.
    await this.#active(x);return ref;
  }
  async #manifest(x,row,index){
    const receipt=row.checkpoints[index];
    if(!receipt||receipt.proof!=='r2-bytes-verified-v2'||receipt.stage!==STAGES[index]||receipt.epoch!==x.e)throw Error('invalid_receipt');
    match(receipt.runnerId,ID);integer(receipt.fence,1);
    const prior=index?row.checkpoints[index-1].manifestSha256:null;
    // Manifest size is stored in the immutable receipt and checked before decode.
    const raw=await this.#read(x,{sha256:receipt.manifestSha256,bytes:receipt.manifestBytes});
    const m=exact(JSON.parse(decoder.decode(raw)),['version','proof','ownerId','epoch','digest','stage','runnerId','fence','priorManifestSha256','artifacts']);
    if(m.version!==2||m.proof!==receipt.proof||m.ownerId!==x.o||m.epoch!==x.e||m.digest!==x.d||m.stage!==receipt.stage||
      m.runnerId!==receipt.runnerId||m.fence!==receipt.fence||m.priorManifestSha256!==prior)throw Error('manifest_binding_mismatch');
    const artifacts=refs(m.stage,m.artifacts,row.request);
    for(const a of artifacts)await this.#read(x,a);
    return {...m,artifacts};
  }
  async checkpoint(ctx,input){
    const x=runner(ctx),row=await this.#active(x);
    const v=exact(input,['stage','artifacts']),index=STAGES.indexOf(v.stage);
    if(index<0||index>row.checkpoints.length)throw Error('stage_out_of_order');
    const artifacts=refs(v.stage,v.artifacts,row.request);
    // Never advance from stale, missing or altered earlier proof.
    for(let i=0;i<row.checkpoints.length;i++)await this.#manifest(x,row,i);
    if(index<row.checkpoints.length){
      const old=await this.#manifest(x,row,index);
      if(JSON.stringify(old.artifacts)!==JSON.stringify(artifacts))throw Error('checkpoint_conflict');
      return this.#active(x);
    }
    for(const a of artifacts)await this.#read(x,a);
    const manifest={version:2,proof:'r2-bytes-verified-v2',ownerId:x.o,epoch:x.e,digest:x.d,stage:v.stage,
      runnerId:x.r,fence:x.f,priorManifestSha256:index?row.checkpoints[index-1].manifestSha256:null,artifacts};
    const body=json(manifest),manifestSha256=await sha(body);
    await this.#put(x,body,manifestSha256);
    const receipt={proof:manifest.proof,stage:v.stage,epoch:x.e,fence:x.f,runnerId:x.r,manifestSha256,manifestBytes:body.byteLength};
    const last=index===2;
    const {changed,row:next,observed}=await this.#change(x,`UPDATE ${TABLE} SET observed_ms=max(observed_ms,${NOW}),checkpoints_json=json_insert(checkpoints_json,'$[#]',json(?)),
      status=CASE WHEN ?=1 THEN 'preview-bytes-verified' ELSE status END,runner_id=CASE WHEN ?=1 THEN NULL ELSE runner_id END,
      lease_until_ms=CASE WHEN ?=1 THEN 0 ELSE lease_until_ms END,fence=CASE WHEN ?=1 THEN fence+1 ELSE fence END
      WHERE ${KEY} AND ${CURRENT} AND ${ACTIVE} AND json_array_length(checkpoints_json)=? RETURNING digest`,
      JSON.stringify(receipt),Number(last),Number(last),Number(last),Number(last),x.o,x.e,x.d,x.r,x.f,index);
    if(changed)return next;
    const old=next.checkpoints[index];
    if(old?.manifestSha256===manifestSha256&&next.status==='running'&&next.runnerId===x.r&&next.fence===x.f&&next.leaseUntil>observed)return next;
    // Lost terminal result is reconciled by the authenticated owner read path;
    // never disclose a new owner's epoch or replacement worker's fence.
    throw Error('stale_or_out_of_order');
  }
  async #ownerTransition(ctx,digest,mode){
    const x={...owner(ctx,'kantent.preview.write'),d:match(digest,SHA)};
    const updates={
      pause:"status='paused',runner_id=NULL,lease_until_ms=0,fence=fence+1",
      resume:"status=CASE WHEN attempts>=3 THEN 'blocked' ELSE 'queued' END",
      cancel:"status='cancelled',runner_id=NULL,lease_until_ms=0,fence=fence+1"};
    const where={pause:"status IN ('queued','running')",resume:"status='paused'",cancel:"status IN ('queued','running','paused','blocked')"};
    const accepted={pause:['paused'],resume:['queued','blocked'],cancel:['cancelled']};
    const {changed,row}=await this.#change(x,`UPDATE ${TABLE} SET observed_ms=max(observed_ms,${NOW}),${updates[mode]} WHERE ${KEY} AND ${CURRENT} AND ${where[mode]} RETURNING digest`,x.o,x.e,x.d);
    if(!changed&&!accepted[mode].includes(row.status))throw Error('invalid_transition');return row;
  }
  pause(ctx,d){return this.#ownerTransition(ctx,d,'pause');}
  resume(ctx,d){return this.#ownerTransition(ctx,d,'resume');}
  cancel(ctx,d){return this.#ownerTransition(ctx,d,'cancel');}
  async verifiedResult(ctx,digest){
    const x={...owner(ctx,'kantent.preview.read'),d:match(digest,SHA)},row=await this.#get(x.o,x.e,x.d);
    if(row.status!=='preview-bytes-verified'||row.checkpoints.length!==3)throw Error('preview_not_verified');
    const stages=[];
    for(let i=0;i<3;i++){const m=await this.#manifest(x,row,i);stages.push({stage:m.stage,artifacts:m.artifacts,manifestSha256:row.checkpoints[i].manifestSha256});}
    // Recheck owner epoch after R2 IO. No raw bytes, object keys or credentials.
    const current=await this.#get(x.o,x.e,x.d);if(current.status!==row.status)throw Error('preview_not_verified');
    return{version:2,state:'preview-bytes-verified',quality:'not-verified',ownerId:x.o,epoch:x.e,digest:x.d,checkpoints:stages};
  }
}
