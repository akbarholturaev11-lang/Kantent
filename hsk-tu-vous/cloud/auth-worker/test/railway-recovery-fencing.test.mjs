import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { PrivateCurrentController } from '../../private-executor/current-controller.mjs';
import { createCanonicalD1Store } from '../../private-executor/canonical-d1-store.mjs';
import { createCurrentHandler } from '../../private-executor/current-service.mjs';
import { createRailwayRunner } from '../../private-executor/railway-serve.mjs';
import { createPreviewServer } from '../../private-executor/serve.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ORIGIN = 'https://synthetic-recovery.up.railway.app';
const KEY = 'd'.repeat(64);
const config = {
  KANTENT_RAILWAY_RUNNER_ORIGIN: ORIGIN,
  KANTENT_RAILWAY_RUNNER_SHARED_KEY: KEY,
  KANTENT_RAILWAY_DAILY_START_LIMIT: '5',
};
const ownerId = 'kantent_owner';
const resource = 'https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const revision = 'a'.repeat(64);

function storageFixture() {
  const map = new Map();
  return {
    map,
    async get(k) { return map.get(k); },
    async put(k, v) { map.set(k, structuredClone(v)); },
    async delete(k) { map.delete(k); },
    async setAlarm() {},
    async transaction(fn) { return fn(this); },
  };
}

async function dbFixture(t) {
  const mf = new Miniflare({
    workers: [{
      config: {
        name: 'recovery-fencing-local',
        compatibilityDate: '2026-12-17',
        manifest: {
          mainModule: 'worker.mjs',
          modulesRoot: process.cwd(),
          modules: { 'worker.mjs': { type: 'esm', contents: 'export default {fetch(){return new Response("ok")}}' } },
        },
        env: { JOBS: { type: 'd1', id: 'recovery-fencing-local' }, ARTIFACTS: { type: 'r2' } },
      },
    }],
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('JOBS');
  const bucket = await mf.getR2Bucket('ARTIFACTS');
  for (const f of [
    '0002_cloud_owner_auth.sql',
    '0005_cloud_reference_preview.sql',
    '0006_cloud_canonical_snapshots.sql',
    '0007_cloud_owner_exact_approvals.sql',
    '0008_exact_candidate_consumption.sql',
  ]) {
    const sql = (await fs.readFile(path.join(root, 'cloud/migrations', f), 'utf8')).replace(/^--.*$/gm, '');
    for (const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter((s) => s.trim())) {
      await db.prepare(stmt).run();
    }
  }
  const expiry = Date.now() + 600000;
  await db.prepare('INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)').bind(ownerId, 'cred', 'pub').run();
  await db.prepare('INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)')
    .bind('grant-1', ownerId, 'client-1', 'https://client.example.test/cb', resource, '["kantent.read","kantent.manage"]', Date.now(), expiry, Date.now()).run();
  const owner = { verifiedOwner: true, ownerId, epoch: 1, oauth: { grantId: 'grant-1', clientId: 'client-1', resource, expiresMs: expiry, deadlineMs: expiry, scopes: ['kantent.read', 'kantent.manage'] } };
  const actor = { verified: true, ownerId, epoch: 1, grantId: 'grant-1', clientId: 'client-1', resource, tokenExpiryMs: expiry, deadlineMs: expiry, scopes: owner.oauth.scopes };
  return { db, bucket, owner, actor };
}

test('Task 3.5 local synthetic recovery: duplicate submit, competing queue, mid-run kill, stale fence rejection, single final commit', async (t) => {
  const { db, bucket, owner, actor } = await dbFixture(t);
  const store = createCanonicalD1Store({ db, bucket, actor, scope: 'kantent.manage', sourceRevision: revision });
  const source = await store.seed({ version: 1, ownerId, sourceRevision: revision, entries: [] });
  const local = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'kantent-recovery-35-')));
  t.after(() => fs.rm(local, { recursive: true, force: true, maxRetries: 4 }));

  let starts = 0;
  let stops = 0;
  let killActiveChild = null;
  const launch = async ({ dir }) => {
    starts += 1;
    const child = createPreviewServer({
      scratch: dir,
      currentHandler: createCurrentHandler({
        root: dir,
        release: async () => ({ sourceRevision: revision, releaseCommit: 'a'.repeat(40), root, runtime: {} }),
      }),
    });
    child.listen(0, '127.0.0.1');
    await once(child, 'listening');
    let closed = false;
    const stop = async () => {
      if (closed) return;
      closed = true;
      stops += 1;
      child.closeAllConnections();
      await new Promise((r) => child.close(r));
    };
    killActiveChild = stop;
    return { port: child.address().port, running: () => child.listening, stop };
  };

  const gateway = createRailwayRunner({ key: KEY, launch, root: local });
  gateway.server.listen(0, '127.0.0.1');
  await once(gateway.server, 'listening');
  t.after(async () => {
    await gateway.stop();
    gateway.server.closeAllConnections();
    await new Promise((r) => gateway.server.close(r));
  });

  const loopback = 'http://127.0.0.1:' + gateway.server.address().port;
  const runnerFetch = (raw, init) => {
    const u = new URL(raw);
    assert.equal(u.origin, ORIGIN);
    return fetch(loopback + u.pathname + u.search, init);
  };
  const storage = storageFixture();
  const ctx = { storage };
  const env = { ...config, KANTENT_CURRENT_STAGE: '1', KANTENT_CURRENT_RELEASE_SHA256: revision, JOBS: db, ARTIFACTS: bucket, PRIVATE_PREVIEW_STAGE: {} };
  const make = () => new PrivateCurrentController(ctx, env, { runnerFetch });

  const reqA = { name: 'update_production_plan', args: { date: '2026-12-28', language: 'ru', title: 'Task 3.5 Recovery Draft' }, expectedSourceDigest: source };
  const reqCompeting = { name: 'update_production_plan', args: { date: '2026-12-29', language: 'ru', title: 'Competing Job' }, expectedSourceDigest: source };

  // 1. Enqueue job A
  let c = make();
  const q1 = await c.enqueue(owner, reqA);
  assert.equal(q1.state, 'queued');

  // 2. Identical duplicate submission joins the exact running job (no second job!)
  const dup = await c.enqueue(owner, reqA);
  assert.equal(dup.state, 'running');
  assert.equal(dup.jobDigest, q1.jobDigest);

  // 3. Competing distinct request is blocked by single-lane fencing!
  const comp = await c.enqueue(owner, reqCompeting);
  assert.equal(comp.state, 'blocked');
  assert.equal(comp.reason, 'current_lane_busy');

  // 4. Tick starts worker #1, then kill worker #1 mid-flight!
  await c.tick();
  assert.equal(starts, 1);
  await killActiveChild();

  // 5. Cold controller instance resumes on worker #2 with new fence and commits exactly once
  c = make();
  for (let i = 0; i < 200 && (await c.active()); i++) {
    await c.tick();
    await new Promise((r) => setTimeout(r, 30));
  }
  assert.equal(await c.active(), undefined);
  const done = await c.status(owner, q1.jobDigest, 'kantent.manage');
  assert.equal(done.state, 'committed', JSON.stringify(done));
  assert.equal(done.value.episode.title, 'Task 3.5 Recovery Draft');

  // 6. Verify exactly ONE committed job, clean stop on both workers, replay after commit returns same receipt without a 3rd start!
  assert.equal(starts, 2);
  assert.equal(stops, 2);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM kantent_canonical_jobs').first()).n, 1);
  const replay = await make().enqueue(owner, reqA);
  assert.equal(replay.state, 'blocked'); // snapshot moved forward!
  assert.equal(replay.reason, 'source_snapshot_changed');
  assert.equal(starts, 2);
});
