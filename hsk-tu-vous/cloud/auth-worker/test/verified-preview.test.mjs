import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
const hash=s=>createHash('sha256').update(s).digest('hex');
const owner=(epoch=0)=>({verifiedOwner:true,ownerId:'kantent_owner',epoch,scopes:['kantent.preview.read','kantent.preview.write']});
const svc=(digest,runnerId='runner-a',fence,epoch=0)=>({verifiedService:true,ownerId:'kantent_owner',epoch,digest,runnerId,...(fence===undefined?{}:{fence})});
const contents={source:'synthetic source',voice:'synthetic silence marker',profile:'synthetic profile',cue:'synthetic cues',assets:'synthetic assets'};
const req=(variant='a')=>({version:1,operation:'prepare-review',project:'kantent',episodeId:'synthetic-'+variant,locale:'ru',
  sourceCommit:'a'.repeat(40),sourceTree:'b'.repeat(40),pipelineVersion:'c'.repeat(64),approvalScope:'review-only',
  inputs:Object.fromEntries(Object.entries(contents).map(([k,v])=>[k+'Sha256',hash(v)]))});
const artifact=(name,text)=>({name,sha256:hash(text),bytes:Buffer.byteLength(text)});
let bundle;
async function init(t){
  bundle??=(await build({entryPoints:['test/verified-preview.fixture.mjs'],bundle:true,write:false,format:'esm',platform:'neutral',target:'es2022'})).outputFiles[0].text;
  // Real local workerd, separate local D1 and R2. No remote bindings or credentials.
  const mf=new Miniflare({workers:[{config:{name:'verified-preview-test',compatibilityDate:'2026-12-17',
    manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:bundle}}},
    env:{JOBS:{type:'d1',id:'verified-preview-local'},ARTIFACTS:{type:'r2'}}}}]});
  t.after(()=>mf.dispose());const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
  for(const f of ['../migrations/0001_cloud_jobs.sql','../migrations/0002_cloud_owner_auth.sql','../migrations/0003_cloud_verified_preview.sql']){
    const sql=(await readFile(f,'utf8')).replace(/^--.*$/gm,'');
    for(const stmt of sql.split(/;\s*(?=CREATE |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
  }
  await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter) VALUES('kantent_owner','test-credential','test-key',0)").run();
  const call=async(method,ctx,input,leaseMs)=>{
    const res=await mf.dispatchFetch('https://verified-preview.local/test',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({method,ctx,input,leaseMs})});return{status:res.status,value:await res.json()};
  };
  const ok=async(...args)=>{const r=await call(...args);assert.equal(r.status,200,JSON.stringify(r.value));return r.value;};
  const no=async(pattern,...args)=>{const r=await call(...args);assert.equal(r.status,400);assert.match(r.value.error,pattern);return r.value;};
  const upload=async(ctx,entries)=>{
    const refs=[];
    for(const [name,text] of Object.entries(entries)){
      const a=artifact(name,text),r=await ok('put',ctx,{text,sha256:a.sha256});
      assert.deepEqual(r,{sha256:a.sha256,bytes:a.bytes});refs.push(a);
    }
    return refs;
  };
  return{db,bucket,ok,no,call,upload};
}
test('workerd actual D1/R2 create-only bytes, owner+runner fencing, stage proof, pause/reclaim and tamper fail closed',async t=>{
  const {db,bucket,ok,no,upload,call}=await init(t);
  await no(/owner_scope_required/,'prepare',{...owner(),verifiedOwner:false},req());
  const row=await ok('prepare',owner(),req()),d=row.digest;
  assert.equal(row.version,2);assert.equal(row.status,'queued');
  assert.equal((await ok('prepare',owner(),req())).digest,d);
  assert.equal((await db.prepare('SELECT count(*) n FROM cloud_verified_preview_jobs').first()).n,1);
  assert.equal((await db.prepare('SELECT count(*) n FROM cloud_review_jobs').first()).n,0);
  await no(/runner_identity_required/,'claim',{...svc(d),verifiedService:false});
  const claims=await Promise.all([call('claim',svc(d,'runner-a')),call('claim',svc(d,'runner-b'))]);
  assert.equal(claims.filter(x=>x.status===200).length,1);
  const active=claims.find(x=>x.status===200).value,ctx=svc(d,active.runnerId,active.fence);
  await no(/artifact_hash_mismatch/,'put',ctx,{text:'wrong',sha256:hash('other')});
  await no(/artifact_missing_or_size/,'checkpoint',ctx,{stage:'source-verified',artifacts:Object.entries(contents).map(([n,v])=>artifact(n,v))});
  const source=await upload(ctx,contents);
  const sourceKey='verified-preview/v2/kantent_owner/0/'+d+'/objects/'+source[0].sha256;
  assert.equal(await (await bucket.get(sourceKey)).text(),contents.source);
  // Actual local R2 conditional overwrite refusal; no production bucket involved.
  const refused=await bucket.put(sourceKey,'replacement',{onlyIf:new Headers({'If-None-Match':'*'})});
  assert.equal(refused,null);assert.equal(await (await bucket.get(sourceKey)).text(),contents.source);
  const again=await ok('put',ctx,{text:contents.source,sha256:source[0].sha256});assert.equal(again.sha256,source[0].sha256);
  const wrong=[...source];wrong[0]={...wrong[0],sha256:hash('wrong')};
  await no(/source_hash_mismatch/,'checkpoint',ctx,{stage:'source-verified',artifacts:wrong});
  const first=await ok('checkpoint',ctx,{stage:'source-verified',artifacts:source});
  assert.equal(first.checkpoints[0].proof,'r2-bytes-verified-v2');
  assert.equal((await ok('checkpoint',ctx,{stage:'source-verified',artifacts:source})).checkpoints.length,1);
  await no(/stage_out_of_order/,'checkpoint',ctx,{stage:'preview-verified',artifacts:[]});
  await ok('pause',owner(),d);
  await no(/stale_runner_lease/,'put',ctx,{text:'stale',sha256:hash('stale')});
  await ok('resume',owner(),d);
  const replacement=await ok('claim',svc(d,'runner-new')),fresh=svc(d,'runner-new',replacement.fence);
  assert.equal(replacement.attempts,2);assert.ok(replacement.fence>active.fence);
  assert.deepEqual(replacement.checkpoints,first.checkpoints);
  await no(/stale_runner_lease/,'renew',ctx);
  await ok('renew',fresh,10000);
  const checkpoint=await upload(fresh,{checkpoint:'synthetic plan bytes'});
  await ok('checkpoint',fresh,{stage:'checkpoint-verified',artifacts:checkpoint});
  // Deliberately synthetic byte fixture, NOT a rendered MP4 or semantic QA.
  const preview=await upload(fresh,{preview:'synthetic preview bytes',qa:'synthetic qa descriptor'});
  const terminal=await ok('checkpoint',fresh,{stage:'preview-verified',artifacts:preview});
  assert.equal(terminal.status,'preview-bytes-verified');assert.equal(terminal.runnerId,null);
  const result=await ok('verified',owner(),d);
  assert.equal(result.quality,'not-verified');assert.equal(result.checkpoints.length,3);
  assert.equal(result.checkpoints[2].artifacts[0].sha256,preview[0].sha256);
  assert.ok(!JSON.stringify(result).includes('objects/'));
  assert.ok(!JSON.stringify(result).includes('synthetic preview bytes'));
  assert.equal((await ok('prepare',owner(),req())).status,'preview-bytes-verified');
  await no(/stale_runner_lease/,'put',fresh,{text:'late',sha256:hash('late')});
  console.log(JSON.stringify({workerdVerified:true,stages:result.checkpoints.length,actualR2Objects:(await bucket.list()).objects.length,
    attempts:terminal.attempts,previewBytes:preview[0].bytes,previewSha256:preview[0].sha256,quality:result.quality}));
  // Test-only direct mutation bypasses adapter; byte readback detects it.
  await bucket.put(sourceKey,'tampered');
  await no(/artifact_missing_or_size|artifact_hash_mismatch/,'verified',owner(),d);
});
test('revoked epoch cannot read, claim, renew, write, attach proof or silently duplicate same job',async t=>{
  const {db,bucket,ok,no,upload}=await init(t);
  const r=await ok('prepare',owner(),req()),d=r.digest;const claim=await ok('claim',svc(d)),ctx=svc(d,'runner-a',claim.fence);
  const source=await upload(ctx,contents);await ok('checkpoint',ctx,{stage:'source-verified',artifacts:source});
  const count=(await bucket.list()).objects.length;
  await db.prepare("UPDATE kantent_owner SET consent_epoch=1 WHERE id='kantent_owner'").run();
  await no(/job_or_epoch_not_found/,'get',owner(),d);
  await no(/job_or_epoch_not_found/,'claim',svc(d,'runner-b'));
  await no(/job_or_epoch_not_found/,'renew',ctx);
  await no(/job_or_epoch_not_found/,'put',ctx,{text:'revoked',sha256:hash('revoked')});
  await no(/job_or_epoch_not_found/,'checkpoint',ctx,{stage:'source-verified',artifacts:source});
  assert.equal((await bucket.list()).objects.length,count);
  await no(/job_or_epoch_not_found/,'prepare',owner(1),req());
  const next=await ok('prepare',owner(1),req('b'));
  assert.notEqual(next.digest,d);assert.equal(next.epoch,1);
  assert.equal((await db.prepare('SELECT count(*) n FROM cloud_verified_preview_jobs').first()).n,2);
});
test('D1 immutable identity/receipt triggers and bounded resume retry budget; V1 schema stays unchanged',async t=>{
  const {db,ok,no}=await init(t);const row=await ok('prepare',owner(),req()),d=row.digest;
  await assert.rejects(db.prepare("UPDATE cloud_verified_preview_jobs SET epoch=1 WHERE digest=?").bind(d).run(),/verified_identity_immutable/);
  const first=await ok('claim',svc(d));const ctx=svc(d,'runner-a',first.fence);
  await assert.rejects(db.prepare("UPDATE cloud_verified_preview_jobs SET checkpoints_json='[{\"proof\":\"simulated\"}]' WHERE digest=?").bind(d).run(),/verified_checkpoint_immutable/);
  await ok('pause',owner(),d);await ok('resume',owner(),d);
  await ok('claim',svc(d,'runner-b'));await ok('pause',owner(),d);await ok('resume',owner(),d);
  const third=await ok('claim',svc(d,'runner-c'));assert.equal(third.attempts,3);
  await ok('pause',owner(),d);assert.equal((await ok('resume',owner(),d)).status,'blocked');
  await no(/not_claimable/,'claim',svc(d,'runner-d'));
  await no(/stale_runner_lease/,'renew',ctx);
  assert.equal((await db.prepare("SELECT count(*) n FROM cloud_review_jobs").first()).n,0);
});

test('elapsed real lease cannot commit even with stale observed_ms, and raw prepopulated insert is rejected',async t=>{
  const {db,bucket,ok,no}=await init(t);
  const r=await ok('prepare',owner(),req()),d=r.digest;
  await assert.rejects(db.prepare("INSERT INTO cloud_verified_preview_jobs(owner,epoch,digest,request_json,status,runner_id,fence,attempts,lease_until_ms,observed_ms) VALUES('kantent_owner',0,?,?, 'running','runner-a',1,1,100,0)").bind('e'.repeat(64),JSON.stringify(req())).run(),/verified_initial_state_invalid/);
  const first=await ok('claim',svc(d),undefined,70),ctx=svc(d,'runner-a',first.fence);
  const raw=await db.prepare('SELECT observed_ms,lease_until_ms FROM cloud_verified_preview_jobs WHERE digest=?').bind(d).first();
  assert.ok(raw.lease_until_ms>raw.observed_ms);
  await new Promise(resolve=>setTimeout(resolve,120));
  const fake=JSON.stringify([{proof:'r2-bytes-verified-v2',stage:'source-verified',epoch:0,fence:first.fence,
    runnerId:'runner-a',manifestSha256:'f'.repeat(64),manifestBytes:100}]);
  // Direct local test SQL uses the old high-water from claim. Trigger must
  // independently consult actual database clock, not a caller timestamp.
  await assert.rejects(db.prepare('UPDATE cloud_verified_preview_jobs SET checkpoints_json=? WHERE digest=?').bind(fake,d).run(),/verified_checkpoint_immutable/);
  await no(/stale_runner_lease/,'renew',ctx,undefined,10000);
  await no(/stale_runner_lease/,'put',ctx,{text:'expired',sha256:hash('expired')});
  assert.equal((await bucket.list()).objects.length,0);
  const newClaim=await ok('claim',svc(d,'runner-b'));
  assert.ok(newClaim.fence>first.fence);assert.equal(newClaim.attempts,2);
});
