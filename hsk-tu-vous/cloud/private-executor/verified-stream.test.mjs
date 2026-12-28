import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {checkedByteStream,verifyStream,storeBoundedPreviewParts} from './verified-stream.mjs';
import {writeVerifiedFile} from './verified-file.mjs';
const size=19*1024*1024+12345,step=65536;
function stream(){let n=0;return new ReadableStream({pull(c){if(n===size)return c.close();const x=new Uint8Array(Math.min(step,size-n)).fill((n/step)%251);n+=x.length;c.enqueue(x)}})}
const h=createHash('sha256');for(let n=0;n<size;n+=step)h.update(Buffer.alloc(Math.min(step,size-n),(n/step)%251));const sha256=h.digest('hex');
test('19MiB+ exact stream: incrementally verify and private restore, reject corruption/partial/no overwrite',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-stream-test-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'synthetic.bin');
 assert.equal(await verifyStream(stream(),{bytes:size,sha256}),true);
 await writeVerifiedFile({file,source:checkedByteStream(stream(),{bytes:size,sha256}),bytes:size,sha256});
 assert.equal((await fs.stat(file)).size,size);
 const output=createHash('sha256');for await(const c of createReadStream(file))output.update(c);assert.equal(output.digest('hex'),sha256);
 await assert.rejects(()=>writeVerifiedFile({file,source:stream(),bytes:size,sha256}),/EEXIST/);
 await assert.rejects(()=>writeVerifiedFile({file:path.join(dir,'invalid.bin'),source:stream(),bytes:size,sha256:'0'.repeat(64)}),/private-file-hash/);
 await assert.rejects(fs.stat(path.join(dir,'invalid.bin')),e=>e.code==='ENOENT');
 await assert.rejects(()=>verifyStream(stream(),{bytes:size-1,sha256}),/stream-size/);
});
test('large preview chunked output: bounded per-part memory, exact whole digest and immutable part receipts',async()=>{
 const seen=[];
 const result=await storeBoundedPreviewParts({body:stream(),bytes:size,sha256,putPart:async(ref,bytes)=>{
  assert.ok(bytes.length<=1024*1024);assert.equal(createHash('sha256').update(bytes).digest('hex'),ref.sha256);seen.push(ref);return ref;
 }});
 assert.equal(result.bytes,size);assert.equal(result.sha256,sha256);assert.deepEqual(result.parts,seen);assert.equal(seen.reduce((n,x)=>n+x.bytes,0),size);assert.equal(seen.length,20);
 await assert.rejects(()=>storeBoundedPreviewParts({body:stream(),bytes:size,sha256:'0'.repeat(64),putPart:async(ref)=>ref}),/stream-integrity/);
});
