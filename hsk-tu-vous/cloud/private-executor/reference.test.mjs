import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {createPreviewServer,verifiedOutputs} from './serve.mjs';
import {decodeVerifiedReference,normalizeReference,REFERENCE_NAMES,REFERENCE_SOURCE,HISTORICAL_ARCHIVE} from './reference-manifest.mjs';
import {verifyBuild} from './build-proof.mjs';
const h=x=>createHash('sha256').update(x).digest('hex');
function sample() {
 const bytes=new Map(REFERENCE_NAMES.map(n=>[n,Buffer.from('synthetic fixture '+n)]));
 const slug='synthetic-review',prefix='parity/test-fixture/'+h('release-fixture')+'/';
 const paths=['content/episodes/'+slug+'.json',...['production-episode.json','cue-timeline.json','captions.srt'].map(x=>'review/'+slug+'/instagram/'+x),'public/generated/'+slug+'/instagram/voice.mp3','review/'+slug+'/instagram/video.mp4'];
 const files=REFERENCE_NAMES.map((name,i)=>{
  const v=bytes.get(name),base={name,relativePath:paths[i],bytes:v.length,sha256:h(v)};
  if(i<4)return {...base,key:prefix+name};
  const parts=[v.subarray(0,3),v.subarray(3)].map((part,index)=>({index,sha256:h(part),bytes:part.length,key:prefix+name.split('.')[0]+'.parts/'+('000'+index).slice(-4)+'-'+h(part)}));return {...base,parts};
 });
 const m={schemaVersion:1,state:'complete-private-reference-pack',sourceRevision:REFERENCE_SOURCE,sourceTreeClean:false,dirtySourceSha256:h('dirty-source'),approvalManifestSha256:h('approved'),canonicalContentHash:h('canonical'),authoredCanonicalHash:h('authored'),logicalFiles:6,storageObjectsBeforeManifest:8,verifiedEveryPart:true,verifiedWholeMedia:true,totalSourceBytes:files.reduce((s,f)=>s+f.bytes,0),files};
 const raw=Buffer.from(JSON.stringify(m));return{bytes,m,raw,manifestSha:h(raw)};
}
test('exact raw and parts verified; wrong content/path/order cannot be restored',async()=>{
 const {m,raw,manifestSha}=sample();const v=await decodeVerifiedReference(raw,manifestSha);assert.equal(v.files.length,6);assert.equal(v.files[4].parts.length,2);
 await assert.rejects(()=>decodeVerifiedReference(raw,h('other')));
 for(const mutate of [x=>x.files[0].relativePath='elsewhere',x=>x.files[4].parts.reverse(),x=>x.files[5].key='override',x=>x.totalSourceBytes++,x=>x.files[1].key+='x',x=>x.verifiedWholeMedia=false]){
   const n=structuredClone(m);mutate(n);assert.throws(()=>normalizeReference(n));
 }
});
test('build readiness reads actual assets and binaries, not environment self-reporting',async t=>{
 const dir=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-proof-test-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const project=path.join(dir,'hsk-tu-vous');
 const required=['scripts/render-platform-videos.mjs','src/index.ts','content/visual-system.json','public/branding/hsk-ai-logo-1024.png','public/sfx/live/manifest.json'];
 for(const n of required){const p=path.join(project,n);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,'synthetic-'+n)}
 const entries=required.map(n=>({path:n,bytes:Buffer.byteLength('synthetic-'+n),sha256:h('synthetic-'+n)}));
 const assets=Buffer.from(JSON.stringify({version:1,files:entries}));await fs.writeFile(path.join(dir,'assets.json'),assets);await fs.writeFile(path.join(dir,'runtime'),'binary-fixture');
 const release=JSON.stringify({version:1,sourceRevision:REFERENCE_SOURCE,archiveRevision:HISTORICAL_ARCHIVE,assetsManifestSha256:h(assets),runtimeFiles:[{path:'/runtime',bytes:14,sha256:h('binary-fixture')}]});await fs.writeFile(path.join(dir,'release.json'),release);
 assert.equal((await verifyBuild({bundle:dir,imageRoot:dir})).runtimeDigest,h(release));await fs.writeFile(path.join(project,required[0]),'different');await assert.rejects(()=>verifyBuild({bundle:dir,imageRoot:dir}));
});
test('private internal transport streams, seals inputs, polls idempotently and verifies output receipt',async t=>{
 const {bytes,raw,manifestSha}=sample();const scratch=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-edge-test-'));t.after(()=>fs.rm(scratch,{recursive:true,force:true}));
 let invocations=0;const build={ready:true,projectRoot:scratch,sourceRevision:REFERENCE_SOURCE,runtimeDigest:h('runtime'),assetsManifestSha256:h('assets')};
 const render=async({inputDir,outputDir,signal})=>{
  invocations++;assert.equal(signal.aborted,false);
  for(const [n,b] of bytes)assert.deepEqual(await fs.readFile(path.join(inputDir,n)),b);
  await new Promise(r=>setTimeout(r,35));const previewPath=path.join(outputDir,'output.mp4'),qaPath=path.join(outputDir,'qa.json');await fs.writeFile(previewPath,'synthetic preview; not a real render');await fs.writeFile(qaPath,JSON.stringify({schemaVersion:1,operation:'historical-reference-render',variant:'historical-off',technicalVerdict:'PASS',visualVerdict:'HOLD',previewSha256:h('synthetic preview; not a real render'),scope:'synthetic transport only',unusedUserText:'private unprojected payload',metrics:{frames:2,untrusted:'hidden string'},sourceRevision:REFERENCE_SOURCE,archiveRevision:HISTORICAL_ARCHIVE,inputSha256:Object.fromEntries([...bytes].map(([name,b])=>[name,h(b)]))}));return{previewPath,qaPath};
 };
 const server=createPreviewServer({scratch,approvedManifestSha:manifestSha,loadBuild:async()=>build,render});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r))});
 const base='http://127.0.0.1:'+server.address().port;
 const headers={'x-job-digest':h('job-a'),'x-manifest-sha256':manifestSha,'x-epoch':'1','x-fence':'1'};
 const put=(name,body,hh=headers)=>fetch(base+'/v1/preview/input?name='+name,{method:'PUT',headers:hh,body});
 const start=()=>fetch(base+'/v1/preview',{method:'POST',headers,body:JSON.stringify({variant:'historical-off'})});
 assert.deepEqual(await (await fetch(base+'/healthz')).json(),{ready:true,sourceRevision:REFERENCE_SOURCE,runtimeDigest:build.runtimeDigest,assetsManifestSha256:build.assetsManifestSha256});
 assert.equal((await put('voice.mp3',bytes.get('voice.mp3'))).status,409);
 assert.equal((await put('manifest.json',raw)).status,204);assert.equal((await put('manifest.json',raw)).status,204);
 assert.equal((await start()).status,409);assert.equal((await put('manifest.json',raw,{...headers,'x-fence':'2'})).status,409);
 assert.equal((await put('captions.srt',Buffer.alloc(bytes.get('captions.srt').length))).status,422);
 for(const [name,value] of bytes)assert.equal((await put(name,value)).status,204);
 assert.equal((await put('voice.mp3',bytes.get('voice.mp3'))).status,204);
 const started=await start();assert.equal(started.status,202);assert.equal((await started.json()).state,'running');
 const start2=await start();assert.ok([200,202].includes(start2.status));
 for(let i=0;i<100;i++){const cur=await start();if(cur.status===200)break;await new Promise(r=>setTimeout(r,10))}
 const rec=await (await start()).json();assert.equal(invocations,1);assert.equal(rec.state,'complete');
 for(const name of ['preview','qa']){const r=await fetch(base+'/v1/preview/output?name='+name,{headers});assert.equal(r.status,200);const b=Buffer.from(await r.arrayBuffer());assert.equal(h(b),rec[name].sha256);assert.equal(b.length,rec[name].bytes);assert.equal(r.headers.get('x-artifact-sha256'),h(b));if(name==='qa'){const value=JSON.parse(b);assert.equal(value.unusedUserText,undefined);assert.equal(value.scope,undefined);assert.deepEqual(value.metrics,{frames:2});assert.ok(!String(b).includes('hidden string'));}}
 assert.equal((await put('voice.mp3',bytes.get('voice.mp3'))).status,409);
});

test('a deadline during asynchronous evidence readback is terminal and serves no output',async t=>{
 const {bytes,raw,manifestSha}=sample(),scratch=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-deadline-test-'));t.after(()=>fs.rm(scratch,{recursive:true,force:true}));
 const d=h('job-b'),headers={'x-job-digest':d,'x-manifest-sha256':manifestSha,'x-epoch':'1','x-fence':'1'};
 let captured=false;
 const server=createPreviewServer({scratch,approvedManifestSha:manifestSha,timeoutMs:25,loadBuild:async()=>({ready:true,projectRoot:scratch,sourceRevision:REFERENCE_SOURCE,runtimeDigest:h('runtime'),assetsManifestSha256:h('assets')}),render:async()=>({}),captureOutputs:async()=>{captured=true;await new Promise(r=>setTimeout(r,65));return{preview:{sha256:h('v'),bytes:1},qa:{sha256:h('q'),bytes:1}}}});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r))});const url='http://127.0.0.1:'+server.address().port;
 for(const [name,body] of [['manifest.json',raw],...bytes])assert.equal((await fetch(url+'/v1/preview/input?name='+name,{method:'PUT',headers,body})).status,204);
 const start=()=>fetch(url+'/v1/preview',{method:'POST',headers,body:JSON.stringify({variant:'historical-off'})});
 assert.equal((await start()).status,202);await new Promise(r=>setTimeout(r,95));assert.ok(captured);
 const st=await start();assert.equal(st.status,422);assert.equal((await st.json()).reason,'render_deadline');
 assert.equal((await fetch(url+'/v1/preview/output?name=qa',{headers})).status,409);
});
