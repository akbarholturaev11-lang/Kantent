import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyTransportFailure, reconcileStartAttempt } from './runner-diagnostics.mjs';
import { createPrivateRunnerTransport } from './runner-transport.mjs';

const ORIGIN = 'https://synthetic-only.up.railway.app';
const KEY = 'e'.repeat(64);
const BASE_ENV = {
  KANTENT_RAILWAY_RUNNER_ORIGIN: ORIGIN,
  KANTENT_RAILWAY_RUNNER_SHARED_KEY: KEY,
  KANTENT_RAILWAY_DAILY_START_LIMIT: '3',
  KANTENT_RAILWAY_CONTROL_TIMEOUT_MS: '15000',
};

function storageFixture() {
  const map = new Map();
  return {
    map,
    async get(k) { return map.get(k); },
    async put(k, v) { map.set(k, structuredClone(v)); },
    async delete(k) { map.delete(k); },
    async transaction(fn) { return fn(this); },
  };
}

test('classifyTransportFailure separates dns, tls, connect, timeout, wake_timeout, http status and redacts secrets', () => {
  const secretOrigin = 'https://secret-host.up.railway.app/?token=Bearer%20supersecret12345678901234567890';
  const cases = [
    [{ op: 'start', error: Object.assign(Error(`getaddrinfo ENOTFOUND ${secretOrigin}`), { code: 'ENOTFOUND' }) }, 'dns', 'dns', false],
    [{ op: 'start', error: Object.assign(Error(`TLS cert error for ${secretOrigin}`), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' }) }, 'tls', 'tls', false],
    [{ op: 'start', error: Object.assign(Error(`connect ECONNREFUSED ${secretOrigin}`), { code: 'ECONNREFUSED' }) }, 'connect', 'connect', false],
    [{ op: 'start', error: Object.assign(Error(`timeout on ${secretOrigin}`), { name: 'TimeoutError' }), wakeExpected: true }, 'service_wake', 'wake_timeout', true],
    [{ op: 'status', error: Object.assign(Error(`timeout on ${secretOrigin}`), { name: 'TimeoutError' }), wakeExpected: false }, 'connect_or_response', 'timeout', true],
    [{ op: 'start', httpStatus: 401 }, 'http_response', 'signature_rejected', false],
    [{ op: 'start', httpStatus: 409 }, 'http_response', 'lease_conflict', false],
    [{ op: 'start', httpStatus: 502 }, 'http_response', 'upstream_error', true],
    [{ op: 'fetch', redirected: true, httpStatus: 302 }, 'http_response', 'redirect_refused', false],
  ];
  for (const [input, phase, kind, uncertain] of cases) {
    const out = classifyTransportFailure({ ...input, elapsedMs: 123.7, now: 1798466311893 });
    assert.equal(out.phase, phase);
    assert.equal(out.kind, kind);
    assert.equal(out.uncertain, uncertain);
    assert.equal(out.elapsedMs, 124);
    const serialized = JSON.stringify(out);
    assert.doesNotMatch(serialized, /secret-host|supersecret|Bearer|up\.railway\.app/);
  }
});

test('reconcileStartAttempt never treats a stopped URLError start with renderRequested=false as render evidence', () => {
  // Exact 2026-12-28 saved state shape: URLError at start, 66.44s, exactStop=true, renderRequested=false.
  const saved = {
    stage: 'failed',
    variant: 'historical-on',
    renderRequested: false,
    at: 'start',
    reason: 'URLError',
    exactStop: true,
    elapsedSeconds: 66.44,
  };
  const stopped = reconcileStartAttempt({ savedState: saved, statusRunning: false, stopConfirmed: true, leasePresent: false });
  assert.equal(stopped.state, 'reconciled-stopped-no-render');
  assert.equal(stopped.renderEvidenceValid, false);
  assert.equal(stopped.mayRetryStart, false);

  const active = reconcileStartAttempt({ savedState: saved, statusRunning: true, stopConfirmed: false, leasePresent: true });
  assert.equal(active.state, 'active-on-runner');
  assert.equal(active.renderEvidenceValid, false);

  const unreachable = reconcileStartAttempt({ savedState: saved, statusRunning: null, stopConfirmed: false, leasePresent: true });
  assert.equal(unreachable.state, 'awaiting-reconciliation');
  assert.equal(unreachable.mayRetryStart, false);

  const afterRender = reconcileStartAttempt({ savedState: { ...saved, renderRequested: true }, statusRunning: false, stopConfirmed: true });
  assert.equal(afterRender.state, 'render-already-requested');
  assert.equal(afterRender.renderEvidenceValid, false);
});

test('runner transport records redacted diagnostics and reconciles an uncertain start without sending a second start', async () => {
  let now = Date.parse('2026-12-28T13:58:31.893Z');
  const clock = () => now;
  const storage = storageFixture();
  const id = { jobDigest: '9'.repeat(64), epoch: 1, fence: 1798466311893, deadlineMs: now + 550000 };
  const calls = [];

  const fetcher = async (url) => {
    const p = new URL(url).pathname;
    calls.push(p);
    if (p === '/v1/transport/start') {
      now += 15000;
      const err = new Error('The operation was aborted due to timeout at ' + ORIGIN + ' key=' + KEY);
      err.name = 'TimeoutError';
      throw err;
    }
    if (p === '/v1/transport/status') {
      now += 33;
      return Response.json({ running: false, ...id });
    }
    if (p === '/v1/transport/stop') {
      now += 35;
      return new Response(null, { status: 204 });
    }
    throw new Error('unexpected ' + p);
  };

  const tr = createPrivateRunnerTransport({ storage }, BASE_ENV, { fetcher, clock });
  await assert.rejects(() => tr.start(id, {}), (err) => {
    assert.equal(err.message, 'private_railway_transport_unavailable');
    assert.equal(err.transportDiagnostic.op, 'start');
    assert.equal(err.transportDiagnostic.kind, 'wake_timeout');
    assert.equal(err.transportDiagnostic.uncertain, true);
    assert.equal(err.transportDiagnostic.elapsedMs, 15000);
    assert.doesNotMatch(JSON.stringify(err.transportDiagnostic), new RegExp(KEY + '|synthetic-only'));
    return true;
  });

  // Reconcile checks status + exact stop without issuing a duplicate /start!
  const rec = await tr.reconcileUncertainStart(id, { stopIfNeeded: true });
  assert.equal(rec.state, 'reconciled-stopped-no-render');
  assert.equal(rec.renderEvidenceValid, false);
  assert.deepEqual(calls, ['/v1/transport/start', '/v1/transport/status', '/v1/transport/stop']);
  assert.equal(storage.map.get('kantentExternalRunnerLeaseV1'), undefined);
  assert.equal(tr.lastDiagnostic().op, 'start');
});
