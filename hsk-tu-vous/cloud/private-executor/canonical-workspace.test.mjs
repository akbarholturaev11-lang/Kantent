import {canonicalMcpNames} from '../../scripts/cloud-lifecycle-registry.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {canonicalAvailability,canonicalJob,verifiedSnapshot,prepareCanonicalTask,runCanonicalJob} from './canonical-workspace.mjs';
import {openOfflineSnapshotStore} from './canonical-snapshot-sqlite.mjs';
const sourceRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const revision='b'.repeat(64),ownerId='fixture-owner',epoch=2;
const fresh=()=>({version:1,ownerId,sourceRevision:revision,entries:[]});
const proof=async q=>({...q,verified:true,scopes:['kantent.read','kantent.manage'],sourceVersionVerified:true});
const args={date:'2026-12-28',language:'ru'};
test('all canonical names accounted for, no synthetic success for protected operations',()=>{
 const all=canonicalAvailability();assert.equal(all.find(x=>x.name==='record_zernio_publication').state,'implemented-private-snapshot');assert.equal(all.length,canonicalMcpNames.length);assert.equal(new Set(all.map(x=>x.name)).size,canonicalMcpNames.length);
 assert.equal(all.filter(x=>x.state==='implemented-private-snapshot').length,29);
 for(const n of ['generate_voice','import_voice_artifacts','record_cta_analytics','record_hook_analytics'])assert.equal(all.find(x=>x.name===n).state,'implemented-private-snapshot');
 assert.equal(all.filter(x=>x.state==='implemented-private-dispatch').length,9);assert.deepEqual(all.filter(x=>x.state==='blocked').map(x=>x.name).sort(),['get_studio_production','plan_studio_production','start_studio_production','verify_studio_production']);
 for(const n of ['approve_video_package','ai_control'])assert.equal(all.find(x=>x.name===n).state,'implemented-private-dispatch');
});
test('invalid snapshot paths, mixed owner and stale proof rejected before execution',async()=>{
 const m=fresh();for(const p of ['scripts/mcp-server.mjs','content/../scripts/a.json','review/.env.json','review/x/../../.env.txt','/tmp/a.json','review/x.mjs','content/visual-system.json','content/languages.json','content/creative-formats.json']){
  assert.throws(()=>verifiedSnapshot({...m,entries:[{path:p,bytes:1,sha256:'a'.repeat(64)}]}));}
 assert.throws(()=>verifiedSnapshot({...m,entries:[{path:'content/visual-system.json',deleted:true}]}));
 const job=await canonicalJob({name:'get_production_plan',args,manifest:m,epoch});
 const base={job,manifest:m,sourceRoot,sourceRevision:revision,loadBlob:()=>{throw Error('unexpected')}};
 await assert.rejects(()=>prepareCanonicalTask({...base,authorize:async q=>({...await proof(q),ownerId:'another'})}),/owner-proof-invalid/);
 await assert.rejects(()=>prepareCanonicalTask({...base,authorize:async q=>({...await proof(q),epoch:3})}),/owner-proof-invalid/);
 const protectedJob=await canonicalJob({name:'generate_voice',args,manifest:m,epoch});
 const held=await prepareCanonicalTask({...base,job:protectedJob,authorize:proof,onFreshVoice:()=>assert.fail('unconfigured provider must never be invoked')});
 assert.equal(held.state,'prepared');assert.equal(held.value.state,'blocked');assert.equal(held.value.reason,'fresh-voice-provider-not-enabled');
 assert.equal(held.value.providerRequests,0);assert.equal(held.value.publicationAuthorized,false);assert.deepEqual(held.receipt.delta,[]);assert.equal(held.receipt.nextDigest,held.receipt.snapshotDigest);
});
test('actual canonical stdio edit -> atomic private receipt -> process-reopen -> exact readback; stale writes blocked',async t=>{
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-canonical-test-'));
 t.after(()=>fs.rm(local,{recursive:true,force:true}));const file=path.join(local,'state.sqlite');
 const initial=fresh(),title='Synthetic snapshot draft edit for private runtime acceptance',prevHash=createHash('sha256').update(await fs.readFile(path.join(sourceRoot,'content/episodes/nihao-ma-vs-chifan-20261228.json'))).digest('hex');
 let store=openOfflineSnapshotStore(file);store.seed(initial,epoch);
 const j=await canonicalJob({name:'update_production_plan',args:{...args,title},manifest:initial,epoch});
 const stale=await canonicalJob({name:'update_production_plan',args:{...args,title:'Stale draft must not win'},manifest:initial,epoch});
 const run=(j,s=store)=>runCanonicalJob({store:s,job:j,sourceRoot,sourceRevision:revision,authorize:proof,scratch:local});
 const out=await run(j);assert.equal(out.state,'committed');assert.equal(out.value.episode.title,title);
 assert.equal(out.receipt.delta.length,2);assert.ok(out.receipt.delta.every(x=>x.path.startsWith('review/nihao-ma-vs-chifan-20261228/')));
 assert.equal((await run(stale)).reason,'stale-snapshot');
 const newHead=store.snapshot(ownerId);assert.equal(newHead.digest,out.receipt.nextDigest);store.close();
 // Reopen durable file: no in-memory workspace survives.
 store=openOfflineSnapshotStore(file);
 const replay=await run(j);assert.deepEqual(replay.receipt,out.receipt);
 const r=await canonicalJob({name:'get_production_plan',args,manifest:store.snapshot(ownerId).manifest,epoch});
 const read=await run(r);assert.equal(read.state,'verified');assert.equal(read.value.episode.title,title);
 assert.equal(createHash('sha256').update(await fs.readFile(path.join(sourceRoot,'content/episodes/nihao-ma-vs-chifan-20261228.json'))).digest('hex'),prevHash);
 store.changeEpoch(ownerId,epoch+1);
 assert.equal((await run(j)).reason,'stale-epoch');assert.equal((await run(r)).reason,'stale-epoch');store.close();
});
test('stale snapshot commit cannot overwrite a newer head (independent claims)',async t=>{
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-cas-test-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const s=openOfflineSnapshotStore(path.join(local,'db'));const m=fresh();s.seed(m,epoch);
 const a=await canonicalJob({name:'update_production_plan',args:{...args,title:'A'},manifest:m,epoch});
 const b=await canonicalJob({name:'update_production_plan',args:{...args,title:'B'},manifest:m,epoch});
 const ca=s.claim(a),cb=s.claim(b);assert.equal(ca.state,'claimed');assert.equal(cb.state,'claimed');
 const prep=async j=>prepareCanonicalTask({job:j,manifest:m,sourceRoot,sourceRevision:revision,authorize:proof,loadBlob:(...args)=>s.readBlob(...args),storeBlob:x=>s.putBlob(x),scratch:local});
 const ap=await prep(a),bp=await prep(b);s.commit(a,ca.fence,ap);
 assert.throws(()=>s.commit(b,cb.fence,bp),/stale-commit/);assert.equal(s.snapshot(ownerId).digest,ap.receipt.nextDigest);
 s.close();
});

test('all 13 supported native read operations execute canonical stdio, CTA registration preserves exact ledger',async t=>{
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-all-reads-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 const s=openOfflineSnapshotStore(path.join(local,'db'));s.seed(fresh(),epoch);
 const calls={recommend_skills:{task:'HSK lesson video'},get_weekly_content_plan:{date:args.date},get_content_experiments:{date:args.date},get_promo_plan:{id:'cafe-first-phrase-20261029'},preview_semantic_shots:{date:args.date},list_planned_dates:{},get_voice_profile:{},get_production_plan:args,get_video_status:{date:args.date},get_platform_cta_status:{},get_cta_learning_status:args,get_hook_learning_status:{},check_voice_environment:{}};
 let learning;
 for(const [name,input] of Object.entries(calls)){
  const j=await canonicalJob({name,args:input,manifest:s.snapshot(ownerId).manifest,epoch});
  const result=await runCanonicalJob({store:s,job:j,sourceRoot,sourceRevision:revision,authorize:proof,scratch:local});
  assert.equal(result.state,'verified',name);assert.ok(!JSON.stringify(result).includes(local),name);
  if(name==='get_cta_learning_status')learning=result.value;
 }
 const initial=s.snapshot(ownerId);const register=await canonicalJob({name:'register_cta_experiment',args:{...args,id:'fixture-cta-canonical-test',formatId:'unified-comment-hsk-v1',hypothesis:'Synthetic isolated draft experiment to test canonical source preservation only',acknowledgedCorrectionIds:learning.validation.activeCorrectionIds},manifest:initial.manifest,epoch});
 const result=await runCanonicalJob({store:s,job:register,sourceRoot,sourceRevision:revision,authorize:proof,scratch:local});
 assert.equal(result.state,'committed');assert.equal(result.value.registration.id,'fixture-cta-canonical-test');
 assert.ok(result.receipt.delta.some(x=>x.path==='content/cta-lab.json'));assert.notEqual(s.snapshot(ownerId).digest,initial.digest);s.close();
});
