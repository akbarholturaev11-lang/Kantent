// Private current preview job. Not the canonical all-platform production
// render_video_package tool and not a historical parity result.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {requireVerifiedCloudPreviewSource} from '../../scripts/git-freshness.mjs';
import {verifiedSnapshot,materializeCurrentWorkspace,privateCurrentChildEnv} from './canonical-workspace.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),sha=x=>createHash('sha256').update(x).digest('hex');
const fail=x=>{throw Error(x)};
export function currentPreviewJob({manifest,epoch,id,language}){
 const s=verifiedSnapshot(manifest);
 if(!Number.isSafeInteger(epoch)||epoch<0||typeof id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||!['ru','tg','uz'].includes(language))fail('preview-job-input');
 const shared=s.value.entries.filter(x=>!x.deleted&&/^public\/(?:branding|cta|sfx)\//.test(x.path));
 const sharedAssetsManifestSha256=sha(JSON.stringify(shared));
 const request={tag:'current-preview-v1',ownerId:s.value.ownerId,epoch,id,language,sourceRevision:s.value.sourceRevision,snapshotDigest:s.digest,sharedAssetsManifestSha256};
 return {...request,digest:sha(JSON.stringify(request))};
}
async function checkAuth(authorize,job,fence,deadlineMs){
 if(typeof authorize!=='function'||!Number.isSafeInteger(fence)||fence<1||!Number.isSafeInteger(deadlineMs)||deadlineMs<=Date.now()||deadlineMs>Date.now()+600000)fail('preview-owner-proof');
 const p=await authorize({ownerId:job.ownerId,epoch:job.epoch,sourceRevision:job.sourceRevision,snapshotDigest:job.snapshotDigest,jobDigest:job.digest,fence,deadlineMs});
 if(p?.verified!==true||p.ownerId!==job.ownerId||p.epoch!==job.epoch||p.sourceRevision!==job.sourceRevision||p.snapshotDigest!==job.snapshotDigest||p.jobDigest!==job.digest||p.fence!==fence||p.deadlineMs!==deadlineMs||!Array.isArray(p.scopes)||!p.scopes.includes('kantent.manage')||p.sourceVersionVerified!==true)fail('preview-owner-proof');
}
async function digestFile(p){const h=createHash('sha256');let bytes=0;for await(const b of createReadStream(p)){bytes+=b.length;h.update(b)}return{bytes,sha256:h.digest('hex')}}
async function fixedRender({workspace,job,runtime,timeoutMs,gitSourceProof,releaseCommit}){
 // The pinned driver imports existing canonical render/voice/CTA functions.
 // No arbitrary command, user-provided output path, provider key or shell.
 const child=spawn(process.execPath,['scripts/cloud-current-preview.mjs',job.id,job.language,job.sourceRevision,job.snapshotDigest,job.digest,job.sharedAssetsManifestSha256],
  {cwd:workspace,env:privateCurrentChildEnv(workspace,runtime),stdio:gitSourceProof?['ignore','ignore','ignore','ipc']:['ignore','ignore','ignore'],detached:process.platform==='linux'});
 const stop=()=>{try{if(process.platform==='linux'&&child.pid)process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL')}catch{}};
 let timedOut=false;
 if(gitSourceProof)child.once('message',m=>{if(m?.ready==='private-git-proof'&&child.connected)child.send({gitSourceProof,releaseCommit});else stop()});
 const timer=setTimeout(()=>{timedOut=true;stop()},timeoutMs);
 try{await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',code=>code===0&&!timedOut?resolve():reject(Error('current-preview-render-blocked')))})}
 finally{clearTimeout(timer);stop()}
}
export async function runCurrentPreviewTask({job,manifest,release,authorize,loadBlob,storeArtifact,fence,deadlineMs,gitSourceProof,scratch=os.tmpdir(),timeoutMs=240000,workingPaths}){
 const expected=currentPreviewJob({manifest,epoch:job?.epoch,id:job?.id,language:job?.language});
 if(JSON.stringify(expected)!==JSON.stringify(job)||release?.sourceRevision!==expected.sourceRevision||
   typeof release.root!=='string'||!path.isAbsolute(release.root)||typeof storeArtifact!=='function'||typeof loadBlob!=='function'||
   !Number.isSafeInteger(timeoutMs)||timeoutMs<1000||timeoutMs>300000)fail('preview-release-binding');
 await checkAuth(authorize,job,fence,deadlineMs);
 const workspace=await fs.mkdtemp(path.join(scratch,'kantent-current-preview-'));
 try{
  await materializeCurrentWorkspace({workspace,sourceRoot:release.root,manifest:verifiedSnapshot(manifest).value,loadBlob,workingPaths});
  await checkAuth(authorize,job,fence,deadlineMs);
  const remaining=Math.min(timeoutMs,deadlineMs-Date.now());if(remaining<1000)fail('preview-deadline');
  if(gitSourceProof){if(typeof release.releaseCommit!=='string'||gitSourceProof.releaseCommit!==release.releaseCommit)fail('preview-attestation-release-commit');requireVerifiedCloudPreviewSource({expected:{mode:'private-preview',releaseCommit:release.releaseCommit,releaseDigest:job.sourceRevision,snapshotDigest:job.snapshotDigest},verifyGitHubSource:()=>gitSourceProof});}
  await fixedRender({workspace,job,runtime:release.runtime,timeoutMs:remaining,gitSourceProof,releaseCommit:release.releaseCommit});
  const dir=path.join(workspace,'review','.cloud-current-preview',job.digest);
  const video=path.join(dir,'preview.mp4'),qaPath=path.join(dir,'qa.json');
  for(const p of [video,qaPath])if(await fs.realpath(p)!==p||!(await fs.lstat(p)).isFile())fail('preview-output-boundary');
  const qaStat=await fs.stat(qaPath);if(qaStat.size>256*1024)fail('preview-qa-too-large');
  const qa=JSON.parse(await fs.readFile(qaPath,'utf8')),preview=await digestFile(video),qaRef=await digestFile(qaPath);
  if(!preview.bytes||preview.bytes>128*1024*1024||qa.schemaVersion!==1||qa.operation!=='current-private-preview'||qa.releaseDigest!==job.sourceRevision||
   qa.snapshotDigest!==job.snapshotDigest||qa.sharedAssetsManifestSha256!==job.sharedAssetsManifestSha256||qa.jobDigest!==job.digest||qa.id!==job.id||qa.language!==job.language||qa.previewSha256!==preview.sha256||
   qa.previewBytes!==preview.bytes||qa.fullDecode!==true||qa.technicalVerdict!=='PASS'||qa.visualVerdict!=='HOLD'||qa.publicationAuthorized!==false)fail('preview-receipt-invalid');
  await checkAuth(authorize,job,fence,deadlineMs);
  for(const [role,file,h] of [['preview',video,preview],['qa',qaPath,qaRef]]){
   // Stream only fixed output; trusted private receiver must rehash and store
   // immutable bytes + fenced job proof. Returned object is not public URL.
   await checkAuth(authorize,job,fence,deadlineMs);
   const stored=await storeArtifact({ownerId:job.ownerId,jobDigest:job.digest,epoch:job.epoch,fence,deadlineMs,role,...h,stream:createReadStream(file)});
   if(stored?.ownerId!==job.ownerId||stored.jobDigest!==job.digest||stored.fence!==fence||stored.role!==role||stored.sha256!==h.sha256||stored.bytes!==h.bytes)fail('preview-storage-unverified');
  }
  await checkAuth(authorize,job,fence,deadlineMs);
  return{state:'prepared-private-preview',jobDigest:job.digest,sourceRevision:job.sourceRevision,snapshotDigest:job.snapshotDigest,ownerId:job.ownerId,epoch:job.epoch,fence,
   preview,qa:qaRef,technicalVerdict:'PASS',visualVerdict:'HOLD',publicationAuthorized:false};
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
}
