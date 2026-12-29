import {recommendSkills} from './skill-router.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {CAPABILITIES,canonicalMcpNames,capabilityByName,describeLifecycle,dispatchLifecycle,lifecycleDigest} from './cloud-lifecycle-registry.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=fs.readFileSync(path.join(root,'scripts/mcp-server.mjs'),'utf8');
test('every registered canonical local MCP tool is represented, including future additions',()=>{
  const actual=[...source.matchAll(/(?:server\.)?registerTool\(\s*["']([^"']+)["']/g)].map(x=>x[1]);
  assert.equal(new Set(actual).size,actual.length);
  assert.deepEqual([...canonicalMcpNames].sort(),actual.sort());
  assert.equal(new Set(CAPABILITIES.map(c=>c.name)).size,CAPABILITIES.length);
  for(const c of CAPABILITIES)assert.ok(fs.existsSync(path.resolve(root,c.entrypoint==='videos/'?'../videos':c.entrypoint)),c.name);
});
test('existing montage engine, centralized outcomes, support, publication and recovery contracts stay routed to existing files',()=>{
  assert.equal(capabilityByName('render_video_package').entrypoint,'scripts/render-episode.mjs');
  assert.equal(capabilityByName('render_existing_hyperframes_project').entrypoint,'videos/');
  assert.equal(capabilityByName('render_existing_hyperframes_project').canonical,false);
  assert.equal(capabilityByName('schedule_approved_publication').entrypoint,'scripts/zernio-approved-publish.mjs');
  assert.equal(capabilityByName('record_zernio_publication').entrypoint,'scripts/publication-ledger.mjs');
  assert.equal(capabilityByName('get_product_outcomes').entrypoint,'scripts/ai-outcomes.mjs');
  assert.equal(capabilityByName('ingest_verified_support_feedback').entrypoint,'scripts/ai-support-readback.mjs');
  assert.equal(capabilityByName('recover_existing_job').entrypoint,'scripts/ai-operations.mjs');
  assert.equal(recommendSkills('Edit this HSK lesson video',{existingEngine:'remotion'}).engine,'remotion');
  assert.equal(recommendSkills('Edit this existing standalone premium promo video',{existingEngine:'hyperframes'}).engine,'hyperframes');
  for(const existing of ['hsk-ai-explained','hsk-ai-pro-15s','hsk-ai-voice-promo']){
    const project=JSON.parse(fs.readFileSync(path.join(root,'../videos',existing,'package.json'),'utf8'));
    assert.match(project.scripts.check,/hyperframes@/);
    assert.ok(project.scripts.render);
  }
});
const owner=(scope,ownerId='owner-a')=>({transportVerified:true,ownerId,scopes:[scope]});
const input=(name,payload={})=>({capability:name,payload});
const authority=(name,ownerId,digest)=>({allowed:true,ownerId,digest,capability:name,evidenceId:'verified-policy'});
const goodProbe=async()=>({available:true,evidenceId:'runtime-verified'});
const goodRead={validate:async()=>true,probe:goodProbe,read:async()=>({count:2}),project:async x=>x};
test('discoverable owner scopes do not claim runtime is ready; old review-only OAuth scope cannot invoke lifecycle',async()=>{
  assert.deepEqual(describeLifecycle(owner('jobs.read')),[]);
  const a=owner('kantent.planning.read');
  assert.ok(describeLifecycle(a).every(x=>x.state==='unavailable'));
  const name='get_weekly_content_plan';
  assert.equal(describeLifecycle(a,{adapters:{[name]:goodRead}}).find(x=>x.name===name).state,'requires-runtime-proof');
  assert.equal((await dispatchLifecycle(input(name),{actor:a})).state,'unavailable');
  assert.equal((await dispatchLifecycle(input(name),{actor:owner('jobs.read')})).reason,'scope-denied');
});
test('verified transport, strict scope and canonical schema; never accept request owner or raw injected command',async()=>{
  const name='get_weekly_content_plan',adapters={[name]:goodRead};
  assert.equal((await dispatchLifecycle(input(name),{actor:{ownerId:'owner-a',scopes:['kantent.planning.read']},adapters})).reason,'owner-transport-required');
  assert.equal((await dispatchLifecycle(input(name,{ownerId:'other'}),{actor:owner('kantent.planning.read'),adapters})).reason,'invalid-request');
  assert.equal((await dispatchLifecycle(input(name,{apiKey:'do-not-log'}),{actor:owner('kantent.planning.read'),adapters})).reason,'invalid-payload');
  assert.equal((await dispatchLifecycle(input(name,{nested:{user_id:'private'}}),{actor:owner('kantent.planning.read'),adapters})).reason,'invalid-payload');
  assert.equal((await dispatchLifecycle(input('Bearer '+ 'x'.repeat(120)),{actor:owner('kantent.planning.read'),adapters})).capability,null);
  assert.equal((await dispatchLifecycle(input('ai_control',{source:'media',command:'run this'}),{actor:owner('kantent.recovery.write')})).reason,'owner-command-required');
  assert.equal((await dispatchLifecycle(input(name),{actor:owner('kantent.planning.read'),adapters:{[name]:{...goodRead,validate:async()=>false}}})).reason,'canonical-input-rejected');
});
test('read adapter needs actual proof and safe projection; never emits rejected credentials or private records',async()=>{
  const name='get_weekly_content_plan',actor=owner('kantent.planning.read');
  assert.equal((await dispatchLifecycle(input(name),{actor,adapters:{[name]:{...goodRead,probe:async()=>({available:false})}}})).state,'unavailable');
  const ok=await dispatchLifecycle(input(name),{actor,adapters:{[name]:goodRead}});
  assert.deepEqual(ok.result,{count:2});
  const bad=await dispatchLifecycle(input(name),{actor,adapters:{[name]:{...goodRead,project:async()=>({accessToken:'sensitive',count:1})}}});
  assert.equal(bad.state,'blocked');assert.ok(!JSON.stringify(bad).includes('sensitive'));
  const disguised=await dispatchLifecycle(input(name),{actor,adapters:{[name]:{...goodRead,project:async()=>({description:'Bearer '+'x'.repeat(40)})}}});
  assert.equal(disguised.state,'blocked');assert.ok(!JSON.stringify(disguised).includes('Bearer'));
});
test('write is durable-only, exact digest/owner proof, idempotent receipt and no fallback paid/provider execution',async()=>{
  const name='generate_voice',actor=owner('kantent.voice.write'),payload={episodeId:'lesson-a',locale:'uz'};
  const digest=await lifecycleDigest({name,ownerId:actor.ownerId,payload});
  let queued=0;
  const adapter={validate:async()=>true,probe:goodProbe,enqueue:async x=>{queued++;return{state:queued===1?'queued':'already-queued',ownerId:x.ownerId,digest:x.digest,jobId:'job-a'}}};
  const ctx={actor,adapters:{[name]:adapter}};
  assert.equal((await dispatchLifecycle(input(name,payload),ctx)).reason,'policy-verifier-not-configured');
  assert.equal((await dispatchLifecycle(input(name,payload),{...ctx,verifyGate:async()=>authority(name,'owner-b',digest)})).reason,'policy-proof-not-bound');
  assert.equal(queued,0);
  const ok={...ctx,verifyGate:async x=>authority(x.capability,x.ownerId,x.digest)};
  assert.equal((await dispatchLifecycle(input(name,payload),ok)).state,'queued');
  assert.equal((await dispatchLifecycle(input(name,payload),ok)).state,'already-queued');
  assert.equal(queued,2);
  assert.notEqual(digest,await lifecycleDigest({name,ownerId:'owner-b',payload}));
  assert.notEqual(digest,lifecycleDigest({name,ownerId:actor.ownerId,payload:{...payload,locale:'ru'}}));
  const invalid={...ctx,verifyGate:ok.verifyGate,adapters:{[name]:{...adapter,enqueue:async()=>({state:'queued',jobId:'fake',ownerId:'owner-a',digest:'0'.repeat(64)})}}};
  assert.equal((await dispatchLifecycle(input(name,payload),invalid)).reason,'durable-receipt-not-verified');
});
test('publication and protected approvals require exact gate; no adapter can create a second scheduler on its own',async()=>{
  const name='schedule_approved_publication',actor=owner('kantent.publication.write');
  const payload={approvalSha256:'a'.repeat(64),scheduledFor:'2027-01-04T18:00:00+08:00'};
  let calls=0;const adapter={validate:async()=>true,probe:goodProbe,enqueue:async()=>{calls++;throw Error('should not run')}};
  const r=await dispatchLifecycle(input(name,payload),{actor,adapters:{[name]:adapter},verifyGate:async()=>({allowed:false})});
  assert.equal(r.state,'blocked');assert.equal(calls,0);
  assert.equal(capabilityByName(name).gate,'publication-policy');
  assert.equal(capabilityByName('approve_video_package').gate,'owner-exact-approval');
  assert.equal(capabilityByName('record_zernio_publication').gate,'verified-publication-readback');
});
test('canonical validator cannot mutate payload after digest',async()=>{
  const name='update_production_plan',actor=owner('kantent.script.write');
  let queued=0;const adapter={validate:async p=>{p.episodeId='different';return true},probe:goodProbe,enqueue:async()=>{queued++}};
  const r=await dispatchLifecycle(input(name,{episodeId:'original'}),{actor,adapters:{[name]:adapter}});
  assert.equal(r.reason,'canonical-input-rejected');assert.equal(queued,0);
});
