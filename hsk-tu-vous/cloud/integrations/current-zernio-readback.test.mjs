import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';
import {verifiedSnapshotWeb} from '../private-executor/canonical-snapshot-contract.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {prepareCurrentZernioReadback,executeCurrentZernioReadback} from './current-zernio-readback.mjs';
import {zernioFixture as fixture,callCanonical} from './current-zernio-fixture.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),ownerId='kantent_owner',epoch=1,sourceRevision=sha('release'),postId='1'.repeat(24);
test('Worker exact synthetic GET, native real original stdio scheduled→published, no caller or provider-create authority',async t=>{
 const f=await fixture(t),o=f.options;const before=await fs.readFile(path.join(f.folder,'publications.json'),'utf8');let nativeCalls=0;
 await assert.rejects(()=>prepareCurrentZernioReadback({...o,guard:async()=>false}),/denied/);
 await assert.rejects(()=>prepareCurrentZernioReadback({...o,destinationsSha256:sha('wrong')}),/denied/);
 await assert.rejects(()=>prepareCurrentZernioReadback({...o,job:{...o.job,epoch:2}}),/denied/);
 await assert.rejects(()=>prepareCurrentZernioReadback({...o,job:{...o.job,args:{...o.job.args,platforms:[{...f.old,postId:'3'.repeat(24)}]}}}),/denied/);
 assert.equal(f.calls.length,0);
 const envelope=await prepareCurrentZernioReadback(o);assert.equal(envelope.verifiedArgs.platforms[0].status,'published');assert.equal(envelope.verifiedArgs.platforms[0].publishedAt,f.publishedAt);assert.equal(f.calls.length,1);
 assert.equal(await fs.readFile(path.join(f.folder,'publications.json'),'utf8'),before);
 const execute={...o,envelope,callCanonical:async(name,args)=>{nativeCalls++;return callCanonical(f.w,name,args)}};
 await assert.rejects(()=>executeCurrentZernioReadback({...execute,guard:async()=>false}),/denied/);
 await assert.rejects(()=>executeCurrentZernioReadback({...execute,envelope:{...envelope,digest:sha('tamper')}}),/denied/);assert.equal(nativeCalls,0);
 const r=await executeCurrentZernioReadback(execute);assert.equal(nativeCalls,1);assert.equal(r.value.publicationDispatched,false);
 const changed=JSON.parse(await fs.readFile(path.join(f.folder,'publications.json'),'utf8'));assert.equal(changed.records[0].platforms[0].status,'published');
 assert.equal(changed.records[0].platforms[0].postId,postId);assert.equal(changed.records[0].platforms[0].platformPostId,'native-fixture');assert.equal(changed.records[0].platforms[0].resultVerifiedBy,'Zernio GET /v1/posts/{id}');
 assert.equal(r.allowedEffects.length,4);assert(!r.allowedEffects.some(x=>x.endsWith('approval.json')));assert.equal(r.value.reconciliationRequired,!!r.value.ledger?.needsReconciliation);
});

test('trusted current-job digest cannot make a forged post ID or missing prior receipt into authorization',async t=>{
 const f=await fixture(t),base=f.options;
 const rebind=async({args=base.job.args,manifest=base.manifest}={})=>{
  const snapshotDigest=(await verifiedSnapshotWeb(manifest)).digest,name=base.job.name,toolDigest=await lifecycleDigest({name,ownerId,payload:args}),digest=sha(JSON.stringify({toolDigest,snapshotDigest,sourceRevision,epoch})),job={...base.job,args,snapshotDigest,digest};
  return {...base,job,manifest,guard:async a=>a.scope==='kantent.manage'&&a.jobDigest===digest&&a.snapshotDigest===snapshotDigest&&a.fence===1&&a.ownerId===ownerId&&a.epoch===epoch}
 };
 await assert.rejects(()=>rebind({args:{...base.job.args,platforms:[{...f.old,postId:'3'.repeat(24)}]}}).then(prepareCurrentZernioReadback),/denied/);
 await assert.rejects(()=>rebind({manifest:{...base.manifest,entries:base.manifest.entries.filter(e=>!e.path.endsWith('/publications.json'))}}).then(prepareCurrentZernioReadback),/denied/);
 await assert.rejects(()=>rebind({manifest:{...base.manifest,entries:base.manifest.entries.filter(e=>!e.path.endsWith('/video.mp4'))}}).then(prepareCurrentZernioReadback),/denied/);
 await assert.rejects(()=>prepareCurrentZernioReadback({...base,env:{ZERNIO_RU_API_KEY:'synthetic-first',ZERNIO_API_KEY:'synthetic-conflict'}}),/unverified/);
 assert.equal(f.calls.length,0);
});
