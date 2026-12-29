import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {createHash} from 'node:crypto';import {execFileSync,spawn} from 'node:child_process';import {createInterface} from 'node:readline';import {fileURLToPath,pathToFileURL} from 'node:url';
import {verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';import {loadFinalPackageCandidate,executeFinalPackageApproval} from './current-final-approval.mjs';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),sha=x=>createHash('sha256').update(x).digest('hex'),ownerId='fixture-owner',epoch=1,sourceRevision=sha('release'),capability='approve_video_package';
async function callCanonical({workspace,name,args}){
 const child=spawn(process.execPath,['scripts/mcp-server.mjs'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:['pipe','pipe','pipe']});child.stderr.resume();
 const lines=createInterface({input:child.stdout});let seq=0;const pending=new Map();
 lines.on('line',line=>{const m=JSON.parse(line);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}});
 const rpc=(method,params)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')});
 const timer=setTimeout(()=>{for(const p of pending.values())p.reject(Error('native stdio timeout'));child.kill('SIGKILL')},15000);
 try{await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'synthetic-owner-voice',version:'1'}});child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');const r=await rpc('tools/call',{name,arguments:args});if(r.isError)throw Error(r.content[0].text);return r.structuredContent??JSON.parse(r.content[0].text)}finally{clearTimeout(timer);child.stdin.end();child.kill('SIGKILL');lines.close()}
}

test('actual canonical final package dry-run hashes exact media, never approves until independent exact proof',async t=>{
 const w=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-final-owner-test-'));t.after(()=>fs.rm(w,{recursive:true,force:true}));
 for(const d of ['scripts','content','src'])await fs.cp(path.join(source,d),path.join(w,d),{recursive:true});
 await fs.symlink(await fs.realpath(path.join(source,'node_modules')),path.join(w,'node_modules'),'dir');
 const mod=async s=>import(pathToFileURL(path.join(w,'scripts',s+'.mjs')).href),lib=await mod('lib'),cta=await mod('cta-lab'),dest=await mod('video-credentials');
 const date='2027-01-04', {item,episode}=await lib.getPlannedEpisode(date),id=item.id,lab=await cta.readCtaLab();delete episode.ctaExperiment;
 episode.learningFactSources=[{title:'Synthetic test',url:'https://example.test',checkedAt:'2026-12-26',supports:'Synthetic fixture'}];
 const record=cta.createCtaExperiment({lab,episode,id:'fixture-private-final',formatId:'unified-comment-hsk-v1',keyword:'HSK',hypothesis:'Synthetic fixture only, no publication.',acknowledgedCorrectionIds:cta.getActiveCtaCorrections(lab,{episodeId:id,formatId:'unified-comment-hsk-v1'}).map(x=>x.id)});
 lab.experiments.push(record);episode.ctaExperiment=cta.ctaExperimentMetadata(record);
 await fs.writeFile(path.join(w,'content/cta-lab.json'),JSON.stringify(lab));
 const folder=lib.reviewDir(id);await fs.mkdir(folder,{recursive:true});const status={stage:'rendered-pending-owner-approval',contentHash:lib.episodeContentHash(episode),ctaExperimentId:episode.ctaExperiment.id};
 await fs.writeFile(path.join(folder,'episode.json'),JSON.stringify(episode));await fs.writeFile(path.join(folder,'status.json'),JSON.stringify(status));
 execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=gray:size=160x90:rate=12','-t','0.5','-c:v','libx264','-pix_fmt','yuv420p',path.join(folder,'video.mp4')]);
 await fs.writeFile(path.join(folder,'captions.srt'),'1\n00:00:00,000 --> 00:00:00,500\nfixture\n');
 const caption='Synthetic final review only.';await fs.writeFile(path.join(folder,'post.md'),caption+'\n\nТема: Fixture\n');
 const route=dest.zernioTargetAccount('ru','instagram',{}),args={date,publicationIntent:{mode:'now',timezone:'Asia/Shanghai',platforms:[{platform:'instagram',accountId:route.accountId,accountName:route.expectedUsername,caption,instagramSettings:{shareToFeed:true,isAiGenerated:true}}]}};
 const entries=[];for(const f of ['episode.json','status.json','video.mp4','post.md','captions.srt']){const b=await fs.readFile(path.join(folder,f));entries.push({path:path.relative(w,path.join(folder,f)),bytes:b.length,sha256:sha(b)})}
 const manifest={version:1,ownerId,sourceRevision,entries},snap=await verifiedSnapshotWeb(manifest),actionDigest=await lifecycleDigest({ownerId,name:capability,payload:args});
 const input={workspace:w,manifest,ownerId,epoch,sourceRevision,capability,args,snapshotDigest:snap.digest,actionDigest};
 const prove=async b=>({...b,receiptDigest:sha('fixture-only'),technicalVerdict:'PASS',visualVerdict:'PASS',fullDecode:true,exactMediaPresented:true});
 // This callback is a test double, never an actual owner presentation.
 await assert.rejects(()=>loadFinalPackageCandidate({...input,verifyPresentedQA:async b=>({...await prove(b),visualVerdict:'HOLD'})}),/final-independent-qa-required/);
 const c=await loadFinalPackageCandidate({...input,verifyPresentedQA:prove});assert.equal(c.kind,'final-platform-package-v1');assert.equal(c.publicationAuthorized,false);assert.equal(c.allowedEffects.length,5);
 await assert.rejects(()=>fs.access(path.join(folder,'approval.json')),e=>e.code==='ENOENT');assert.equal(JSON.parse(await fs.readFile(path.join(folder,'status.json'),'utf8')).stage,'rendered-pending-owner-approval');
 const originalSub=await fs.readFile(path.join(folder,'captions.srt'));await fs.appendFile(path.join(folder,'captions.srt'),'changed');await assert.rejects(()=>loadFinalPackageCandidate({...input,verifyPresentedQA:prove}),/final-archive-receipt/);
 await fs.writeFile(path.join(folder,'captions.srt'),originalSub);
 const candidateInput={...input,verifyPresentedQA:prove},requestId='x'.repeat(43),confirmedMs=Date.now(),proof=async q=>({...q,verified:true,requestDigest:sha('only synthetic owner proof'),confirmedMs});
 await assert.rejects(()=>executeFinalPackageApproval({candidateInput,requestId,verifyExactOwnerProof:async q=>({...await proof(q),actionDigest:sha('another action')}),callCanonical}),/final-owner-proof-invalid/);
 const result=await executeFinalPackageApproval({candidateInput,requestId,verifyExactOwnerProof:proof,callCanonical});assert.equal(result.value.approval.state,'approved-for-zernio-publishing');
 assert.equal(result.value.published,false);assert.equal(result.ownerProof.actionDigest,actionDigest);assert.equal(result.value.status.stage,'owner-approved-for-zernio-publishing');
 for(const p of result.allowedEffects)assert.equal((await fs.lstat(path.join(w,p))).isFile(),true);

});
