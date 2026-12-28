// LOCAL synthetic-only proof. Existing V1 SQL rows are control-plane simulated
// receipts; actual immutable filesystem artifact proof is verified independently.
// No production content, network, provider, scheduler or real R2/D1 claims.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {SqlCloudJobStore} from './cloud-job-store.mjs';
import {canonicalJobDigest,validateJobRequest} from './cloud-job-protocol.mjs';
import {lifecycleDigest} from './cloud-lifecycle-registry.mjs';
const run=promisify(execFile), HERE=path.dirname(fileURLToPath(import.meta.url));
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=x=>Buffer.from(JSON.stringify(x));
const HEX=/^[a-f0-9]{64}$/;
const ID=/^[a-zA-Z0-9_-]{1,96}$/;
const matches=(s,re)=>typeof s==='string'&&re.exec(s)?.[0]===s;
const stages=['source-verified','checkpoint-verified','preview-verified'];
const max=12*1024*1024;
class LocalD1 {
  constructor(db){this.db=db;}
  prepare(sqlText){return{bind:(...args)=>({sqlText,args})};}
  async batch(stmts){
    this.db.exec('BEGIN IMMEDIATE');
    try{const out=stmts.map(({sqlText,args})=>({success:true,results:this.db.prepare(sqlText).all(...args)}));this.db.exec('COMMIT');return out;}
    catch(e){this.db.exec('ROLLBACK');throw e;}
  }
}
async function regularRead(file){
  const st=await fs.lstat(file);
  if(!st.isFile()||st.isSymbolicLink()||st.size<1||st.size>max)throw Error('invalid_artifact');
  return fs.readFile(file);
}
// Existing content-addressed bytes are never overwritten. Link is atomic and
// each object is read back before its SHA can enter the durable lease ledger.
async function putImmutable(dir,bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>max)throw Error('invalid_artifact');
  await fs.mkdir(dir,{recursive:true,mode:0o700});
  const sha256=hash(bytes),target=path.join(dir,sha256),tmp=path.join(dir,'.tmp-'+randomUUID());
  const f=await fs.open(tmp,'wx',0o600);
  try{await f.writeFile(bytes);await f.sync();}finally{await f.close();}
  try{await fs.link(tmp,target);}catch(e){if(e.code!=='EEXIST')throw e;}finally{await fs.unlink(tmp);}
  const read=await regularRead(target);
  if(hash(read)!==sha256||read.length!==bytes.length)throw Error('artifact_hash_conflict');
  return{sha256,bytes:read.length};
}
async function getVerified(dir,ref){
  if(!ref||!matches(ref.sha256,HEX)||!Number.isSafeInteger(ref.bytes))throw Error('invalid_artifact_ref');
  const bytes=await regularRead(path.join(dir,ref.sha256));
  if(bytes.length!==ref.bytes||hash(bytes)!==ref.sha256)throw Error('artifact_hash_mismatch');
  return bytes;
}
const markers={
  voice:json({synthetic:true,voice:'none',provider:'none'}),
  profile:json({synthetic:true,profile:'none',provider:'none'}),
  cue:json({synthetic:true,frames:30,fps:30}),
  assets:json({synthetic:true,externalMedia:[],font:'Noto Sans CJK SC'})
};
export async function fixtureRequest(repoRoot,sourceCommit,sourceTree){
  const identity=(await run('git',['rev-parse','HEAD','HEAD^{tree}'],{cwd:repoRoot,timeout:10000})).stdout.trim().split(/\s+/);
  if(identity[0]!==sourceCommit||identity[1]!==sourceTree)throw Error('source_revision_mismatch');
  const source=await regularRead(path.join(repoRoot,'scripts/fixtures/cloud-local-preview-fixture.tsx'));
  const implementation=await regularRead(fileURLToPath(import.meta.url));
  return validateJobRequest({version:1,operation:'prepare-review',project:'kantent',episodeId:'synthetic-cloud-preview',
    locale:'ru',sourceCommit,sourceTree,pipelineVersion:hash(Buffer.concat([implementation,source])),
    inputs:{sourceSha256:hash(source),voiceSha256:hash(markers.voice),profileSha256:hash(markers.profile),
      cueSha256:hash(markers.cue),assetsSha256:hash(markers.assets)},approvalScope:'review-only'});
}
async function probeVideo(file){
  const {stdout}=await run('ffprobe',['-v','error','-count_frames','-show_entries',
    'stream=codec_name,codec_type,width,height,r_frame_rate,nb_read_frames','-of','json',file],{timeout:30000,maxBuffer:1024*1024});
  const streams=JSON.parse(stdout).streams;
  if(streams.length!==1||streams[0].codec_type!=='video'||streams[0].codec_name!=='h264'||streams[0].width!==1080||
    streams[0].height!==1920||streams[0].r_frame_rate!=='30/1'||streams[0].nb_read_frames!=='30')
    throw Error('invalid_synthetic_preview');
  await run('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-'],{timeout:30000,maxBuffer:1024*1024});
  const {stdout:md5}=await run('ffmpeg',['-v','error','-i',file,'-f','framemd5','-'],{timeout:30000,maxBuffer:1024*1024});
  const unique=new Set(md5.split('\n').filter(x=>x&&!x.startsWith('#')).map(x=>x.split(',').at(-1).trim())).size;
  if(unique!==30)throw Error('static_or_incomplete_preview');
  return{streams,uniqueFrames:unique,decoded:true};
}
// Fixed CLI only; no request-supplied shell, command, media or browser executable.
export function fixedRemotionRenderer({repoRoot,chromePath,nodePath}){
  const entry=path.join(repoRoot,'scripts/fixtures/cloud-local-preview-fixture.tsx');
  const cli=path.join(repoRoot,'node_modules','@remotion','cli','remotion-cli.js');
  return async out=>{
    const start=performance.now();
    await run(nodePath,[cli,'render',entry,'CloudLinuxSynthetic',out,'--codec=h264','--muted',
      '--concurrency=2','--browser-executable='+chromePath],{cwd:repoRoot,timeout:120000,maxBuffer:3*1024*1024});
    return{elapsedMs:Math.round(performance.now()-start)};
  };
}
export async function openLocalFixtureRunner({fixtureOnly=false,root,repoRoot,sourceCommit,sourceTree,render,probeRuntime}){
  if(fixtureOnly!==true||!path.isAbsolute(root)||!path.isAbsolute(repoRoot)||
    typeof render!=='function'||typeof probeRuntime!=='function')throw Error('fixture_only');
  await fs.mkdir(root,{recursive:true,mode:0o700});
  if(await fs.realpath(root)!==path.resolve(root))throw Error('invalid_local_root');
  const database=path.join(root,'control.sqlite');
  try{const st=await fs.lstat(database);if(!st.isFile()||st.isSymbolicLink())throw Error('invalid_database');}
  catch(e){if(e.code!=='ENOENT')throw e;}
  const db=new DatabaseSync(database);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
  const sql=await fs.readFile(path.join(repoRoot,'cloud/migrations/0001_cloud_jobs.sql'),'utf8');
  if(!db.prepare("SELECT name FROM sqlite_master WHERE name='cloud_review_jobs'").get())db.exec(sql);
  const store=new SqlCloudJobStore(new LocalD1(db));
  const request=await fixtureRequest(repoRoot,sourceCommit,sourceTree);
  const jobDigest=await canonicalJobDigest(request);
  const objectDir=(o,d)=>{
    if(!matches(o,ID)||d!==jobDigest)throw Error('invalid_owner_or_job');
    return path.join(root,'vault',o,d);
  };
  async function verifyStage(o,d,receipt){
    const dir=objectDir(o,d);
    if(!matches(receipt.manifestSha256,HEX)||!stages.includes(receipt.stage))throw Error('invalid_checkpoint');
    const bytes=await regularRead(path.join(dir,receipt.manifestSha256));
    if(hash(bytes)!==receipt.manifestSha256)throw Error('manifest_hash_mismatch');
    const m=JSON.parse(bytes);
    if(m.ownerId!==o||m.digest!==d||m.stage!==receipt.stage||m.proof!=='verified-local-fixture'||
      !Array.isArray(m.artifacts)||m.artifacts.length!==({ 'source-verified':5,'checkpoint-verified':1,'preview-verified':2 })[m.stage])
      throw Error('manifest_binding_mismatch');
    const names=new Set(m.artifacts.map(a=>a.name));if(names.size!==m.artifacts.length)throw Error('invalid_manifest');
    for(const a of m.artifacts)await getVerified(dir,a);
    if(m.stage==='source-verified'){
      const expected={'source.tsx':request.inputs.sourceSha256,'voice.json':request.inputs.voiceSha256,
        'profile.json':request.inputs.profileSha256,'cue.json':request.inputs.cueSha256,'assets.json':request.inputs.assetsSha256};
      if(m.artifacts.some(a=>expected[a.name]!==a.sha256))throw Error('source_mismatch');
    }else if(m.stage==='checkpoint-verified'){
      if(m.artifacts[0].name!=='props.json'||m.artifacts[0].sha256!==hash(json({composition:'CloudLinuxSynthetic',frames:30,fps:30,muted:true})))throw Error('props_mismatch');
    }else{
      const media=m.artifacts.find(a=>a.name==='preview.mp4'),meta=m.artifacts.find(a=>a.name==='ffprobe.json');
      if(!media||!meta)throw Error('preview_missing');
      const fresh=await probeVideo(path.join(dir,media.sha256));
      if(hash(json(fresh))!==meta.sha256)throw Error('preview_probe_mismatch');
    }
    return m;
  }
  async function commit(o,d,f,stage,items){
    const dir=objectDir(o,d),artifacts=[];
    for(const [name,bytes] of items)artifacts.push({name,...await putImmutable(dir,bytes)});
    const m={proof:'verified-local-fixture',ownerId:o,digest:d,stage,artifacts};
    const receipt={proof:'simulated',stage,manifestSha256:(await putImmutable(dir,json(m))).sha256};
    // V1 receipt is intentionally marked simulated, never misrepresented.
    await verifyStage(o,d,receipt);
    return store.checkpoint(o,d,f,receipt);
  }
  const adapter={
    validate:async p=>{try{return Object.keys(p).length===1&&await canonicalJobDigest(p.jobRequest)===jobDigest;}catch{return false;}},
    probe:async()=>await probeRuntime(),
    enqueue:async c=>{
      if(c.capability!=='prepare_synthetic_preview'||await lifecycleDigest({name:c.capability,ownerId:c.ownerId,payload:c.payload})!==c.digest||
        await canonicalJobDigest(c.payload.jobRequest)!==jobDigest)throw Error('fixture_request_mismatch');
      let known=false;
      try{await store.get(c.ownerId,jobDigest);known=true;}catch(e){if(e.message!=='not_found')throw e;}
      const row=await store.prepare(c.ownerId,request);
      // A completed control row is not an actual result; reverify actual bytes.
      if(row.status==='review-ready')await verifiedResult(c.ownerId,jobDigest);
      return{ownerId:c.ownerId,digest:c.digest,jobId:row.digest,state:
        row.status==='queued'?(known?'already-queued':'queued'):row.status==='running'?'running':row.status==='review-ready'?'completed':'blocked'};
    }
  };
  async function verifiedResult(o,d){
    const row=await store.get(o,d);
    if(d!==jobDigest||row.status!=='review-ready'||row.checkpoints.length!==3)throw Error('preview_not_ready');
    const receipts=[];
    for(const r of row.checkpoints)receipts.push(await verifyStage(o,d,r));
    return{state:'local-preview-verified',storage:'local-filesystem+SQLite',controlReceiptMode:row.receiptMode,
      jobId:d,attempts:row.attempts,checkpoints:receipts.map(m=>({stage:m.stage,artifacts:m.artifacts})),
      preview:receipts[2].artifacts.find(a=>a.name==='preview.mp4')};
  }
  return{adapter,request,jobDigest,store,close:()=>db.close(),verifiedResult,
    artifactDir:o=>objectDir(o,jobDigest),
    run:async(o,{pauseAfter=null}={})=>{
      const d=jobDigest,initial=await store.get(o,d);
      if(initial.status==='review-ready')return verifiedResult(o,d);
      if(initial.status==='paused')await store.resume(o,d);
      let row=await store.claim(o,d,300000);
      if(row.status!=='running')throw Error('claim_blocked');
      const f=row.fence;
      for(const r of row.checkpoints)await verifyStage(o,d,r);
      let renderElapsedMs=null;
      if(row.checkpoints.length===0){
        const source=await regularRead(path.join(repoRoot,'scripts/fixtures/cloud-local-preview-fixture.tsx'));
        row=await commit(o,d,f,'source-verified',[['source.tsx',source],['voice.json',markers.voice],
          ['profile.json',markers.profile],['cue.json',markers.cue],['assets.json',markers.assets]]);
        if(pauseAfter==='source-verified'){await store.pause(o,d);return{state:'paused',fence:f};}
      }
      if(row.checkpoints.length===1){
        row=await commit(o,d,f,'checkpoint-verified',[['props.json',json({composition:'CloudLinuxSynthetic',frames:30,fps:30,muted:true})]]);
        if(pauseAfter==='checkpoint-verified'){await store.pause(o,d);return{state:'paused',fence:f};}
      }
      if(row.checkpoints.length===2){
        await store.renew(o,d,f,300000);
        const work=await fs.mkdtemp(path.join(root,'render-')),out=path.join(work,'preview.mp4');
        try{
          const metrics=await render(out);renderElapsedMs=metrics?.elapsedMs??null;
          const probe=await probeVideo(out);
          row=await commit(o,d,f,'preview-verified',[['preview.mp4',await regularRead(out)],['ffprobe.json',json(probe)]]);
        }finally{await fs.rm(work,{recursive:true,force:true});}
      }
      return{...await verifiedResult(o,d),renderElapsedMs};
    }};
}
