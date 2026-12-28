import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {createHash} from 'node:crypto';
import {exactTechnicalReview,ownerReviewItem,OWNER_REVIEW_CHANNEL} from './owner-review-files.mjs';
const run=promisify(execFile),sha=x=>createHash('sha256').update(x).digest('hex');
test('the exact original review channel fully decodes silent A/V but never asserts that the owner saw or visually accepted it',async t=>{
 const dir=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-review-tech-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'video.mp4');
 await run('ffmpeg',['-nostdin','-loglevel','error','-f','lavfi','-i','color=s=120x160:r=12:d=0.5','-f','lavfi','-i','anullsrc=r=16000:cl=mono','-t','0.5','-threads','1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',file]);
 const data=await fs.readFile(file),f={path:'video.mp4',sha256:sha(data),bytes:data.length},bind={ownerId:'fixture',mediaDigest:sha('fixture files'),targetDigest:sha('fixture target')};
 const q=await exactTechnicalReview(dir,bind,{video:f});assert.equal(q.fullDecode,true);assert.equal(q.visualVerdict,'AWAITING_OWNER_REVIEW');assert.equal(q.exactMediaPresented,false);assert.match(q.receiptDigest,/^[a-f0-9]{64}$/);
 assert.equal((await exactTechnicalReview(dir,bind,{video:f})).receiptDigest,q.receiptDigest);
 assert.equal(ownerReviewItem('video','instagram',f).mime,'video/mp4');assert.throws(()=>ownerReviewItem('video','instagram',{...f,path:'x.html'}));
 assert.equal(typeof OWNER_REVIEW_CHANNEL,'symbol');assert.equal(JSON.stringify({ownerReviewChannel:OWNER_REVIEW_CHANNEL}),'{}');
 await fs.writeFile(file,Buffer.alloc(data.length));await assert.rejects(()=>exactTechnicalReview(dir,bind,{video:f}));
});
