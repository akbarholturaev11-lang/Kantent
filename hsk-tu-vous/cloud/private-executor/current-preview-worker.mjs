// Worker-side fixed current preview request, private chunk receiver and
// receipt-scoped manage-only retrieval. No public signed URL or re-encoding.
import {STANDALONE} from './standalone-project-contract.mjs';
import {hashBytes,verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
import {storeBoundedPreviewParts} from './verified-stream.mjs';
const enc=new TextEncoder(),H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=x=>{throw Error(x)};
export async function currentPreviewJobWeb({manifest,epoch,id,language}){
 const s=await verifiedSnapshotWeb(manifest);
 if(!Number.isSafeInteger(epoch)||epoch<0||typeof id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||!['ru','tg','uz'].includes(language))fail('preview-job-input');
 const shared=s.value.entries.filter(x=>!x.deleted&&/^public\/(?:branding|cta|sfx)\//.test(x.path));
 const sharedAssetsManifestSha256=await hashBytes(enc.encode(JSON.stringify(shared)));
 const request={tag:'current-preview-v1',ownerId:s.value.ownerId,epoch,id,language,sourceRevision:s.value.sourceRevision,snapshotDigest:s.digest,sharedAssetsManifestSha256};
 return {...request,digest:await hashBytes(enc.encode(JSON.stringify(request)))};
}
export async function saveCurrentPreview({job,fence,result,fetchOutput,store}){
 const standalone=job?.tag===STANDALONE;
 if((!standalone&&job?.tag!=='current-preview-v1')||result?.state!=='prepared-private-preview'||result.jobDigest!==job.digest||result.ownerId!==job.ownerId||
  result.epoch!==job.epoch||result.fence!==fence||result.sourceRevision!==job.sourceRevision||result.snapshotDigest!==job.snapshotDigest||
  result.technicalVerdict!=='PASS'||result.visualVerdict!=='HOLD'||result.publicationAuthorized!==false)fail('preview-runner-receipt');
 const artifacts={};
 for(const role of ['preview','qa']){
  const ref=result[role],maxBytes=role==='preview'?128*1024*1024:256*1024;
  if(!ref||!H(ref.sha256)||!Number.isSafeInteger(ref.bytes)||ref.bytes<1||ref.bytes>maxBytes)fail('preview-output-ref');
  const response=await fetchOutput(role,ref);
  if(!response.ok||response.headers.get('x-artifact-sha256')!==ref.sha256||response.headers.get('content-length')!==String(ref.bytes))fail('preview-output-ref');
  artifacts[role]=await storeBoundedPreviewParts({body:response.body,bytes:ref.bytes,sha256:ref.sha256,maxBytes,
   putPart:(part,bytes)=>store.putJobBlob(job,fence,{ownerId:job.ownerId,sha256:part.sha256,bytes})});
 }
 // QA file is independently decoded after the whole output stream proof. The
 // receipt must bind the actual returned preview, job and exact source assets.
 const qaRef=artifacts.qa;const qaBytes=new Uint8Array(qaRef.bytes);let offset=0;
 for(const part of qaRef.parts){const b=await store.readBlob(job.ownerId,part.sha256,part.bytes);qaBytes.set(b,offset);offset+=b.length}
 const qa=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(qaBytes));
 if(qa.schemaVersion!==1||qa.jobDigest!==job.digest||qa.releaseDigest!==job.sourceRevision||qa.snapshotDigest!==job.snapshotDigest||
  qa.previewSha256!==artifacts.preview.sha256||qa.previewBytes!==artifacts.preview.bytes||qa.fullDecode!==true||qa.technicalVerdict!=='PASS'||qa.visualVerdict!=='HOLD'||qa.publicationAuthorized!==false)fail('preview-qa-mismatch');
 if(standalone){
  if(qa.operation!=='standalone-private-preview'||qa.project!==job.project||qa.projectManifestSha256!==job.projectManifestSha256||qa.engine!==job.engine||qa.version!==job.version||!['PASS','HOLD'].includes(qa.checkVerdict))fail('standalone-qa-mismatch');
 }else if(qa.operation!=='current-private-preview'||qa.id!==job.id||qa.language!==job.language||qa.sharedAssetsManifestSha256!==job.sharedAssetsManifestSha256)fail('preview-qa-mismatch');
 // Current source pointer remains the exact prior immutable snapshot. Use the
 // same actual D1 active-fence/grant/epoch/CAS receipt commit (not source edit).
 return store.finishRead(job,fence,{state:'verified',sourceDigest:job.snapshotDigest,jobDigest:job.digest,value:{
  tag:job.tag,state:'verified-private-preview',sourceRevision:job.sourceRevision,snapshotDigest:job.snapshotDigest,...(standalone?{project:job.project,engine:job.engine,version:job.version,projectManifestSha256:job.projectManifestSha256,checkVerdict:qa.checkVerdict}:{id:job.id,language:job.language}),
  artifacts,technicalVerdict:'PASS',visualVerdict:'HOLD',publicationAuthorized:false}});
}
export async function currentPreviewPart({store,ownerId,digest,role,index}){
 if(!H(digest)||!['preview','qa'].includes(role)||!Number.isSafeInteger(index)||index<0||index>128)fail('preview-part-request');
 const receipt=await store.statusByDigest(digest);
 const value=receipt?.value;
 if(receipt?.state!=='committed'||receipt.receipt?.ownerId!==ownerId||!['current-preview-v1',STANDALONE].includes(value?.tag)||value.state!=='verified-private-preview')fail('preview-part-denied');
 const part=value.artifacts?.[role]?.parts?.[index];
 if(!part||part.index!==index||!H(part.sha256)||!Number.isSafeInteger(part.bytes)||part.bytes<1||part.bytes>1024*1024)fail('preview-part-missing');
 const bytes=await store.readBlob(ownerId,part.sha256,part.bytes);
 if(bytes.length!==part.bytes||await hashBytes(bytes)!==part.sha256)fail('preview-part-integrity');
 return {part,role,whole:{sha256:value.artifacts[role].sha256,bytes:value.artifacts[role].bytes},bytes};
}
