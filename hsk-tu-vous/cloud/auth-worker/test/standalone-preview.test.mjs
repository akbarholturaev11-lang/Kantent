import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {Miniflare} from 'miniflare';
import {fileURLToPath} from 'node:url';
import {planVerifiedArchive} from '../../private-executor/canonical-archive-import.mjs';
import {standalonePath,STANDALONE_PROJECTS} from '../../private-executor/standalone-project-contract.mjs';
import {standaloneJobWeb} from '../../private-executor/standalone-preview-job.mjs';
import {deriveWorkingSet} from '../../private-executor/current-working-set.mjs';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {PrivateCurrentController} from '../../private-executor/current-controller.mjs';
import {createCurrentHandler} from '../../private-executor/current-service.mjs';
import {hashBytes} from '../../private-executor/canonical-snapshot-contract.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),enc=new TextEncoder(),ownerId='kantent_owner',revision='a'.repeat(64),resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const candidate=process.env.KANTENT_TEST_HYPERFRAMES_ROOT??'/opt/kantent/hyperframes';
const chrome=process.env.KANTENT_TEST_HYPERFRAMES_CHROME??'/app/hsk-tu-vous/node_modules/.remotion/chrome-headless-shell/linux64/chrome-headless-shell-linux64/chrome-headless-shell';
const engines=Object.fromEntries(['0.8.107','0.8.148'].map(version=>[version,{cli:path.join(candidate,version,'node_modules/hyperframes/bin/hyperframes.mjs'),gsap:path.join(candidate,version,'node_modules/gsap/dist/gsap.min.js')}]));
const runtime={node:process.execPath,chromium:chrome,ffmpeg:'/usr/bin/ffmpeg',ffprobe:'/usr/bin/ffprobe',engines};
const available=await Promise.all([runtime.chromium,...Object.values(engines).map(x=>x.cli)].map(p=>fs.access(p).then(()=>true).catch(()=>false))).then(a=>a.every(Boolean));
test('standalone fixed source/archive selectors exclude stale renders, runtime wrappers, arbitrary project and traversal',()=>{
 for(const id of STANDALONE_PROJECTS){assert.ok(standalonePath('videos/'+id+'/index.html'));assert.ok(standalonePath('videos/'+id+'/assets/voiceover/segment.wav'));assert.ok(standalonePath('videos/'+id+'/compositions/frames/scene.html'));
  for(const p of ['renders/stale.mp4','snapshots/old.png','.hyperframes/runtime-bin/ffmpeg','scripts/gemini-narration.mjs','assets/../../etc/passwd','assets/arbitrary.js','.env'])assert.equal(standalonePath('videos/'+id+'/'+p),false);}
 assert.equal(standalonePath('videos/unknown/index.html'),false);
});
test('active archive restores only exact primary standalone project source/asset paths, not other tree revisions or old renders',async()=>{
 const primary='a'.repeat(40),uzbek='b'.repeat(40),files=[];
 const row=(tree,sourceRevision,p,h)=>{const value={tree,sourceRevision,path:p,tier:'A',locale:'unspecified',sha256:h.repeat(64),bytes:5};files.push(value);return{path:p.replace(/^hsk-tu-vous\//,''),bytes:5,sha256:value.sha256}};
 row('primary',primary,'hsk-tu-vous/content/calendar.json','a');
 const shared=[row('primary',primary,'hsk-tu-vous/public/branding/hsk-ai-logo-1024.png','b'),row('primary',primary,'hsk-tu-vous/public/sfx/live/manifest.json','c')];
 for(const project of STANDALONE_PROJECTS){
  for(const p of ['index.html','package.json','hyperframes.json','compositions/scene.html','assets/a.wav'])row('primary',primary,'videos/'+project+'/'+p,'d');
  row('primary',primary,'videos/'+project+'/renders/stale.mp4','e');
  row('uzbek',uzbek,'videos/'+project+'/index.html','f');
  row('uzbek',uzbek,'videos/'+project+'/assets/foreign.wav','f');
 }
 const m={version:1,sourceManifestSha256:'a'.repeat(64),trees:[{id:'primary',sourceRevision:primary},{id:'uzbek',sourceRevision:uzbek}],files};
 const plan=await planVerifiedArchive({m,ownerId,archiveSha:'1'.repeat(64),releaseRevision:revision,selection:{tree:'primary',sourceRevision:primary,workingSet:'active-archive',supplements:[{tree:'uzbek',sourceRevision:uzbek}],locales:['ru-RU','uz-UZ'],episodeIds:[],sharedAssetsManifestSha256:await hashBytes(enc.encode(JSON.stringify(shared)))}});
 const entries=plan.manifest.entries.filter(x=>x.path.startsWith('videos/'));
 assert.equal(entries.length,15);assert.ok(entries.every(e=>e.sha256==='d'.repeat(64)&&!e.path.includes('foreign')&&!e.path.includes('/renders/')));
});
test('real pinned offline standalone HyperFrames synthetic previews via current private D1/R2/DO and same authenticated readback',{
 skip:!available
},async t=>{
 const mf=new Miniflare({workers:[{config:{name:'standalone-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'standalone-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',f),'utf8')).replace(/^--.*$/gm,'');for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture-credential','fixture-public').run();
 const deadline=Date.now()+600000;
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),deadline,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:deadline,deadlineMs:deadline,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:deadline,deadlineMs:deadline,scopes:owner.oauth.scopes};
 const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:revision}),entries=[];
 async function put(project,relative,text){const bytes=enc.encode(text),sha256=await hashBytes(bytes);await store.putBlob({ownerId,sha256,bytes});entries.push({path:'videos/'+project+'/'+relative,sha256,bytes:bytes.length})}
 const html=(await fs.readFile(path.join(root,'cloud/private-runner-image/synthetic-hyperframes.html'),'utf8')).replaceAll('width=320,height=180','width=1080,height=1920').replace('data-width="320" data-height="180"','data-width="1080" data-height="1920"').replaceAll('data-duration="1"','data-duration="0.2"').replace('duration:0.95','duration:0.19').replace('src="gsap.min.js"','src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"');
 // Synthetic declared original project shape, no private media or copyrighted music.
 for(const [project,version] of [['hsk-ai-explained','0.8.107'],['hsk-ai-voice-promo','0.8.148']]){
  await put(project,'package.json',JSON.stringify({name:project,private:true,type:'module',scripts:{check:'npx --yes hyperframes@'+version+' check',render:version==='0.8.148'?'node scripts/render.mjs':'npx --yes hyperframes@'+version+' render'}}));
  await put(project,'hyperframes.json',JSON.stringify({paths:{assets:'assets',blocks:'compositions',components:'compositions/components'}}));
  await put(project,'index.html',html);
  await put(project,'compositions/fixture.html','<template><div data-composition-id="fixture" data-width="1080" data-height="1920"></div></template>');
  await put(project,'assets/fixture.txt','Synthetic offline fixture, no audio.');
  if(version==='0.8.148')await put(project,'scripts/render.mjs',"// synthetic original command contract\n' hyperframes@0.8.148 ';'hyperframes@0.8.148';'--skill', 'product-launch-video';'--quality', 'high';'--fps', '30';");
 }
 const manifest={version:1,ownerId,sourceRevision:revision,entries},digest=await store.seed(manifest);
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-standalone-fixture-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 let handler;const data=new Map(),container={running:false,start(){this.running=true;handler=createCurrentHandler({root:local,release:async()=>({sourceRevision:revision,root,standaloneRuntime:runtime,runtime:{}})});},async destroy(){this.running=false;handler=null},async setInactivityTimeout(){},getTcpPort(){return{fetch:(u,i)=>handler(new Request(u,{...i,...(i?.body instanceof ReadableStream?{duplex:'half'}:{})}))}}};
 const ctx={container,storage:{async get(k){return data.get(k)},async put(k,v){data.set(k,structuredClone(v))},async delete(k){data.delete(k)},async setAlarm(){},async transaction(fn){return fn(this)}}};
 const env={KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:revision,JOBS:db,ARTIFACTS:bucket,PRIVATE_PREVIEW_STAGE:{}};
 const wrong=await standaloneJobWeb({manifest,epoch:1,project:'hsk-ai-explained'}),workingSet=await deriveWorkingSet({manifest,job:wrong,readMeta:()=>{throw Error('unexpected')}});
 const untrusted=createCurrentHandler({root:local,release:async()=>({sourceRevision:revision,standaloneRuntime:runtime,root,runtime:{}})});
 const denied=await untrusted(new Request('http://private/v1/current/init',{method:'POST',headers:{'x-job-digest':wrong.digest,'x-epoch':'1','x-fence':'1'},body:JSON.stringify({job:wrong,scope:'kantent.manage',manifest,workingSet,deadlineMs:deadline-1})}));assert.equal(denied.status,422);
 const c=new PrivateCurrentController(ctx,env);
 for(const [project,version] of [['hsk-ai-explained','0.8.107'],['hsk-ai-voice-promo','0.8.148']]){
  const queued=await c.enqueueStandalone(owner,{project,expectedSourceDigest:digest});assert.equal(queued.state,'queued');
  for(let i=0;i<500&&await c.active();i++){await c.tick();await new Promise(r=>setTimeout(r,60));}
  assert.equal(await c.active(),undefined);
  const result=await c.status(owner,queued.jobDigest,'kantent.manage');assert.equal(result.state,'committed');assert.equal(result.value.project,project);assert.equal(result.value.version,version);
  assert.equal(result.value.visualVerdict,'HOLD');assert.equal(result.value.publicationAuthorized,false);assert.equal((await store.current()).digest,digest);
  const part=await c.previewPart(owner,queued.jobDigest,'qa',0),qa=JSON.parse(new TextDecoder().decode(part.bytes));
  assert.equal(qa.fullDecode,true);assert.equal(qa.project,project);assert.equal(qa.decodedFrames,6);assert.equal(qa.audioExpected,false);assert.equal(qa.offlineSourceEdits.length,1);
  const preview=await c.previewPart(owner,queued.jobDigest,'preview',0);assert.ok(preview.bytes.length>0);
 }
});
