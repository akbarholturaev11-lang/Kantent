import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {createHash} from 'node:crypto';import {execFileSync,spawn} from 'node:child_process';import {createInterface} from 'node:readline';import {fileURLToPath,pathToFileURL} from 'node:url';
import {verifiedSnapshotWeb} from '../private-executor/canonical-snapshot-contract.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {prepareCurrentZernioReadback,executeCurrentZernioReadback} from './current-zernio-readback.mjs';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),sha=x=>createHash('sha256').update(x).digest('hex'),ownerId='fixture-owner',epoch=1,sourceRevision=sha('release'),postId='1'.repeat(24);
async function callCanonical(workspace,name,args){
 const child=spawn(process.execPath,['scripts/mcp-server.mjs'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,HSK_CONTENT_LANGUAGE:'ru',LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:['pipe','pipe','pipe']});child.stderr.resume();
 const lines=createInterface({input:child.stdout});let seq=0;const pending=new Map();
 lines.on('line',line=>{const m=JSON.parse(line),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}});
 const rpc=(method,params)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')});
 const timer=setTimeout(()=>{for(const p of pending.values())p.reject(Error('native stdio timeout'));child.kill('SIGKILL')},15000);
 try{await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'synthetic-zernio-readback',version:'1'}});child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');const r=await rpc('tools/call',{name,arguments:args});if(r.isError)throw Error(r.content[0].text);return r.structuredContent??JSON.parse(r.content[0].text)}finally{clearTimeout(timer);child.stdin.end();child.kill('SIGKILL');lines.close()}
}
async function fixture(t){
 const w=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-zernio-readback-'));t.after(()=>fs.rm(w,{recursive:true,force:true}));
 for(const d of ['scripts','content','src'])await fs.cp(path.join(source,d),path.join(w,d),{recursive:true});
 await fs.symlink(await fs.realpath(path.join(source,'node_modules')),path.join(w,'node_modules'),'dir');
 const mod=n=>import(pathToFileURL(path.join(w,'scripts',n+'.mjs')).href),lib=await mod('lib'),cta=await mod('cta-lab'),dest=await mod('video-credentials');
 const date='2027-01-04',{item,episode}=await lib.getPlannedEpisode(date),id=item.id,lab=await cta.readCtaLab();delete episode.ctaExperiment;
 episode.learningFactSources=[{title:'Synthetic test',url:'https://example.test',checkedAt:'2026-12-26',supports:'Synthetic fixture'}];
 const record=cta.createCtaExperiment({lab,episode,id:'fixture-private-zernio',formatId:'unified-comment-hsk-v1',keyword:'HSK',hypothesis:'Synthetic fixture only; never a real publication.',acknowledgedCorrectionIds:cta.getActiveCtaCorrections(lab,{episodeId:id,formatId:'unified-comment-hsk-v1'}).map(x=>x.id)});lab.experiments.push(record);episode.ctaExperiment=cta.ctaExperimentMetadata(record);
 await fs.writeFile(path.join(w,'content/cta-lab.json'),JSON.stringify(lab));
 const folder=lib.reviewDir(id);await fs.mkdir(folder,{recursive:true});
 const status={stage:'rendered-pending-owner-approval',contentHash:lib.episodeContentHash(episode),ctaExperimentId:episode.ctaExperiment.id};
 await fs.writeFile(path.join(folder,'episode.json'),JSON.stringify(episode));await fs.writeFile(path.join(folder,'status.json'),JSON.stringify(status));
 execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=gray:size=160x90:rate=12','-t','0.5','-c:v','libx264','-pix_fmt','yuv420p',path.join(folder,'video.mp4')]);
 await fs.writeFile(path.join(folder,'captions.srt'),'1\n00:00:00,000 --> 00:00:00,500\nfixture\n');
 const caption='Synthetic final review only.';await fs.writeFile(path.join(folder,'post.md'),caption+'\n\nТема: Fixture\n');
 const route=dest.zernioTargetAccount('ru','instagram',{}),target={platform:'instagram',accountId:route.accountId,accountName:route.expectedUsername,caption,instagramSettings:{shareToFeed:true,isAiGenerated:true}};
 const publicationIntent={mode:'now',timezone:'Asia/Shanghai',platforms:[target]};
 const result=await callCanonical(w,'approve_video_package',{date,publicationIntent});assert.equal(result.approval.state,'approved-for-zernio-publishing');
 // Simulated old scheduled approval and already recorded provider ID. This
 // is fixture history only, no actual owner or real provider proof.
 const approvedAt=new Date(Date.now()-900000).toISOString(),scheduledFor=new Date(Date.now()-300000).toISOString(),publishedAt=new Date(Date.now()-200000).toISOString(),verifiedAt=new Date(Date.now()-400000).toISOString();
 const approval={...result.approval,approvedAt,publicationIntent:{...publicationIntent,mode:'scheduled',scheduledFor}};
 await fs.writeFile(path.join(folder,'approval.json'),JSON.stringify(approval));
 const old={platform:target.platform,accountId:target.accountId,accountName:target.accountName,postId,status:'scheduled',scheduledFor,verifiedAt,resultVerifiedBy:'Zernio GET /v1/posts/{id}'};
 // Actual original MCP recorder creates the prior immutable fixture receipt.
 await callCanonical(w,'record_zernio_publication',{date,platforms:[old]});
 const entries=[],blobs=new Map();for(const f of ['content/calendar.json','content/publication-destinations.json',...['status.json','episode.json','approval.json','publications.json','video.mp4','captions.srt','post.md'].map(x=>path.relative(w,path.join(folder,x)))]){
  const b=await fs.readFile(path.join(w,f));entries.push({path:f,bytes:b.length,sha256:sha(b)});blobs.set(sha(b),b)
 }
 const manifest={version:1,ownerId,sourceRevision,entries},snapshotDigest=(await verifiedSnapshotWeb(manifest)).digest;
 const args={date,platforms:[{...old,status:'failed',verifiedAt:'caller fabricated',resultVerifiedBy:'caller fabricated'}]},name='record_zernio_publication';
 const toolDigest=await lifecycleDigest({name,ownerId,payload:args}),digest=sha(JSON.stringify({toolDigest,snapshotDigest,sourceRevision,epoch}));
 const job={name,args,ownerId,epoch,snapshotDigest,digest},calls=[],guard=async a=>a.scope==='kantent.manage'&&a.ownerId===ownerId&&a.epoch===epoch&&a.fence===1&&a.jobDigest===digest&&a.snapshotDigest===snapshotDigest&&a.sourceRevision===sourceRevision;
 const options={job,manifest,fence:1,loadBlob:async(o,h,n)=>{assert.equal(o,ownerId);const b=blobs.get(h);assert.equal(b.length,n);return b},guard,destinationsSha256:entries.find(x=>x.path==='content/publication-destinations.json').sha256,env:{ZERNIO_RU_API_KEY:'fixture-no-real-secret'},
 fetcher:async(url,init)=>{calls.push([url,init.method]);assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');assert.equal(url,'https://zernio.com/api/v1/posts/'+postId);return Response.json({post:{_id:postId,status:'published',scheduledFor,publishedAt,content:caption,platforms:[{platform:target.platform,accountId:target.accountId,status:'published',platformPostId:'native-fixture'}]}})}};
 return {w,folder,approval,options,calls,publishedAt,guard,id,old};
}
test('Worker exact synthetic GET, native real original stdio scheduled→published, no caller or provider-create authority',async t=>{
 const f=await fixture(t),o=f.options;const before=await fs.readFile(path.join(f.folder,'publications.json'),'utf8');let nativeCalls=0;
 await assert.rejects(()=>prepareCurrentZernioReadback({...o,guard:async()=>false}),/denied/);
 await assert.rejects(()=>prepareCurrentZernioReadback({...o,destinationsSha256:sha('wrong')}),/denied/);
 await assert.rejects(()=>prepareCurrentZernioReadback({...o,job:{...o.job,epoch:2}}),/denied/);
 await assert.rejects(()=>prepareCurrentZernioReadback({...o,job:{...o.job,args:{...o.job.args,platforms:[{...f.old,postId:'3'.repeat(24)}]}}}),/denied/);
 assert.equal(f.calls.length,0);
 const envelope=await prepareCurrentZernioReadback(o);assert.equal(envelope.verifiedArgs.platforms[0].status,'published');assert.equal(envelope.verifiedArgs.platforms[0].publishedAt,f.publishedAt);assert.equal(f.calls.length,1);
 assert.equal(await fs.readFile(path.join(f.folder,'publications.json'),'utf8'),before);
 const execute={...o,envelope,callCanonical:async(name,args)=>{nativeCalls++;return callCanonical(f.w,name,args)}};
 await assert.rejects(()=>executeCurrentZernioReadback({...execute,guard:async()=>false}),/denied/);
 await assert.rejects(()=>executeCurrentZernioReadback({...execute,envelope:{...envelope,digest:sha('tamper')}}),/denied/);assert.equal(nativeCalls,0);
 const r=await executeCurrentZernioReadback(execute);assert.equal(nativeCalls,1);assert.equal(r.value.publicationDispatched,false);
 const changed=JSON.parse(await fs.readFile(path.join(f.folder,'publications.json'),'utf8'));assert.equal(changed.records[0].platforms[0].status,'published');
 assert.equal(changed.records[0].platforms[0].postId,postId);assert.equal(changed.records[0].platforms[0].platformPostId,'native-fixture');assert.equal(changed.records[0].platforms[0].resultVerifiedBy,'Zernio GET /v1/posts/{id}');
 assert.equal(r.allowedEffects.length,4);assert(!r.allowedEffects.some(x=>x.endsWith('approval.json')));assert.equal(r.value.reconciliationRequired,!!r.value.ledger?.needsReconciliation);
});

test('trusted current-job digest cannot make a forged post ID or missing prior receipt into authorization',async t=>{
 const f=await fixture(t),base=f.options;
 const rebind=async({args=base.job.args,manifest=base.manifest}={})=>{
  const snapshotDigest=(await verifiedSnapshotWeb(manifest)).digest,name=base.job.name,toolDigest=await lifecycleDigest({name,ownerId,payload:args}),digest=sha(JSON.stringify({toolDigest,snapshotDigest,sourceRevision,epoch})),job={...base.job,args,snapshotDigest,digest};
  return {...base,job,manifest,guard:async a=>a.scope==='kantent.manage'&&a.jobDigest===digest&&a.snapshotDigest===snapshotDigest&&a.fence===1&&a.ownerId===ownerId&&a.epoch===epoch}
 };
 await assert.rejects(()=>rebind({args:{...base.job.args,platforms:[{...f.old,postId:'3'.repeat(24)}]}}).then(prepareCurrentZernioReadback),/denied/);
 await assert.rejects(()=>rebind({manifest:{...base.manifest,entries:base.manifest.entries.filter(e=>!e.path.endsWith('/publications.json'))}}).then(prepareCurrentZernioReadback),/denied/);
 await assert.rejects(()=>rebind({manifest:{...base.manifest,entries:base.manifest.entries.filter(e=>!e.path.endsWith('/video.mp4'))}}).then(prepareCurrentZernioReadback),/denied/);
 await assert.rejects(()=>prepareCurrentZernioReadback({...base,env:{ZERNIO_RU_API_KEY:'synthetic-first',ZERNIO_API_KEY:'synthetic-conflict'}}),/unverified/);
 assert.equal(f.calls.length,0);
});
