// Phase 1.1 contract/reference model. No network, filesystem, credentials,
// provider calls, scheduling, real artifact validation or publish capability.
// A future D1 adapter must implement the same operations atomically (CAS).
const VERSION = 1;
const HASH = /^[a-f0-9]{64}$/;
const GIT_HASH = /^[a-f0-9]{40}$/;
const EPISODE = /^[a-z0-9][a-z0-9-]{0,119}$/;
const OWNER = /^[a-zA-Z0-9_-]{1,96}$/;
const LOCALES = new Set(['ru', 'tg', 'uz']);
const STAGES = ['source-verified', 'checkpoint-verified', 'preview-verified'];
const MAX_ATTEMPTS = 3;
const MAX_LEASE_MS = 15 * 60 * 1000;

function fail(code) { throw new Error(code); }
function exact(value, keys) {
  if (!value || typeof value !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail('invalid_object');
  const own = Reflect.ownKeys(value);
  if (own.length !== keys.length || own.some(k => typeof k !== 'string' || !keys.includes(k)))
    fail('unexpected_fields');
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (!d || !Object.hasOwn(d, 'value')) fail('invalid_field');
  }
  return value;
}
function match(v, r) {
  if (typeof v !== 'string' || r.exec(v)?.[0] !== v) fail('invalid_value');
  return v;
}
function safeInteger(v) {
  if (!Number.isSafeInteger(v) || v < 0) fail('invalid_integer');
  return v;
}
export function validateJobRequest(request) {
  const r = exact(request, ['version', 'operation', 'project', 'episodeId', 'locale',
    'sourceCommit', 'sourceTree', 'pipelineVersion', 'inputs', 'approvalScope']);
  if (r.version !== VERSION || r.operation !== 'prepare-review' ||
      r.project !== 'kantent' || r.approvalScope !== 'review-only' ||
      !LOCALES.has(r.locale)) fail('unsupported_request');
  const inputs = exact(r.inputs, ['sourceSha256', 'voiceSha256', 'profileSha256',
    'cueSha256', 'assetsSha256']);
  // Ordered and reconstructed: no caller-provided keys reach hashing or storage.
  return {
    version: VERSION, operation: 'prepare-review', project: 'kantent',
    episodeId: match(r.episodeId, EPISODE), locale: r.locale,
    sourceCommit: match(r.sourceCommit, GIT_HASH), sourceTree: match(r.sourceTree, GIT_HASH),
    pipelineVersion: match(r.pipelineVersion, HASH),
    inputs: {
      sourceSha256: match(inputs.sourceSha256, HASH),
      voiceSha256: match(inputs.voiceSha256, HASH),
      profileSha256: match(inputs.profileSha256, HASH),
      cueSha256: match(inputs.cueSha256, HASH),
      assetsSha256: match(inputs.assetsSha256, HASH),
    },
    approvalScope: 'review-only',
  };
}
export async function canonicalJobDigest(request) {
  const bytes = new TextEncoder().encode(JSON.stringify(validateJobRequest(request)));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
const clone = x => structuredClone(x);

/**
 * Deterministic mock only, no durable persistence. owner is a trusted context
 * derived by the future auth adapter, not accepted within the request.
 * Calls mutate synchronously after digest calculation (mock atomic boundary).
 * A real store needs unique(owner,digest), transactional CAS on fence/status/
 * lease expiry/heartbeat, authenticated service identity, authoritative monotonic
 * time, and real R2 checks. A worker must reconcile any ambiguous provider side
 * effect before reclaim; this mock performs no side effects.
 */
export class MockCloudJobStore {
  #rows = new Map();
  #clock;
  #lastNow = 0;
  constructor({ clock = Date.now } = {}) { this.#clock = clock; }
  #now() {
    const now = safeInteger(this.#clock());
    if (now < this.#lastNow) fail('clock_regression');
    this.#lastNow = now;
    return now;
  }
  #deadline(now, leaseMs) {
    if (!Number.isSafeInteger(leaseMs) || leaseMs < 1 || leaseMs > MAX_LEASE_MS ||
        !Number.isSafeInteger(now + leaseMs)) fail('invalid_lease');
    return now + leaseMs;
  }
  #key(owner, digest) { return match(owner, OWNER) + ':' + match(digest, HASH); }
  #row(owner, digest) {
    const row = this.#rows.get(this.#key(owner, digest));
    if (!row) fail('not_found');
    return row;
  }
  #active(row, fence, now) {
    if (row.status !== 'running' || row.fence !== safeInteger(fence) ||
        row.leaseUntil <= now) fail('stale_lease');
  }
  async prepare(owner, request) {
    match(owner, OWNER);
    const canonical = validateJobRequest(request);
    const digest = await canonicalJobDigest(canonical);
    const key = this.#key(owner, digest);
    if (this.#rows.has(key)) return clone(this.#rows.get(key));
    const row = { digest, request: canonical, status: 'queued', fence: 0,
      leaseUntil: 0, attempts: 0, checkpoints: [] };
    this.#rows.set(key, row);
    return clone(row);
  }
  get(owner, digest) { return clone(this.#row(owner, digest)); }
  claim(owner, digest, leaseMs) {
    const row = this.#row(owner, digest), now = this.#now();
    const deadline = this.#deadline(now, leaseMs);
    if (row.status !== 'queued' && !(row.status === 'running' && row.leaseUntil <= now))
      fail('not_claimable');
    if (row.attempts >= MAX_ATTEMPTS) {
      row.status = 'blocked'; row.leaseUntil = 0; row.fence++; return clone(row);
    }
    row.status = 'running'; row.fence++; row.attempts++; row.leaseUntil = deadline;
    return clone(row);
  }
  // Heartbeat: a healthy render remains leased across many bounded periods.
  // A stale worker can never revive a lease, even if no replacement has claimed.
  // The caller is a trusted runner context; the future adapter must check its
  // service identity and apply this update as an atomic conditional write.
  renew(owner, digest, fence, leaseMs) {
    const row = this.#row(owner, digest), now = this.#now();
    this.#active(row, fence, now);
    const deadline = this.#deadline(now, leaseMs);
    row.leaseUntil = Math.max(row.leaseUntil, deadline);
    return clone(row);
  }
  // A simulated receipt is metadata only, never proof of an actual R2 object.
  checkpoint(owner, digest, fence, simulatedReceipt) {
    const row = this.#row(owner, digest);
    this.#active(row, fence, this.#now());
    const r = exact(simulatedReceipt, ['stage', 'manifestSha256']);
    if (!STAGES.includes(r.stage)) fail('invalid_stage');
    const receipt = { stage: r.stage, manifestSha256: match(r.manifestSha256, HASH) };
    const existing = row.checkpoints.find(x => x.stage === receipt.stage);
    if (existing) {
      if (existing.manifestSha256 !== receipt.manifestSha256) fail('checkpoint_conflict');
      return clone(row);
    }
    if (STAGES[row.checkpoints.length] !== receipt.stage) fail('stage_out_of_order');
    row.checkpoints.push(receipt);
    if (receipt.stage === 'preview-verified') {
      row.status = 'review-ready'; row.leaseUntil = 0; row.fence++;
    }
    return clone(row);
  }
  pause(owner, digest) {
    const row = this.#row(owner, digest);
    if (row.status === 'paused') return clone(row);
    if (!['queued', 'running'].includes(row.status)) fail('invalid_transition');
    row.status = 'paused'; row.leaseUntil = 0; row.fence++;
    return clone(row);
  }
  resume(owner, digest) {
    const row = this.#row(owner, digest);
    if (row.status === 'queued') return clone(row);
    if (row.status !== 'paused') fail('invalid_transition');
    // Pause/resume does not reset the total claim budget. A subsequent fresh
    // claim counts once; heartbeats do not. Blocked requires a reviewed next
    // action instead of implicit repeated compute.
    row.status = row.attempts < MAX_ATTEMPTS ? 'queued' : 'blocked';
    return clone(row);
  }
  cancel(owner, digest) {
    const row = this.#row(owner, digest);
    if (row.status === 'cancelled') return clone(row);
    if (!['queued', 'running', 'paused', 'blocked'].includes(row.status))
      fail('invalid_transition');
    row.status = 'cancelled'; row.leaseUntil = 0; row.fence++;
    return clone(row);
  }
}
