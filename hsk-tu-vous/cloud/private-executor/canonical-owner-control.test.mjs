import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {verifiedSnapshot} from './canonical-workspace.mjs';
import {prepareAuthorizedControlTask} from './canonical-owner-control.mjs';
import {CONTROL_STATE_PATH,controlPolicy} from './canonical-control-policy.mjs';
import {controlJobWeb,controlCycleAt,controlCycleDeadline} from './canonical-control-job.mjs';
import {CURRENT_STATIC_SOURCE_FILES} from '../../scripts/current-static-source.mjs';
import {commandIntent} from '../../scripts/ai-operations.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const sourceRevision='a'.repeat(64),ownerId='test-owner';
const hash=b=>createHash('sha256').update(b).digest('hex');
const fixedClock=()=>new Date();
function nextMonday(now){const d=new Date(now.valueOf()+8*3600000);d.setUTCHours(0,0,0,0);d.setUTCDate(d.getUTCDate()+((8-d.getUTCDay())%7||7));return d.toISOString().slice(0,10)}
async function fixture(t){
 const scratch=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'kantent-control-fixture-'));
 t.after(()=>fs.rm(scratch,{recursive:true,force:true}));
 const objects=new Map(),entries=[],written=[],loads=[],checks=[];
 const source=path.join(scratch,'release');await fs.mkdir(source);
 for(const n of ['scripts','src'])await fs.cp(path.join(root,n),path.join(source,n),{recursive:true});
 for(const n of ['package.json','package-lock.json','tsconfig.json','remotion.config.ts'])await fs.copyFile(path.join(root,n),path.join(source,n));
 for(const n of CURRENT_STATIC_SOURCE_FILES){await fs.mkdir(path.dirname(path.join(source,n)),{recursive:true});await fs.copyFile(path.join(root,n),path.join(source,n))}
 await fs.symlink(await fs.realpath(path.join(root,'node_modules')),path.join(source,'node_modules'),'dir');
 const jobs=path.join(scratch,'jobs');await fs.mkdir(jobs);

 function entry(path,value){
  const bytes=Buffer.from(JSON.stringify(value)),sha256=hash(bytes);
  objects.set(sha256,bytes);entries.push({path,sha256,bytes:bytes.length});
 }
 const now=fixedClock();
 entry('content/calendar.json',{timezone:'Asia/Shanghai',items:[{id:'synthetic-control',date:nextMonday(now),contentType:'lesson',episodeFile:'episodes/synthetic-control.json',status:'planned'}]});
 entry('content/publication-destinations.json',{videoDestinations:{ru:{platforms:{}},tg:{platforms:{}},uz:{platforms:{}}}});
 entry('content/weekly-autopilot.json',{run:{languages:['ru','tg','uz']},enabled:false,approval:{standingOwnerApproval:false},publishTimes:{default:{}}});
 entry('content/feedback/publications.json',{schemaVersion:1,records:[]});
 entry('content/hook-lab.json',{policy:{primaryDecisionWindow:'7d',earlySignalWindow:'24h',analysisLookbackDays:30,discoveryPilot:{enabled:false},minimumPostsPerFormat:3,minimumViewsPerPost:500}});
 const time=n=>new Date(now.valueOf()+n).toISOString();
 entry('review/.ai-control/outcomes/shop.json',{
  version:1,product:'shop',revision:1,from:time(-3600000),until:time(-120000),asOf:time(-60000),campaign:'synthetic-test',source:null,level:'campaign',
  counts:{requests:5,convertedRequests:null,sales:2,refunds:0,revenueMinor:1000,returnedMinor:0,costMinor:null},complete:true
 });
 const manifest={version:1,ownerId,sourceRevision,entries};
 const actor={verified:true,ownerId,epoch:2,grantId:'synthetic-grant',clientId:'synthetic-client',resource:'https://kantent-cloud.hsk-ai-shop.workers.dev/mcp',
 tokenExpiryMs:Date.now()+180000,deadlineMs:Date.now()+150000,scopes:['kantent.read','kantent.manage']};
 const authorize=async q=>{checks.push(q);return{...q,verified:true,scopes:actor.scopes,sourceVersionVerified:true}};
 const loadBlob=async(owner,h,n)=>{loads.push(h);assert.equal(owner,ownerId);const b=objects.get(h);assert.equal(b.length,n);return b};
 const storeBlob=async q=>{assert.equal(q.ownerId,ownerId);assert.equal(hash(q.bytes),q.sha256);written.push(q);objects.set(q.sha256,q.bytes);return {...q,bytes:q.bytes.length}};
 async function run(command,opts={}){
  const m=opts.manifest??manifest,job=opts.job??await controlJobWeb({args:{command},manifest:m,epoch:actor.epoch,cycle:controlCycleAt(controlPolicy({command}).intent)});
  return prepareAuthorizedControlTask({job,manifest:m,release:{sourceRevision,root:source},actor,fence:7,authorize,loadBlob,storeBlob,scratch:jobs,...opts});
 }
 return {manifest,actor,run,objects,written,loads,checks,authorize,loadBlob,storeBlob,scratch:jobs};
}
test('exact original grammar, no public source/owner claim and separate scopes',()=>{
 for(const [cmd,scope,action] of [
  ['Holat va sarf','kantent.read','status'],['FaQat tahlil qil','kantent.read','analytics'],['SHOP’ni tekshir','kantent.read','shop'],
  ['Qaysi video Pro olib keldi?','kantent.read','learning'],['TJ ishlarini to‘xtat.','kantent.manage','pause'],
  ['Davom et','kantent.manage','resume'],['keyingi haftani tayyorla','kantent.manage','week']
 ]){
  const p=controlPolicy({command:cmd});assert.equal(p.scope,scope);assert.equal(p.intent.action,action);assert.deepEqual(p.intent,commandIntent({source:'owner',command:cmd}));
 }
 for(const args of [{command:'Davom et',source:'owner'},{command:'Davom et',source:'authorized-owner-agent'},{command:'Davom et',ownerId},{command:'nashr qil'},{command:'Haftani tayyorla va yubor'},{command:'давом эт'},{command:''},{command:'a'.repeat(181)}])
   assert.throws(()=>controlPolicy(args));
});
test('actual native status/analytics/SHOP/learning return evidence and unavailable null, no writes',async t=>{
 const f=await fixture(t),actor={...f.actor,scopes:['kantent.read']};
 for(const [cmd,action] of [['Holat va sarf','status'],['Faqat tahlil qil','analytics'],['SHOP’ni tekshir','shop'],['Qaysi video Pro olib keldi','learning']]){
  const r=await f.run(cmd,{actor});
  assert.equal(r.state,'verified');assert.equal(r.value.action,action);
  assert.equal(r.value.readOnly,true);assert.equal(r.value.directQuoteVerified,false);assert.equal(r.value.authority,'authorized-owner-agent');
  assert.equal(r.value.publicationAuthorized,false);assert.equal(r.value.budget,0);assert.ok(r.value.freshnessUntilMs>Date.now());assert.ok(r.value.freshnessUntilMs<=Date.parse(r.value.observedAt)+60000);assert.equal(r.sourceDigest,verifiedSnapshot(f.manifest).digest);
  if(action==='status'){assert.equal(r.value.spend,null);assert.equal(r.value.usage,null);assert.deepEqual(r.value.paused,[])}
  if(action==='shop'){assert.equal(r.value.outcome.convertedRequests,null);assert.equal(r.value.outcome.conversion.value,null);assert.equal(r.value.outcome.marginMinor,null)}
  if(action==='learning'){assert.equal(r.value.outcome,null);assert.equal(r.value.reason,'verified-product-aggregate-required')}
  if(action==='analytics'){assert.equal(r.value.observations,0);assert.equal(r.value.products[1].outcome,null)}
 }
 assert.equal(f.written.length,0);assert.ok(f.checks.length>=12);assert.equal((await fs.readdir(f.scratch)).length,0);
});
test('native pause persists only exact state, restart read/resume and prepared not committed',async t=>{
 const f=await fixture(t);
 const paused=await f.run('UZ ishlarini to‘xtat');
 assert.equal(paused.state,'prepared');assert.equal(paused.value.remotePostsChanged,false);
 assert.deepEqual(paused.value.paused,['uz']);assert.equal(paused.receipt.delta.length,1);
 assert.equal(paused.receipt.delta[0].path,CONTROL_STATE_PATH);assert.equal(paused.receipt.delta[0].previous,null);
 assert.notEqual(paused.receipt.nextDigest,paused.receipt.snapshotDigest);assert.equal(paused.receipt.nextDigest,verifiedSnapshot(paused.next).digest);
 const read=await f.run('Holat',{manifest:paused.next,actor:{...f.actor,scopes:['kantent.read']}});
 assert.deepEqual(read.value.paused,['uz']);
 const unchanged=await f.run('UZ ishlarini to‘xtat',{manifest:paused.next});
 assert.equal(unchanged.receipt.delta.length,0);assert.equal(unchanged.receipt.nextDigest,paused.receipt.nextDigest);
 const resume=await f.run('Davom et',{manifest:paused.next});
 assert.equal(resume.state,'prepared');assert.deepEqual(resume.value.paused,[]);assert.equal(resume.receipt.delta[0].previous,paused.receipt.delta[0].sha256);
 assert.equal(f.written.length,2);assert.equal(f.manifest.entries.some(x=>x.path===CONTROL_STATE_PATH),false);
 assert.ok(f.written.every(x=>x.jobDigest&&x.fence===7&&x.scope==='kantent.manage'));
});
test('native next-week inventory state is restored and reused; no provider publication',async t=>{
 const f=await fixture(t),p=await f.run('Haftani tayyorla');
 assert.equal(p.state,'prepared');assert.equal(p.value.mode,'inventory');assert.equal(p.value.remotePostsChanged,false);
 assert.deepEqual(p.value.counts,{'source-required':9});assert.equal(p.receipt.delta.length,1);
 const b=JSON.parse(f.objects.get(p.receipt.delta[0].sha256));assert.equal(b.generation,3);assert.equal(Object.keys(b.jobs).length,3);
 const restored=await f.run('Haftani tayyorla',{manifest:p.next});
 const {observedAt:oldTime,...a}=p.value,{observedAt:newTime,...bValue}=restored.value;assert.deepEqual(bValue,a);assert.ok(newTime>=oldTime);assert.equal(restored.receipt.delta.length,0);assert.equal(restored.receipt.nextDigest,p.receipt.nextDigest);
});
test('mismatched actor, insufficient scope, foreign grant proof, fence, deadline, source mismatch fail before effects',async t=>{
 const f=await fixture(t),base=f.actor;
 const bad=[
  {actor:{...base,ownerId:'other-owner'}},{actor:{...base,epoch:3}},{actor:{...base,scopes:['kantent.read']}},
  {actor:{...base,deadlineMs:Date.now()-1}},{actor:{...base,deadlineMs:base.tokenExpiryMs+1}},{fence:0},
  {release:{root,sourceRevision:'b'.repeat(64)}},
  {authorize:async q=>({...q,grantId:'other-grant',verified:true,scopes:['kantent.manage'],sourceVersionVerified:true})},
  {authorize:async q=>({...q,fence:q.fence+1,verified:true,scopes:['kantent.manage'],sourceVersionVerified:true})},
  {authorize:async q=>({...q,verified:true,scopes:['kantent.manage'],sourceVersionVerified:false})}
 ];
 for(const o of bad)await assert.rejects(f.run('Davom et',o));
 const job=await controlJobWeb({args:{command:'Davom et'},manifest:f.manifest,epoch:base.epoch,cycle:'state'});
 await assert.rejects(f.run('Davom et',{job:{...job,digest:'c'.repeat(64)}}));
 await assert.rejects(f.run('Davom et',{job:{...job,args:{command:'Davom et',source:'owner'}}}));
 assert.equal(f.loads.length,0);assert.equal(f.written.length,0);
});
test('grant loss during restore/operation and foreign blob receipt cannot prepare a commit',async t=>{
 const f=await fixture(t);let n=0;
 await assert.rejects(f.run('UZ ishlarini to‘xtat',{authorize:async q=>++n===2?{...q,verified:false}:f.authorize(q)}),/control_owner_proof/);
 assert.equal(f.written.length,0);
 n=0;
 await assert.rejects(f.run('UZ ishlarini to‘xtat',{authorize:async q=>++n===f.manifest.entries.length*2+3?{...q,verified:false}:f.authorize(q)}),/control_owner_proof/);
 assert.equal(f.written.length,0);
 await assert.rejects(f.run('UZ ishlarini to‘xtat',{storeBlob:async q=>({...q,bytes:q.bytes.length,ownerId:'foreign'})}),/control_blob_receipt/);
 assert.equal((await fs.readdir(f.scratch)).length,0);
});
