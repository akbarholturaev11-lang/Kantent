// Original owner workflow dispatch preparation, private trusted runtime only.
// This validates existing GitHub-review artifact bytes; it never uploads or
// fabricates GitHub provenance for newly produced private Cloud previews.
import {createHash} from 'node:crypto';
import {requestEnv,exactCaptionFromPostPreview} from '../../scripts/zernio-approved-publish.mjs';
import {APPROVAL_SENTENCES,validateApprovedIntent,selectApprovedArtifact,deterministicPostKey,assertCoverBytes} from '../../scripts/zernio-publication-core.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),sha=x=>createHash('sha256').update(x).digest('hex'),fail=()=>{throw Error('original_publication_dispatch_unverified')};
const authorityKeys=['ownerId','epoch','jobDigest','snapshotDigest','sourceRevision','scope','fence','actionDigest'];
const exactKeys=['review_run_id','language','platform','target_account_id','video_sha256','post_sha256','mode','approved_post_json','approval_confirmation'];
export async function prepareOriginalZernioDispatch({authority,inputs,loadVerifiedArtifact,verifyOwnerDispatchConsent,guard,env={},clock=Date.now}={}){
 if(!authority||Object.keys(authority).sort().join('|')!==[...authorityKeys].sort().join('|')||authority.scope!=='kantent.manage'||!H(authority.jobDigest)||!H(authority.snapshotDigest)||!H(authority.sourceRevision)||!Number.isSafeInteger(authority.fence)||authority.fence<1||
  !Number.isSafeInteger(authority.epoch)||authority.epoch<0||typeof authority.ownerId!=='string'||typeof guard!=='function'||await guard(authority)!==true||
  !inputs||Object.keys(inputs).sort().join('|')!==[...exactKeys].sort().join('|')||exactKeys.some(k=>typeof inputs[k]!=='string')||
  typeof loadVerifiedArtifact!=='function'||typeof verifyOwnerDispatchConsent!=='function')fail();
 // Preserve the original, separately mode-specific explicit publication
 // request. Approval of a video package alone is not approval to post it.
 const expectedAction=await lifecycleDigest({name:'schedule_approved_publication',ownerId:authority.ownerId,payload:inputs});
 if(expectedAction!==authority.actionDigest||await verifyOwnerDispatchConsent({...authority,actionDigest:expectedAction})!==true)fail();
 const raw=requestEnv({APPROVED_RUN_ID:inputs.review_run_id,APPROVED_LANGUAGE:inputs.language,APPROVED_PLATFORM:inputs.platform,
  APPROVED_ACCOUNT_ID:inputs.target_account_id,APPROVED_VIDEO_SHA256:inputs.video_sha256,APPROVED_POST_SHA256:inputs.post_sha256,
  APPROVED_MODE:inputs.mode,APPROVED_POST_JSON:inputs.approved_post_json,APPROVAL_CONFIRMATION:inputs.approval_confirmation});
 if(raw.confirmation!==APPROVAL_SENTENCES[raw.mode])fail();
 const approval=validateApprovedIntent(raw,env,clock());
 const artifact=await loadVerifiedArtifact({authority,runId:approval.runId,language:approval.language,platform:approval.platform});
 const {manifest,origin,videoBytes,postBytes,coverBytes}=artifact??{};
 const chosen=selectApprovedArtifact(manifest,approval);
 if(origin?.repository!=='akbarholturaev11-lang/Kantent'||origin?.path!=='.github/workflows/video-review.yml'||origin?.headBranch!=='main'||
  !['workflow_dispatch','schedule'].includes(origin?.event)||origin?.conclusion!=='success'||origin?.runId!==approval.runId||origin?.headSha!==manifest.sourceCommit||
  !Buffer.isBuffer(videoBytes)||videoBytes.length<8000||sha(videoBytes)!==approval.videoSha256||!Buffer.isBuffer(postBytes)||sha(postBytes)!==approval.postSha256||
  !chosen.coverRel||!Buffer.isBuffer(coverBytes)||exactCaptionFromPostPreview(postBytes)!==approval.content)fail();
 assertCoverBytes(coverBytes,approval);
 // Professional/new Expert remains outside legacy artifact dispatch by
 // original selectApprovedArtifact rule. No substitute destination/workflow.
 if(await guard(authority)!==true||await verifyOwnerDispatchConsent({...authority,actionDigest:expectedAction})!==true)fail();
 const value={version:1,authority,workflow:'zernio-approved-publish.yml',ref:'main',sourceCommit:manifest.sourceCommit,episodeId:manifest.episodeId,
  idempotencyKey:deterministicPostKey(manifest,approval),inputs};
 return {...value,digest:sha(JSON.stringify(value))};
}
