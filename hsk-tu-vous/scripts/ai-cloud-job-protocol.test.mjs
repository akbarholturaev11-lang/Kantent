import test from 'node:test';
import assert from 'node:assert/strict';
import { validateJobRequest, canonicalJobDigest, MockCloudJobStore } from './cloud-job-protocol.mjs';

const h = c => c.repeat(64);
const recipe = () => ({
  version: 1, operation: 'prepare-review', project: 'kantent', episodeId: 'lesson-01',
  locale: 'uz', sourceCommit: 'a'.repeat(40), sourceTree: 'b'.repeat(40),
  pipelineVersion: h('c'),
  inputs: { sourceSha256: h('d'), voiceSha256: h('e'), profileSha256: h('f'),
    cueSha256: h('1'), assetsSha256: h('2') }, approvalScope: 'review-only',
});
const receipt = (stage, c = '3') => ({ stage, manifestSha256: h(c) });
const setup = async () => {
  let now = 100;
  const store = new MockCloudJobStore({clock: () => now});
  const job = await store.prepare('ownerA', recipe());
  return { store, id: job.digest, setNow: n => { now = n; } };
};

test('canonical digest is key-order independent, fixed width', async () => {
  const r = recipe();
  const reverse = Object.fromEntries(Object.entries(r).reverse());
  reverse.inputs = Object.fromEntries(Object.entries(r.inputs).reverse());
  assert.match(await canonicalJobDigest(r), /^[a-f0-9]{64}$/);
  assert.equal(await canonicalJobDigest(r), await canonicalJobDigest(reverse));
});
test('every material field changes digest', async () => {
  const base = await canonicalJobDigest(recipe());
  for (const [k, v] of Object.entries({ episodeId: 'lesson-02', locale: 'ru',
    sourceCommit: 'd'.repeat(40), sourceTree: 'd'.repeat(40), pipelineVersion: h('d') })) {
    assert.notEqual(await canonicalJobDigest({...recipe(), [k]: v}), base, k);
  }
  for (const k of Object.keys(recipe().inputs)) {
    const r = recipe(); r.inputs[k] = h('9');
    assert.notEqual(await canonicalJobDigest(r), base, k);
  }
});
for (const [label, mutated] of Object.entries({
  'unknown version': {...recipe(), version: 2},
  'publish': {...recipe(), operation: 'publish'},
  'shell': {...recipe(), operation: 'exec'},
  'provider': {...recipe(), operation: 'generate-voice'},
  'approval escalation': {...recipe(), approvalScope: 'publish-approved'},
  'command field': {...recipe(), command: 'touch /tmp/foo'},
  'credentials field': {...recipe(), credentials: {token: 'fake'}},
  'network url field': {...recipe(), url: 'https://example.invalid'},
  'caller owner field': {...recipe(), owner: 'ownerB'},
  'other project': {...recipe(), project: 'shop'},
  'all locales': {...recipe(), locale: 'all'},
  'path traversal': {...recipe(), episodeId: '../secret'},
  'oversize episode': {...recipe(), episodeId: 'a'.repeat(121)},
  'trailing newline episode': {...recipe(), episodeId: 'lesson-01\n'},
  'trailing newline hash': {...recipe(), sourceCommit: 'a'.repeat(40) + '\n'},
  'bad hash': {...recipe(), sourceCommit: 'main'},
  'unknown nested field': {...recipe(), inputs: {...recipe().inputs, path: '/tmp/private'}},
  'bad nested hash': {...recipe(), inputs: {...recipe().inputs, voiceSha256: 'missing'}},
  'array payload': [],
  'prototype pollution JSON': JSON.parse(JSON.stringify(recipe()).replace(/}$/, ',"__proto__":{"polluted":true}}')),
})) {
  test('rejects ' + label, () => assert.throws(() => validateJobRequest(mutated)));
}
test('rejects accessor without invoking it', () => {
  const r = recipe(); let called = false;
  Object.defineProperty(r, 'episodeId', {get: () => { called = true; return 'lesson-01'; }, enumerable: true});
  assert.throws(() => validateJobRequest(r), /invalid_field/);
  assert.equal(called, false);
});
test('duplicate concurrent prepares reuse exactly one job; mutable result cannot mutate store', async () => {
  const store = new MockCloudJobStore();
  const rs = await Promise.all(Array.from({length: 20}, () => store.prepare('ownerA', recipe())));
  assert.equal(new Set(rs.map(r => r.digest)).size, 1);
  rs[0].request.episodeId = 'hijacked';
  const id = rs[0].digest;
  assert.equal(store.get('ownerA', id).request.episodeId, 'lesson-01');
  const first = store.claim('ownerA', id, 1000);
  assert.throws(() => store.claim('ownerA', id, 1000), /not_claimable/);
  assert.equal((await store.prepare('ownerA', recipe())).fence, first.fence);
});
test('owner partition and invalid context', async () => {
  const {store, id} = await setup();
  assert.throws(() => store.get('ownerB', id), /not_found/);
  assert.throws(() => store.cancel('ownerB', id), /not_found/);
  await assert.rejects(store.prepare('owner:A', recipe()), /invalid_value/);
  await store.prepare('ownerB', recipe());
  assert.equal(store.claim('ownerB', id, 30).status, 'running');
  assert.equal(store.get('ownerA', id).status, 'queued');
});
test('ordered checkpoint, replay, conflict and no arbitrary stage', async () => {
  const {store, id} = await setup();
  const row = store.claim('ownerA', id, 1000);
  assert.throws(() => store.checkpoint('ownerA', id, row.fence, receipt('preview-verified')), /stage_out_of_order/);
  assert.throws(() => store.checkpoint('ownerA', id, row.fence, receipt('published')), /invalid_stage/);
  const r = receipt('source-verified');
  const one = store.checkpoint('ownerA', id, row.fence, r);
  assert.deepEqual(store.checkpoint('ownerA', id, row.fence, r), one);
  assert.throws(() => store.checkpoint('ownerA', id, row.fence, receipt('source-verified', '4')), /checkpoint_conflict/);
  store.checkpoint('ownerA', id, row.fence, receipt('checkpoint-verified'));
  const done = store.checkpoint('ownerA', id, row.fence, receipt('preview-verified'));
  assert.equal(done.status, 'review-ready');
  assert.equal(done.checkpoints.length, 3);
  assert.throws(() => store.claim('ownerA', id, 100), /not_claimable/);
  assert.throws(() => store.cancel('ownerA', id), /invalid_transition/);
  assert.equal((await store.prepare('ownerA', recipe())).status, 'review-ready');
});
test('expiry reclaim uses fresh fence and preserves checkpoint', async () => {
  const {store, id, setNow} = await setup();
  const first = store.claim('ownerA', id, 10);
  store.checkpoint('ownerA', id, first.fence, receipt('source-verified'));
  setNow(110);
  assert.throws(() => store.checkpoint('ownerA', id, first.fence, receipt('checkpoint-verified')), /stale_lease/);
  const second = store.claim('ownerA', id, 10);
  assert.ok(second.fence > first.fence);
  assert.equal(second.checkpoints.length, 1);
  assert.throws(() => store.checkpoint('ownerA', id, first.fence, receipt('checkpoint-verified')), /stale_lease/);
  store.checkpoint('ownerA', id, second.fence, receipt('checkpoint-verified'));
});
test('pause/resume fence and cancel terminal, idempotent repeats', async () => {
  const {store, id} = await setup();
  const first = store.claim('ownerA', id, 100);
  store.checkpoint('ownerA', id, first.fence, receipt('source-verified'));
  const paused = store.pause('ownerA', id);
  assert.deepEqual(store.pause('ownerA', id), paused);
  assert.throws(() => store.checkpoint('ownerA', id, first.fence, receipt('checkpoint-verified')), /stale_lease/);
  assert.equal(store.resume('ownerA', id).status, 'queued');
  assert.equal(store.resume('ownerA', id).status, 'queued');
  const second = store.claim('ownerA', id, 100);
  assert.equal(second.checkpoints.length, 1);
  const cancelled = store.cancel('ownerA', id);
  assert.deepEqual(store.cancel('ownerA', id), cancelled);
  assert.throws(() => store.checkpoint('ownerA', id, second.fence, receipt('checkpoint-verified')), /stale_lease/);
  assert.throws(() => store.resume('ownerA', id), /invalid_transition/);
  assert.throws(() => store.claim('ownerA', id, 100), /not_claimable/);
  assert.equal((await store.prepare('ownerA', recipe())).status, 'cancelled');
});
test('bounded lease and retry exhaustion', async () => {
  const {store, id, setNow} = await setup();
  for (const bad of [0, -1, 900001, Infinity, 1.5]) {
    assert.throws(() => store.claim('ownerA', id, bad), /invalid_lease/);
  }
  for (let i = 0; i < 3; i++) {
    setNow(100 + i * 10); assert.equal(store.claim('ownerA', id, 10).attempts, i + 1);
  }
  setNow(130); assert.equal(store.claim('ownerA', id, 10).status, 'blocked');
  assert.throws(() => store.resume('ownerA', id), /invalid_transition/);
  assert.throws(() => store.claim('ownerA', id, 10), /not_claimable/);
});
test('malformed simulated receipt refused', async () => {
  const {store, id} = await setup();
  const row = store.claim('ownerA', id, 100);
  assert.throws(() => store.checkpoint('ownerA', id, row.fence,
    {...receipt('source-verified'), path: '../secret'}), /unexpected_fields/);
  assert.throws(() => store.checkpoint('ownerA', id, row.fence,
    {...receipt('source-verified'), manifestSha256: 'fake'}), /invalid_value/);
  assert.equal(store.get('ownerA', id).checkpoints.length, 0);
});

test('healthy 110-minute simulated render renews bounded lease without extra attempts', async () => {
  const {store, id, setNow} = await setup();
  const minute = 60 * 1000;
  const row = store.claim('ownerA', id, 15 * minute);
  store.checkpoint('ownerA', id, row.fence, receipt('source-verified'));
  for (let min = 10; min <= 110; min += 10) {
    setNow(100 + min * minute);
    const renewal = store.renew('ownerA', id, row.fence, 15 * minute);
    assert.equal(renewal.fence, row.fence);
    assert.equal(renewal.attempts, 1);
    assert.equal(renewal.leaseUntil, 100 + (min + 15) * minute);
    assert.throws(() => store.claim('ownerA', id, minute), /not_claimable/);
  }
  store.checkpoint('ownerA', id, row.fence, receipt('checkpoint-verified'));
  assert.equal(store.checkpoint('ownerA', id, row.fence, receipt('preview-verified')).status, 'review-ready');
  assert.throws(() => store.renew('ownerA', id, row.fence, minute), /stale_lease/);
});
test('expired and replaced workers cannot renew even without replacement', async () => {
  const {store, id, setNow} = await setup();
  const first = store.claim('ownerA', id, 10);
  setNow(110);
  assert.throws(() => store.renew('ownerA', id, first.fence, 10), /stale_lease/);
  const second = store.claim('ownerA', id, 10);
  assert.throws(() => store.renew('ownerA', id, first.fence, 10), /stale_lease/);
  assert.equal(store.renew('ownerA', id, second.fence, 10).attempts, 2);
});
test('paused/cancelled and cross-owner renewals fail; bounds and no shortening', async () => {
  const {store, id, setNow} = await setup();
  const row = store.claim('ownerA', id, 100);
  setNow(110);
  assert.equal(store.renew('ownerA', id, row.fence, 1).leaseUntil, row.leaseUntil);
  for (const bad of [0, -1, 900001, Infinity, 1.5])
    assert.throws(() => store.renew('ownerA', id, row.fence, bad), /invalid_lease/);
  assert.throws(() => store.renew('ownerB', id, row.fence, 100), /not_found/);
  store.pause('ownerA', id);
  assert.throws(() => store.renew('ownerA', id, row.fence, 100), /stale_lease/);
  store.resume('ownerA', id);
  const next = store.claim('ownerA', id, 100);
  assert.equal(next.attempts, 2);
  store.cancel('ownerA', id);
  assert.throws(() => store.renew('ownerA', id, next.fence, 100), /stale_lease/);
});
test('clock regression cannot revive stale lease', async () => {
  const {store, id, setNow} = await setup();
  const row = store.claim('ownerA', id, 10);
  setNow(110);
  assert.throws(() => store.renew('ownerA', id, row.fence, 10), /stale_lease/);
  setNow(109);
  assert.throws(() => store.renew('ownerA', id, row.fence, 10), /clock_regression/);
});
