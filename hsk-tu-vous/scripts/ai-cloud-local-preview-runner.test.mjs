import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {dispatchLifecycle} from './cloud-lifecycle-registry.mjs';
import {openLocalFixtureRunner,fixedRemotionRenderer} from './cloud-local-preview-runner.mjs';
const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const [sourceCommit,sourceTree]=execFileSync('git',['rev-parse','HEAD','HEAD^{tree}'],{cwd:repoRoot,encoding:'utf8'}).trim().split(/\s+/);
const actor={transportVerified:true,ownerId:'fixture-owner',scopes:['kantent.preview.write']};
const auth={actor,verifyGate:async x=>({allowed:x.gate==='fixture-only',ownerId:x.ownerId,digest:x.digest,capability:x.capability,evidenceId:'synthetic-test-gate'})};
const probe=async()=>({available:true,evidenceId:'fixture-control-probe'});
async function setup(t,render,probeRuntime=probe){
  const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'local-fixture-')));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cfg={fixtureOnly:true,root,repoRoot,sourceCommit,sourceTree,render,probeRuntime};
  return{root,cfg,runner:await openLocalFixtureRunner(cfg)};
}
const enqueue=(r,payload={jobRequest:r.request})=>dispatchLifecycle({capability:'prepare_synthetic_preview',payload},
  {...auth,adapters:{prepare_synthetic_preview:r.adapter}});
test('canonical V1 actual SQLite persistence and immutable source artifact receipts; scoped dedupe and stale fence',async t=>{
  let renders=0;const {cfg,runner:r}=await setup(t,async()=>{renders++;throw Error('must not render')});
  const rejects=await enqueue(r,{jobRequest:{...r.request,operation:'publish'}});
  assert.equal(rejects.state,'rejected');
  const a=await enqueue(r),b=await enqueue(r);assert.equal(a.state,'queued');assert.equal(b.state,'already-queued');assert.equal(a.jobId,b.jobId);
  const paused=await r.run(actor.ownerId,{pauseAfter:'source-verified'});
  assert.equal(paused.state,'paused');assert.equal(renders,0);
  const before=await r.store.get(actor.ownerId,r.jobDigest);
  assert.equal(before.checkpoints.length,1);assert.equal(before.receiptMode,'simulated');
  await assert.rejects(r.store.checkpoint(actor.ownerId,r.jobDigest,paused.fence,before.checkpoints[0]),/stale/);
  r.close();
  const reopened=await openLocalFixtureRunner(cfg);
  const second=await reopened.run(actor.ownerId,{pauseAfter:'checkpoint-verified'});
  assert.equal(second.state,'paused');assert.equal(renders,0);
  const after=await reopened.store.get(actor.ownerId,reopened.jobDigest);
  assert.equal(after.attempts,2);assert.equal(after.checkpoints.length,2);assert.deepEqual(after.checkpoints[0],before.checkpoints[0]);
  await assert.rejects(reopened.verifiedResult(actor.ownerId,reopened.jobDigest),/preview_not_ready/);
  const dir=reopened.artifactDir(actor.ownerId),manifest=JSON.parse(await fs.readFile(path.join(dir,after.checkpoints[0].manifestSha256),'utf8'));
  assert.equal(manifest.proof,'verified-local-fixture');
  assert.equal(manifest.artifacts.length,5);
  // Tamper only the synthetic file in this isolated test; resume refuses it,
  // never overwrites historical checkpoint bytes or creates a preview.
  await fs.writeFile(path.join(dir,manifest.artifacts[0].sha256),'tampered');
  await assert.rejects(reopened.run(actor.ownerId),/artifact_hash_mismatch/);
  assert.equal(renders,0);reopened.close();
});
test('actual fixed Remotion synthetic fixture render after restart; verify full media and final dedupe',
  {skip:process.env.RUN_LOCAL_PREVIEW_RENDER!=='1'},async t=>{
  const chromePath=process.env.HSK_REMOTION_BROWSER_EXECUTABLE;
  assert.ok(chromePath);await fs.access(chromePath);
  const renderer=fixedRemotionRenderer({repoRoot,chromePath,nodePath:process.execPath});
  const {cfg,runner:r}=await setup(t,renderer,async()=>{execFileSync(process.execPath,['--version']);execFileSync(chromePath,['--version']);execFileSync('ffmpeg',['-version']);return{available:true,evidenceId:'local-runtime-executable'}});
  const q=await enqueue(r);assert.equal(q.state,'queued');
  const paused=await r.run(actor.ownerId,{pauseAfter:'checkpoint-verified'});
  assert.equal(paused.state,'paused');r.close();
  const reopened=await openLocalFixtureRunner(cfg);const result=await reopened.run(actor.ownerId);
  assert.equal(result.state,'local-preview-verified');assert.equal(result.controlReceiptMode,'simulated');
  assert.equal(result.attempts,2);assert.equal(result.checkpoints.length,3);
  assert.ok(result.preview.bytes>0);assert.equal(result.preview.sha256.length,64);
  assert.ok(result.renderElapsedMs>0);
  assert.equal((await enqueue(reopened)).state,'completed');
  const again=await reopened.run(actor.ownerId);assert.deepEqual(again.preview,result.preview);
  console.log(JSON.stringify({localPreviewVerified:true,storage:result.storage,controlReceiptMode:result.controlReceiptMode,
    attempts:result.attempts,frames:30,bytes:result.preview.bytes,sha256:result.preview.sha256,renderElapsedMs:result.renderElapsedMs}));
  reopened.close();
});
