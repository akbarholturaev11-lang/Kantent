import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {OWNER_NATIVE_ACTION_NAMES,loadOwnerNativeActionCandidate,executeOwnerNativeAction} from './current-owner-native-actions.mjs';
import {verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
import {lifecycleDigest,CAPABILITIES} from '../../scripts/cloud-lifecycle-registry.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),hash=x=>createHash('sha256').update(x).digest('hex'),ownerId='fixture-owner',epoch=1,sourceRevision='a'.repeat(64),requestId='z'.repeat(43),confirmedMs=Date.now();
const actor={verified:true,ownerId,epoch,scopes:['kantent.manage'],grantId:'fixture-grant',clientId:'fixture-client',resource:'https://fixture.invalid/mcp',deadlineMs:Date.now()+600000,tokenExpiryMs:Date.now()+600000};
const proof=async q=>({...q,verified:true,requestDigest:hash('synthetic local Passkey proof'),confirmedMs,grantId:actor.grantId,clientId:actor.clientId,resource:actor.resource});
async function callCanonical({workspace,name,args}){
 const child=spawn(process.execPath,['scripts/mcp-server.mjs'],{cwd:workspace,env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,LANG:'C.UTF-8',TZ:'Asia/Shanghai'},stdio:['pipe','pipe','pipe']});child.stderr.resume();
 const lines=createInterface({input:child.stdout});let id=0;const pending=new Map();
 lines.on('line',line=>{const m=JSON.parse(line),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}});
 const rpc=(method,params)=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:n,method,params})+'\n')});
 const timer=setTimeout(()=>{for(const p of pending.values())p.reject(Error('native stdio timeout'));child.kill('SIGKILL')},20000);
 try{await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'synthetic-owner-native',version:'1'}});child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');const r=await rpc('tools/call',{name,arguments:args});if(r.isError)throw Error(r.content[0].text);return r.structuredContent??JSON.parse(r.content[0].text)}finally{clearTimeout(timer);child.stdin.end();child.kill('SIGKILL');lines.close()}
}
async function fixture(t){
 const workspace=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-owner-native-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));
 for(const dir of ['scripts','content','src'])await fs.cp(path.join(root,dir),path.join(workspace,dir),{recursive:true});
 await fs.symlink(await fs.realpath(path.join(root,'node_modules')),path.join(workspace,'node_modules'),'dir');
 const put=async(p,o)=>fs.writeFile(path.join(workspace,p),JSON.stringify(o)),read=async p=>JSON.parse(await fs.readFile(path.join(workspace,p),'utf8'));
 async function input(name,args,paths){
  const entries=[];for(const p of paths){const b=await fs.readFile(path.join(workspace,p));entries.push({path:p,sha256:hash(b),bytes:b.length})}
  const manifest={version:1,ownerId,sourceRevision,entries},snapshotDigest=(await verifiedSnapshotWeb(manifest)).digest,toolDigest=await lifecycleDigest({name,ownerId,payload:args});
  return{workspace,manifest,job:{name,args,ownerId,epoch,snapshotDigest,digest:hash(JSON.stringify({toolDigest,snapshotDigest,sourceRevision,epoch}))},actor};
 }
 return{workspace,put,read,input};
}
test('cold import without any owner content, exact registry parity of eight actions',async t=>{
 const temp=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-owner-native-cold-'));t.after(()=>fs.rm(temp,{recursive:true,force:true}));
 for(const f of ['cloud/private-executor/current-owner-native-actions.mjs','cloud/private-executor/current-voice-approval.mjs','cloud/private-executor/current-final-approval.mjs','cloud/private-executor/owner-review-files.mjs','cloud/private-executor/current-final-usage.mjs','cloud/private-executor/canonical-snapshot-contract.mjs','cloud/private-executor/standalone-project-contract.mjs','scripts/current-static-source.mjs','scripts/cloud-lifecycle-registry.mjs','scripts/owner-analytics-contract.mjs']){
  const to=path.join(temp,f);await fs.mkdir(path.dirname(to),{recursive:true});await fs.copyFile(path.join(root,f),to);
 }
 const m=await import(pathToFileURL(path.join(temp,'cloud/private-executor/current-owner-native-actions.mjs')).href);
 assert.deepEqual([...m.OWNER_NATIVE_ACTION_NAMES].sort(),CAPABILITIES.filter(x=>x.canonical&&x.gate==='owner-exact-approval').map(x=>x.name).sort());
 assert.equal(OWNER_NATIVE_ACTION_NAMES.length,8);
});
test('original native TG model approval through exact dispatcher, reject changed proof/job/actor before writes',async t=>{
 const f=await fixture(t),p='content/locales/tg/voice-profile.json',profile=await f.read(p);
 await f.put(p,{...profile,status:'pending-owner-approval',modelDecisionRequired:true});
 const args={language:'tg',confirmation:'Tasdiqlayman',ttsModel:profile.ttsModel},input=await f.input('approve_voice_model_for_sample',args,[p]),c=await loadOwnerNativeActionCandidate(input);
 assert.equal(c.kind,'exact-voice-model-candidate-v1');assert.deepEqual(c.allowedEffects,[p]);assert.equal(c.publicationAuthorized,false);
 const bound={...input,job:{...input.job,exactApproval:{requestId,evidenceDigest:c.evidenceDigest}},verifyExactOwnerProof:proof,callCanonical};
 await assert.rejects(()=>executeOwnerNativeAction({...bound,verifyExactOwnerProof:async q=>({...await proof(q),grantId:'other'})}),/proof-origin/);
 await assert.rejects(()=>executeOwnerNativeAction({...bound,job:{...bound.job,exactApproval:{requestId,evidenceDigest:'0'.repeat(64)}}}),/candidate-changed/);
 await assert.rejects(()=>loadOwnerNativeActionCandidate({...input,actor:{...actor,ownerId:'other'}}),/grant-unverified/);
 await assert.rejects(()=>loadOwnerNativeActionCandidate({...input,job:{...input.job,digest:'0'.repeat(64)}}),/job-digest/);
 assert.equal((await f.read(p)).modelDecisionRequired,true);
 const r=await executeOwnerNativeAction(bound);assert.equal(r.value.profile.modelDecisionRequired,false);assert.equal(r.ownerProof.requestId,requestId);assert.equal(r.candidate.evidenceDigest,c.evidenceDigest);assert.equal(r.publicationAuthorized,false);
});
test('actual original CTA comparison and ledger writer through same exact approval dispatcher',async t=>{
 const f=await fixture(t),p='content/cta-lab.json',domain=await import(pathToFileURL(path.join(f.workspace,'scripts/cta-lab.mjs')).href);
 const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
 const sha=x=>hash(JSON.stringify(stable(x))),seed=await domain.readCtaLab(path.join(f.workspace,p)),lab={...structuredClone(seed),revision:0,experiments:[],readbacks:[],promotions:[]};
 const ctx={level:'HSK1',topic:'fixture',hookFormatId:'fixture-hook',voiceProfileId:'fixture-voice',voiceProvider:'fixture'};
 for(let i=0;i<6;i++){
  const copySnapshot={fixture:i<3?'baseline':'candidate'};
  lab.experiments.push({id:'fixture-cta-'+i,episodeId:'fixture-'+i,formatId:i<3?lab.baselineFormatId:'fixture-candidate',changedVariable:i<3?'baseline':'wording',registeredAt:'2026-12-18T08:00:00Z',copySnapshot,copyHash:sha(copySnapshot),offerId:'hsk-ai-profile-link-download-v1',primaryMetric:'profile-link-clickers-per-1000-views',keyword:'HSK',comparisonGroupId:'fixture',contextSnapshot:ctx});
  const a={language:'ru',experimentId:'fixture-cta-'+i,platform:'instagram',window:'24h',postReference:'fixture-post-'+i,publishedAt:'2026-12-20T08:00:00Z',capturedAt:'2026-12-21T08:00:00Z',videoDurationSeconds:31,metricDefinition:'Synthetic manual fixture profile click count',views:1000,profileLinkClickers:i<3?10:20,observationSource:'manual',publicationSource:'manual-reported'};
  lab.readbacks.push({...domain.createCtaReadback({lab,...a}),source:'agent-supplied-manual-observation',providerMetricsVerified:false});
 }
 await f.put(p,lab);const comparison=domain.summarizeCtaLab(lab).comparisons.find(x=>x.candidateFormatId==='fixture-candidate');assert.equal(comparison.decision,'eligible-for-owner-review');
 const args={language:'ru',candidateFormatId:'fixture-candidate',changedVariable:'wording',evidenceReadbackIds:comparison.evidenceReadbackIds,ownerWording:'Synthetic exact selection only'};
 const input=await f.input('promote_cta_pattern',args,[p]);const c=await loadOwnerNativeActionCandidate(input);
 assert.equal(c.kind,'verified-cta-pattern-readback-v1');assert.equal(c.presentation.length,0);assert.deepEqual(c.allowedEffects,[p]);
 await assert.rejects(()=>executeOwnerNativeAction({...input,verifyExactOwnerProof:proof}),/exact-proof-required/);assert.equal((await f.read(p)).revision,0);
 const out=await executeOwnerNativeAction({...input,job:{...input.job,exactApproval:{requestId,evidenceDigest:c.evidenceDigest}},verifyExactOwnerProof:proof});
 assert.equal(out.value.promotion.approvedBy,'owner-passkey');assert.equal(out.value.promotion.ownerQuotationVerified,false);assert.equal((await f.read(p)).revision,1);assert.equal(out.publicationAuthorized,false);
});
