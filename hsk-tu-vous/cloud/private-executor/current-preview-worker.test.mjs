import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {currentPreviewJobWeb,saveCurrentPreview,currentPreviewPart} from './current-preview-worker.mjs';
const h=b=>createHash('sha256').update(b).digest('hex');
test('current preview private chunk contract (>16MiB) returns exact whole receipt and only exact named parts',async()=>{
 const manifest={version:1,ownerId:'fixture-owner',sourceRevision:'a'.repeat(64),entries:[]};
 const job=await currentPreviewJobWeb({manifest,epoch:1,id:'fixture-episode',language:'ru'}),fence=2;
 const preview=new Uint8Array(19*1024*1024+71).fill(17),previewSha=h(preview);
 const qa=new TextEncoder().encode(JSON.stringify({schemaVersion:1,operation:'current-private-preview',jobDigest:job.digest,id:job.id,language:job.language,releaseDigest:job.sourceRevision,snapshotDigest:job.snapshotDigest,sharedAssetsManifestSha256:job.sharedAssetsManifestSha256,previewSha256:previewSha,previewBytes:preview.length,fullDecode:true,technicalVerdict:'PASS',visualVerdict:'HOLD',publicationAuthorized:false}));
 const result={state:'prepared-private-preview',jobDigest:job.digest,sourceRevision:job.sourceRevision,snapshotDigest:job.snapshotDigest,ownerId:job.ownerId,epoch:job.epoch,fence,preview:{bytes:preview.length,sha256:previewSha},qa:{bytes:qa.length,sha256:h(qa)},technicalVerdict:'PASS',visualVerdict:'HOLD',publicationAuthorized:false};
 const blobs=new Map();let committed;
 const store={async putJobBlob(j,f,{ownerId,sha256,bytes}){assert.equal(j.digest,job.digest);assert.equal(f,fence);assert.equal(ownerId,job.ownerId);assert.equal(h(bytes),sha256);assert.ok(bytes.length<=1024*1024);blobs.set(sha256,bytes.slice());return{sha256,bytes:bytes.length}},
 async readBlob(owner,sha,n){assert.equal(owner,job.ownerId);const b=blobs.get(sha);assert.equal(b.length,n);return b},
 async finishRead(j,f,out){assert.equal(f,fence);committed={state:'committed',value:out.value,receipt:{ownerId:j.ownerId,jobDigest:j.digest}};return committed},
 async statusByDigest(d){return d===job.digest?committed:null}};
 const fetchOutput=(role,ref)=>new Response(role==='preview'?preview:qa,{headers:{'content-length':String(ref.bytes),'x-artifact-sha256':ref.sha256}});
 const out=await saveCurrentPreview({job,fence,result,fetchOutput,store});assert.equal(out.value.state,'verified-private-preview');assert.equal(out.value.publicationAuthorized,false);
 assert.equal(out.value.artifacts.preview.sha256,previewSha);assert.equal(out.value.artifacts.preview.parts.length,20);
 const part=await currentPreviewPart({store,ownerId:job.ownerId,digest:job.digest,role:'preview',index:19});assert.equal(part.bytes.length,71);assert.equal(part.whole.sha256,previewSha);
 await assert.rejects(()=>currentPreviewPart({store,ownerId:'another',digest:job.digest,role:'preview',index:0}),/preview-part-denied/);
 await assert.rejects(()=>saveCurrentPreview({job,fence,result:{...result,visualVerdict:'PASS'},fetchOutput,store}),/preview-runner-receipt/);
});
