import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {SqlCloudJobStore} from './cloud-job-store.mjs';
const sql = readFileSync(new URL('../cloud/migrations/0001_cloud_jobs.sql', import.meta.url),'utf8');
const h = c=>c.repeat(64);
const req=()=>({version:1,operation:'prepare-review',project:'kantent',episodeId:'lesson-01',
  locale:'uz',sourceCommit:'a'.repeat(40),sourceTree:'b'.repeat(40),pipelineVersion:h('c'),
  inputs:{sourceSha256:h('d'),voiceSha256:h('e'),profileSha256:h('f'),cueSha256:h('1'),assetsSha256:h('2')},
  approvalScope:'review-only'});
const proof=(stage,c='3')=>({proof:'simulated',stage,manifestSha256:h(c)});
// Actual local SQLite transactions; mimic D1 return envelope only. Not Wrangler,
// Cloudflare, remote concurrency or actual storage proof.
class LocalD1 {
  constructor(db) { this.db=db; this.failAfter=-1; }
  prepare(sqlText) { return {bind:(...args)=>({sqlText,args})}; }
  async batch(stmts) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const results=stmts.map(({sqlText,args},i)=>{
        const rows=this.db.prepare(sqlText).all(...args);
        if (i===this.failAfter) throw Error('injected_batch_failure');
        return {success:true,results:rows};
      });
      this.db.exec('COMMIT'); return results;
    } catch(e) { this.db.exec('ROLLBACK'); throw e; }
  }
}
async function setup(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close()); db.exec(sql);
  const binding=new LocalD1(db), store=new SqlCloudJobStore(binding);
  const {digest:id}=await store.prepare('ownerA',req());
  return {db,binding,store,id};
}
test('SQLite schema, actual database clock, unique duplicate and owner partition',async t=>{
  const {db,store,id}=await setup(t);
  const before=Date.now();
  const rs=await Promise.all(Array.from({length:20},()=>store.prepare('ownerA',req())));
  assert.equal(new Set(rs.map(x=>x.digest)).size,1);
  assert.equal(db.prepare('SELECT count(*) n FROM cloud_review_jobs').get().n,1);
  const [a,b]=await Promise.allSettled([store.claim('ownerA',id,10000),store.claim('ownerA',id,10000)]);
  assert.equal([a,b].filter(x=>x.status==='fulfilled').length,1);
  const row=await store.get('ownerA',id);
  assert.equal(row.attempts,1); assert.equal(row.fence,1);
  assert.ok(row.leaseUntil >= before+10000 && row.leaseUntil <= Date.now()+10000);
  assert.equal(row.receiptMode,'simulated');
  await assert.rejects(store.get('ownerB',id),/not_found/);
  await store.prepare('ownerB',req());
  assert.equal((await store.get('ownerB',id)).status,'queued');
});
test('strict payload and untrusted receipt proof reject before writes',async t=>{
  const {db,store,id}=await setup(t);
  await assert.rejects(store.prepare('ownerA',{...req(),operation:'publish'}),/unsupported_request/);
  await assert.rejects(store.prepare('ownerA',{...req(),command:'shell'}),/unexpected_fields/);
  const row=await store.claim('ownerA',id,10000);
  await assert.rejects(store.checkpoint('ownerA',id,row.fence,{...proof('source-verified'),proof:'real'}),/invalid_receipt/);
  await assert.rejects(store.checkpoint('ownerA',id,row.fence,{...proof('source-verified'),url:'https://invalid'}),/invalid_receipt/);
  assert.equal((await store.get('ownerA',id)).checkpoints.length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM cloud_review_jobs').get().n,1);
});
test('ordered checkpoint, conflict, repeat and final read-only replay',async t=>{
  const {db,store,id}=await setup(t);
  const f=(await store.claim('ownerA',id,10000)).fence;
  await assert.rejects(store.checkpoint('ownerA',id,f,proof('preview-verified')),/stale_or_out_of_order/);
  const one=await store.checkpoint('ownerA',id,f,proof('source-verified'));
  assert.deepEqual(await store.checkpoint('ownerA',id,f,proof('source-verified')),one);
  await assert.rejects(store.checkpoint('ownerA',id,f,proof('source-verified','4')),/checkpoint_conflict/);
  await store.checkpoint('ownerA',id,f,proof('checkpoint-verified'));
  const done=await store.checkpoint('ownerA',id,f,proof('preview-verified'));
  assert.equal(done.status,'review-ready');
  assert.equal(done.checkpoints.length,3);
  assert.deepEqual(await store.checkpoint('ownerA',id,f,proof('preview-verified')),
    {receiptMode:'simulated',digest:id,status:'review-ready',terminalReplay:true});
  await assert.rejects(store.checkpoint('ownerA',id,f+1,proof('preview-verified')),/stale_or_out_of_order/);
  await assert.rejects(store.checkpoint('ownerA',id,f,proof('source-verified')),/stale_or_out_of_order/);
  await assert.rejects(store.checkpoint('ownerA',id,f,proof('preview-verified','4')),/stale_or_out_of_order/);
  await assert.rejects(store.renew('ownerA',id,f,100),/stale_lease/);
  assert.throws(()=>db.exec("UPDATE cloud_review_jobs SET checkpoints_json='[]'"),/checkpoint_immutable/);
  assert.throws(()=>db.exec("UPDATE cloud_review_jobs SET request_json='{}'"),/identity_immutable/);
});
test('heartbeat bounds, actual expiry, reclaim fence and resume prior checkpoint',async t=>{
  const {db,store,id}=await setup(t);
  const first=await store.claim('ownerA',id,10000);
  await store.checkpoint('ownerA',id,first.fence,proof('source-verified'));
  const renewed=await store.renew('ownerA',id,first.fence,15000);
  assert.equal(renewed.attempts,1);assert.equal(renewed.fence,first.fence);
  assert.ok(renewed.leaseUntil>=first.leaseUntil);
  await assert.rejects(store.renew('ownerA',id,first.fence,900001),/invalid_lease/);
  // Test fixture only: move lease into past, no time provided through adapter.
  db.prepare('UPDATE cloud_review_jobs SET lease_until_ms=?').run(Date.now()-1000);
  await assert.rejects(store.renew('ownerA',id,first.fence,1000),/stale_lease/);
  await assert.rejects(store.checkpoint('ownerA',id,first.fence,proof('source-verified')),/stale_or_out_of_order/);
  await assert.rejects(store.checkpoint('ownerA',id,first.fence,proof('checkpoint-verified')),/stale_or_out_of_order/);
  const second=await store.claim('ownerA',id,10000);
  assert.ok(second.fence>first.fence); assert.equal(second.attempts,2);
  assert.equal(second.checkpoints.length,1);
  await assert.rejects(store.renew('ownerA',id,first.fence,100),/stale_lease/);
  await assert.rejects(store.checkpoint('ownerA',id,first.fence,proof('source-verified')),/stale_or_out_of_order/);
  assert.equal((await store.checkpoint('ownerA',id,second.fence,proof('source-verified'))).fence,second.fence);
  await store.checkpoint('ownerA',id,second.fence,proof('checkpoint-verified'));
});
test('persisted high-water clock prevents revival when DB clock regresses',async t=>{
  const {db,store,id}=await setup(t);
  const row=await store.claim('ownerA',id,10000);
  // Simulate prior authoritative higher timestamp persisted before restart.
  db.prepare('UPDATE cloud_review_jobs SET observed_ms=?').run(row.leaseUntil+1);
  await assert.rejects(store.renew('ownerA',id,row.fence,10000),/stale_lease/);
  const fresh=await store.claim('ownerA',id,10000);
  assert.ok(fresh.fence>row.fence);
});
test('pause/resume/cancel invalidate worker; retries bounded across resumed claims',async t=>{
  const {store,id}=await setup(t);
  const f=(await store.claim('ownerA',id,10000)).fence;
  await store.checkpoint('ownerA',id,f,proof('source-verified'));
  const p=await store.pause('ownerA',id);assert.deepEqual(await store.pause('ownerA',id),p);
  await assert.rejects(store.renew('ownerA',id,f,1000),/stale_lease/);
  await assert.rejects(store.checkpoint('ownerA',id,f,proof('source-verified')),/stale_or_out_of_order/);
  const q=await store.resume('ownerA',id);assert.deepEqual(await store.resume('ownerA',id),q);
  const second=await store.claim('ownerA',id,10000);
  assert.equal(second.attempts,2);assert.equal(second.checkpoints.length,1);
  await store.pause('ownerA',id);await store.resume('ownerA',id);
  const third=await store.claim('ownerA',id,10000);assert.equal(third.attempts,3);
  await store.pause('ownerA',id);assert.equal((await store.resume('ownerA',id)).status,'blocked');
  await assert.rejects(store.claim('ownerA',id,10000),/not_claimable/);
  const c=await store.cancel('ownerA',id);assert.deepEqual(await store.cancel('ownerA',id),c);
  await assert.rejects(store.checkpoint('ownerA',id,third.fence,proof('source-verified')),/stale_or_out_of_order/);
  await assert.rejects(store.resume('ownerA',id),/invalid_transition/);
});
test('injected post-CAS failure rolls back whole SQLite transaction',async t=>{
  const {binding,store,id}=await setup(t);
  const initial=await store.get('ownerA',id);
  binding.failAfter=1;
  await assert.rejects(store.claim('ownerA',id,10000),/injected_batch_failure/);
  binding.failAfter=-1;
  assert.deepEqual(await store.get('ownerA',id),initial);
  const active=await store.claim('ownerA',id,10000);
  binding.failAfter=1;
  await assert.rejects(store.checkpoint('ownerA',id,active.fence,proof('source-verified')),/injected_batch_failure/);
  binding.failAfter=-1;
  assert.deepEqual(await store.get('ownerA',id),active);
  assert.equal((await store.checkpoint('ownerA',id,active.fence,proof('source-verified'))).checkpoints.length,1);
});

test('three expired claims exhaust retry budget and reject later claim',async t=>{
  const {db,store,id}=await setup(t);
  for(let i=1;i<=3;i++){
    assert.equal((await store.claim('ownerA',id,10000)).attempts,i);
    db.prepare('UPDATE cloud_review_jobs SET lease_until_ms=?').run(Date.now()-1000);
  }
  const blocked=await store.claim('ownerA',id,10000);
  assert.equal(blocked.status,'blocked');assert.equal(blocked.attempts,3);
  assert.equal(blocked.leaseUntil,0);
  await assert.rejects(store.claim('ownerA',id,10000),/not_claimable/);
});
test('database trigger rejects directly inserted non-simulated or malformed checkpoint',async t=>{
  const {db,store,id}=await setup(t);
  const row=await store.claim('ownerA',id,10000);
  for(const bad of [{...proof('source-verified'),proof:'real'}, {...proof('source-verified'),manifestSha256:'bad'},proof('preview-verified')]){
    assert.throws(()=>db.prepare('UPDATE cloud_review_jobs SET checkpoints_json=?').run(JSON.stringify([bad])),/checkpoint_immutable/);
  }
  assert.deepEqual(await store.get('ownerA',id),row);
});
