// Phase 1.2a: portable D1-style SQL adapter, exercised with local SQLite.
// Only simulated receipt metadata is permitted. No endpoint, provider, worker,
// credential, publishing or real R2 proof. Auth derives owner separately.
import { canonicalJobDigest, validateJobRequest } from './cloud-job-protocol.mjs';

const STAGES = ['source-verified', 'checkpoint-verified', 'preview-verified'];
const MAX_LEASE_MS = 900000;
// Authoritative SQL time, not supplied by caller/runner. Persist a per-job
// high-water mark on every transition attempt in the same atomic batch.
const DB_NOW = "(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))";
const WHERE = 'owner=? AND digest=?';
const SELECTION = 'digest,request_json,status,fence,attempts,lease_until_ms,observed_ms,checkpoints_json';
const ACTIVE = "status='running' AND fence=? AND lease_until_ms>observed_ms";
function fail(code) { throw Error(code); }
function match(v, r) {
  if (typeof v !== 'string' || r.exec(v)?.[0] !== v) fail('invalid_value');
  return v;
}
const owner = x => match(x, /^[a-zA-Z0-9_-]{1,96}$/);
const hash = x => match(x, /^[a-f0-9]{64}$/);
function fence(x) {
  if (!Number.isSafeInteger(x) || x < 1) fail('invalid_fence');
  return x;
}
function lease(x) {
  if (!Number.isSafeInteger(x) || x<1 || x>MAX_LEASE_MS) fail('invalid_lease');
  return x;
}
function receipt(x) {
  if (!x || typeof x !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(x)) ||
      Reflect.ownKeys(x).length !== 3) fail('invalid_receipt');
  for (const k of ['proof', 'stage', 'manifestSha256']) {
    const d = Object.getOwnPropertyDescriptor(x,k);
    if (!d || !Object.hasOwn(d,'value')) fail('invalid_receipt');
  }
  if (x.proof !== 'simulated' || !STAGES.includes(x.stage)) fail('invalid_receipt');
  return {proof:'simulated',stage:x.stage,manifestSha256:hash(x.manifestSha256)};
}
function decode(r) {
  if (!r) fail('not_found');
  return {receiptMode:'simulated', digest:r.digest, request:JSON.parse(r.request_json), status:r.status,
    fence:r.fence, attempts:r.attempts, leaseUntil:r.lease_until_ms,
    checkpoints:JSON.parse(r.checkpoints_json)};
}

/**
 * D1 contract: https://developers.cloudflare.com/d1/worker-api/d1-database/#batch
 * D1's batch() must be transactional/ordered and execute on a single primary
 * database. The first write advances observed time; later SQL conditions
 * enforce the compare-and-swap. The final snapshot is from that same batch.
 * SQL failure rolls back the batch; logical rejection may advance only time.
 * Future runner auth must be bound to the specific job and lease generation,
 * separately from the owner's read/status tools. A service-authenticated runner
 * identity and an actual durable external
 * side-effect receipt/reconciliation layer are prerequisite to real dispatch.
 */
export class SqlCloudJobStore {
  #db;
  constructor(db) {
    if (!db || typeof db.prepare !== 'function' || typeof db.batch !== 'function')
      fail('invalid_store');
    this.#db = db;
  }
  #stmt(sql, ...args) { return this.#db.prepare(sql).bind(...args); }
  async #batch(stmts) {
    const results = await this.#db.batch(stmts);
    if (!Array.isArray(results) || results.length !== stmts.length ||
        results.some(r => r.success === false || !Array.isArray(r.results)))
      fail('store_failure');
    return results.map(r=>r.results);
  }
  #select(o,d) { return this.#stmt('SELECT '+SELECTION+' FROM cloud_review_jobs WHERE '+WHERE,o,d); }
  async #change(o,d,sql,...args) {
    owner(o); hash(d);
    const results = await this.#batch([
      this.#stmt('UPDATE cloud_review_jobs SET observed_ms=max(observed_ms,'+DB_NOW+') WHERE '+WHERE,o,d),
      this.#stmt(sql,...args),
      this.#select(o,d),
    ]);
    return {changed:results[1].length === 1, row:decode(results[2][0]),
      observedMs:results[2][0].observed_ms};
  }
  async prepare(o, request) {
    owner(o);
    const canonical = validateJobRequest(request), d = await canonicalJobDigest(canonical);
    const results = await this.#batch([
      this.#stmt('INSERT INTO cloud_review_jobs(owner,digest,request_json,observed_ms) VALUES(?,?,?,'+DB_NOW+') ON CONFLICT(owner,digest) DO NOTHING',
        o,d,JSON.stringify(canonical)),
      this.#select(o,d),
    ]);
    return decode(results[1][0]);
  }
  async get(o,d) {
    owner(o); hash(d);
    const results = await this.#batch([this.#select(o,d)]);
    return decode(results[0][0]);
  }
  async claim(o,d,leaseMs) {
    lease(leaseMs);
    const {changed,row}=await this.#change(o,d,
      `UPDATE cloud_review_jobs SET status=CASE WHEN attempts>=3 THEN 'blocked' ELSE 'running' END,
       fence=fence+1, attempts=CASE WHEN attempts>=3 THEN attempts ELSE attempts+1 END,
       lease_until_ms=CASE WHEN attempts>=3 THEN 0 ELSE observed_ms+? END
       WHERE ${WHERE} AND (status='queued' OR (status='running' AND lease_until_ms<=observed_ms))
       RETURNING digest`,leaseMs,o,d);
    if (!changed) fail('not_claimable');
    return row;
  }
  async renew(o,d,f,leaseMs) {
    fence(f); lease(leaseMs);
    const {changed,row}=await this.#change(o,d,
      `UPDATE cloud_review_jobs SET lease_until_ms=max(lease_until_ms,observed_ms+?)
       WHERE ${WHERE} AND ${ACTIVE} RETURNING digest`,leaseMs,o,d,f);
    if (!changed) fail('stale_lease');
    return row;
  }
  async checkpoint(o,d,f,simulated) {
    fence(f); const r=receipt(simulated);
    const index=STAGES.indexOf(r.stage), last=index===2;
    const {changed,row,observedMs}=await this.#change(o,d,
      `UPDATE cloud_review_jobs
       SET checkpoints_json=json_insert(checkpoints_json,'$[#]',json(?)),
           status=CASE WHEN ?=1 THEN 'review-ready' ELSE status END,
           lease_until_ms=CASE WHEN ?=1 THEN 0 ELSE lease_until_ms END,
           fence=CASE WHEN ?=1 THEN fence+1 ELSE fence END
       WHERE ${WHERE} AND ${ACTIVE} AND json_array_length(checkpoints_json)=?
       RETURNING digest`,JSON.stringify(r),Number(last),Number(last),Number(last),o,d,f,index);
    if (changed) return row;
    // Only an active same-fence, unexpired worker may replay a checkpoint.
    // A replaced/paused/cancelled/expired worker must never obtain the newer
    // fence or current row. The last successful terminal response can be lost:
    // acknowledge its exact final receipt to the immediately previous fence,
    // without disclosing the terminal fence, lease, request or other receipts.
    const prior=row.checkpoints[index];
    const matches=prior?.proof==='simulated' && prior.manifestSha256===r.manifestSha256;
    if (row.status==='running' && row.fence===f && row.leaseUntil>observedMs) {
      if (prior && !matches) fail('checkpoint_conflict');
      if (matches) return row;
    }
    if (last && matches && row.status==='review-ready' && f+1===row.fence)
      return {receiptMode:'simulated',digest:d,status:'review-ready',terminalReplay:true};
    fail('stale_or_out_of_order');
  }
  async pause(o,d) {
    const {row}=await this.#change(o,d,
      `UPDATE cloud_review_jobs SET status='paused',lease_until_ms=0,fence=fence+1
       WHERE ${WHERE} AND status IN ('queued','running') RETURNING digest`,o,d);
    if (row.status!=='paused') fail('invalid_transition');
    return row;
  }
  async resume(o,d) {
    const {changed,row}=await this.#change(o,d,
      `UPDATE cloud_review_jobs SET status=CASE WHEN attempts>=3 THEN 'blocked' ELSE 'queued' END
       WHERE ${WHERE} AND status='paused' RETURNING digest`,o,d);
    if (!changed && row.status!=='queued') fail('invalid_transition');
    return row;
  }
  async cancel(o,d) {
    const {row}=await this.#change(o,d,
      `UPDATE cloud_review_jobs SET status='cancelled',lease_until_ms=0,fence=fence+1
       WHERE ${WHERE} AND status IN ('queued','running','paused','blocked') RETURNING digest`,o,d);
    if (row.status!=='cancelled') fail('invalid_transition');
    return row;
  }
}
