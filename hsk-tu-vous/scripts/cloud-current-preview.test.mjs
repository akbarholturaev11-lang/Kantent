import test from 'node:test';
import assert from 'node:assert/strict';
import {requireFreshGitMain,requireVerifiedCloudPreviewSource} from './git-freshness.mjs';
import {prepareCurrentPreview} from './cloud-current-preview.mjs';
import {currentPreviewJob,runCurrentPreviewTask} from '../cloud/private-executor/current-preview-task.mjs';
const now=Date.now(),releaseCommit='a'.repeat(40),releaseDigest='b'.repeat(64),snapshotDigest='c'.repeat(64),jobDigest='d'.repeat(64);
test('cloud-only Git readback injection binds exact release and remains private preview provenance',()=>{
 const expected={mode:'private-preview',releaseCommit,releaseDigest,snapshotDigest};
 const p={kind:'github-main-source-readback',releaseCommit,releaseDigest,snapshotDigest,remoteMainSha:'e'.repeat(40),remoteBranchSha:releaseCommit,mainAncestorVerified:true,branch:'preview-source',checkedAtMs:now};
 const result=requireFreshGitMain({cloudPreview:{expected,verifyGitHubSource:()=>p,now}});
 assert.equal(result.localHeadSha,releaseCommit);assert.equal(result.branchSafety,'cloud-private-preview-source-attested');assert.equal(result.publicationAuthorized,false);
 for(const x of [{...p,releaseCommit:'f'.repeat(40)},{...p,checkedAtMs:now-300001},{...p,snapshotDigest:'f'.repeat(64)},{...p,mainAncestorVerified:false},{...p,remoteBranchSha:'f'.repeat(40)},{...p,branch:'main'}])
   assert.throws(()=>requireVerifiedCloudPreviewSource({expected,verifyGitHubSource:()=>x,now}));
 assert.throws(()=>requireVerifiedCloudPreviewSource({expected,verifyGitHubSource:p,now}));
});
test('current preview request validates fixed episode/locale and rejects missing owner source evidence before work',async()=>{
 const manifest={version:1,ownerId:'fixture-owner',sourceRevision:releaseDigest,entries:[]};
 assert.throws(()=>currentPreviewJob({manifest,epoch:1,id:'../outside',language:'ru'}));
 const job=currentPreviewJob({manifest,epoch:1,id:'synthetic-not-imported',language:'ru'});
 assert.equal(job.tag,'current-preview-v1');
 await assert.rejects(()=>runCurrentPreviewTask({job,manifest,release:{sourceRevision:releaseDigest,root:'/unused'},fence:1,deadlineMs:Date.now()+10000,authorize:async q=>({...q,verified:true,scopes:['kantent.read'],sourceVersionVerified:true}),loadBlob:()=>{},storeArtifact:()=>{}}),/preview-owner-proof/);
});
test('real canonical preview preflight refuses missing imported voice/review package; no placeholder success',async()=>{
 await assert.rejects(()=>prepareCurrentPreview({id:'synthetic-current-preview-not-imported',language:'ru',releaseDigest,snapshotDigest,jobDigest,sharedAssetsManifestSha256:'b'.repeat(64),releaseCommit,gitProof:{expected:{releaseDigest,snapshotDigest:'f'.repeat(64),releaseCommit}}}),/preview-git-proof-job-mismatch/);
 await assert.rejects(()=>prepareCurrentPreview({id:'synthetic-current-preview-not-imported',language:'ru',releaseDigest,snapshotDigest,jobDigest,sharedAssetsManifestSha256:'b'.repeat(64)}),/preview-imported-voice-required|publication|source|review/i);
});
