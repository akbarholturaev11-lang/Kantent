import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {readCtaLab,writeCtaLab,createCtaReadback,summarizeCtaLab} from '../../../scripts/cta-lab.mjs';
import {readHookLab,writeHookLab} from '../../../scripts/hook-lab.mjs';
import {validateOwnerAnalyticsArgs,ownerAnalyticsLedger,analyticsObservation} from '../../../scripts/owner-analytics-contract.mjs';
import {prepareOwnerAnalytics,ownerAnalyticsPromotionCandidate,analyticsObservationDigest,ownerAnalyticsPublicationEvidence} from '../../../scripts/owner-analytics-actions.mjs';
import {lifecycleDigest} from '../../../scripts/cloud-lifecycle-registry.mjs';
import {hashBytes,verifiedSnapshotWeb} from '../../private-executor/canonical-snapshot-contract.mjs';
import {createCanonicalD1Store} from '../../private-executor/canonical-d1-store.mjs';
import {stageOwnerExactApproval,confirmOwnerExactApproval,verifiedOwnerExactApproval} from '../src/owner-exact-approval.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const ownerId='kantent_owner',release='a'.repeat(64),snap='b'.repeat(64),contentHash='c'.repeat(64),resource='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp';
const enc=new TextEncoder(),now=Date.parse('2026-12-28T10:00:00Z');
const pub='2026-12-20T08:00:00Z',observed='2026-12-21T08:00:00Z',approved='2026-12-19T08:00:00Z',registered='2026-12-18T08:00:00Z';
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const sha=x=>createHash('sha256').update(JSON.stringify(stable(x))).digest('hex');
async function job(name,args,snapshotDigest=snap,exactApproval){
 const toolDigest=await lifecycleDigest({name,ownerId,payload:args});const digest=await hashBytes(enc.encode(JSON.stringify({toolDigest,snapshotDigest,sourceRevision:release,epoch:1})));
 return {ownerId,epoch:1,name,args,snapshotDigest,digest,...(exactApproval?{exactApproval}:{})};
}
async function ctaFixture(){
 const seed=await readCtaLab();
 const lab={...structuredClone(seed),revision:0,experiments:[],readbacks:[],promotions:[]};
 const ctx={level:'HSK1',topic:'fixture',hookFormatId:'fixture-hook',voiceProfileId:'fixture-voice',voiceProvider:'fixture'};
 for(let i=0;i<6;i++){
  const copySnapshot={fixture:i<3?'baseline':'candidate'};
  lab.experiments.push({id:'fixture-cta-'+i,episodeId:'fixture-'+i,formatId:i<3?lab.baselineFormatId:'fixture-candidate',changedVariable:i<3?'baseline':'wording',registeredAt:registered,copySnapshot,copyHash:sha(copySnapshot),
   offerId:'hsk-ai-profile-link-download-v1',primaryMetric:'profile-link-clickers-per-1000-views',keyword:'HSK',comparisonGroupId:'fixture',contextSnapshot:ctx});
 }
 for(let i=0;i<5;i++){const a=ctaArgs(i,i<3?10:20);lab.readbacks.push({...createCtaReadback({lab,...a}),source:'agent-supplied-manual-observation',providerMetricsVerified:false});}
 return lab;
}
const ctaArgs=(i=5,clicks=20)=>({language:'ru',experimentId:'fixture-cta-'+i,platform:'instagram',window:'24h',postReference:'fixture-post-'+i,publishedAt:pub,capturedAt:observed,
 videoDurationSeconds:31,metricDefinition:'Actual manual fixture profile click count',views:1000,profileLinkClickers:clicks,observationSource:'manual',publicationSource:'manual-reported'});
function ctaContext(lab,snapshotDigest=snap){const e=lab.experiments[5];return {snapshotDigest,sourceRevision:release,language:'ru',episodeId:e.episodeId,approval:{state:'approved-for-manual-publishing',approvedAt:approved,ctaExperimentId:e.id,ctaCopyHash:e.copyHash,contentHash},publications:{records:[]}}}
const episode={id:'fixture-hook',date:'2026-12-20',languageCode:'ru-RU',level:'HSK1',topic:'fixture',scenes:[{durationFrames:900}],hookExperiment:{id:'fixture-hook-v1',formatId:'fixture-hook-format',hypothesis:'Synthetic hook',primaryMetric:'three-second-hold-rate'}};
const epHash=createHash('sha256').update(JSON.stringify(episode)).digest('hex');
const hookArgs={language:'ru',date:episode.date,platform:'instagram-reels',window:'24h',publishedAt:pub,snapshotAt:observed,primaryMetric:'three-second-hold-rate',metricDefinition:'Synthetic dashboard hold rate',views:100,viewsAt3Seconds:50,observationSource:'manual',publicationSource:'manual-reported'};
const hookContext=(snapshotDigest=snap)=>({snapshotDigest,sourceRevision:release,language:'ru',episodeId:episode.id,item:{id:episode.id,date:episode.date},episode,status:{stage:'owner-approved-for-manual-publishing',contentHash:epHash},approval:{state:'approved-for-manual-publishing',approvedAt:approved,contentHash:epHash},publications:{records:[]}});
test('manual vs provider observations never infer missing metrics or trust client confirmation',async()=>{
 const lab=await ctaFixture(),a=ctaArgs(),j=await job('record_cta_analytics',a),ctx=ctaContext(lab);
 for(const extra of [{ownerConfirmedPublished:true},{ownerConfirmed:true},{providerReceipt:{}},{ownerId},{observationSource:'provider',publicationSource:'manual-reported'}])assert.throws(()=>validateOwnerAnalyticsArgs(j.name,{...a,...extra},{now}),/owner_analytics_input/);
 assert.equal(ownerAnalyticsLedger(j.name,a),'content/cta-lab.json');
 const m=await prepareOwnerAnalytics({job:j,sourceRevision:release,ledger:lab,context:ctx,now});
 assert.equal(m.value.readback.source,'agent-supplied-manual-observation');assert.equal(m.value.readback.providerMetricsVerified,false);assert.equal(m.value.readback.ownerObservationVerified,false);
 assert.equal(m.value.readback.publicationEvidence,'explicit-manual-publication-report-not-provider-verified');assert.equal(m.value.readback.downloads,null);
 const pArgs={...a,observationSource:'provider',publicationSource:'recorded-receipt',postReference:'d'.repeat(24)};
 const pJob=await job(j.name,pArgs),e=lab.experiments[5];
 const pCtx={...ctx,approval:{...ctx.approval,state:'approved-for-zernio-publishing'},publications:{records:[{contentHash,platforms:[{platform:'instagram',contentHash,ctaExperimentId:e.id,status:'published',approvalConfirmed:true,accountId:'fixture-account',zernioPostId:pArgs.postReference,videoSha256:'e'.repeat(64),approvedAt:approved,publishedAt:pub,verifiedAt:observed,resultVerifiedBy:'Zernio GET /v1/posts/{id}'}]}]}};
 await assert.rejects(()=>prepareOwnerAnalytics({job:pJob,sourceRevision:release,ledger:lab,context:pCtx,now}),/provider-evidence-unverified/);
 const publication=ownerAnalyticsPublicationEvidence({name:j.name,args:pArgs,context:pCtx,experiment:e,now});
 const evidence={kind:'zernio-verified-analytics-v1',ownerId,epoch:1,jobDigest:pJob.digest,snapshotDigest:snap,sourceRevision:release,actionDigest:await lifecycleDigest({name:pJob.name,ownerId,payload:pArgs}),
  publicationReceiptDigest:publication.digest,observationDigest:analyticsObservationDigest(pJob.name,pArgs),metrics:analyticsObservation(pJob.name,pArgs),rawProviderReceiptSha256:'f'.repeat(64),verifiedAt:observed};
 // Synthetic backend fixture ONLY: actual provider adapter is not registered.
 const v=await prepareOwnerAnalytics({job:pJob,sourceRevision:release,ledger:lab,context:pCtx,providerReceipt:evidence,now});
 assert.equal(v.value.readback.providerMetricsVerified,true);assert.equal(v.value.readback.ownerObservationVerified,false);
 assert.equal(v.value.readback.downloads,null);
 await assert.rejects(()=>prepareOwnerAnalytics({job:pJob,sourceRevision:release,ledger:lab,context:pCtx,providerReceipt:{...evidence,metrics:{...evidence.metrics,views:999}},now}),/provider-evidence-unverified/);
 const failCtx={...ctx,publications:{records:[{contentHash,ctaExperimentId:e.id,platforms:[{platform:'instagram',contentHash,ctaExperimentId:e.id,status:'failed',postId:a.postReference}]}]}};
 await assert.rejects(()=>prepareOwnerAnalytics({job:j,sourceRevision:release,ledger:lab,context:failCtx,now}),/publication-evidence/);
 const h=await prepareOwnerAnalytics({job:await job('record_hook_analytics',hookArgs),sourceRevision:release,ledger:{revision:0,ownerCorrections:[],readbacks:[]},context:hookContext(),now});
 assert.equal(h.value.readback.capturedAt,observed);assert.equal(h.value.readback.primaryMetricValue,50);assert.equal(h.value.readback.providerMetricsVerified,false);
 assert.equal(h.value.readback.averageViewDurationSeconds,null);
});
test('actual Workerd snapshot ledger writes via original canonical functions, exact promotion candidate and proof consumed once',async t=>{
 const mf=new Miniflare({workers:[{config:{name:'kantent-owner-analytics-local',compatibilityDate:'2026-12-17',
 manifest:{mainModule:'worker.mjs',modulesRoot:process.cwd(),modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("local-only")}}'}}},
 env:{JOBS:{type:'d1',id:'owner-analytics-local'},ARTIFACTS:{type:'r2'}}}}]});t.after(()=>mf.dispose());
 const db=await mf.getD1Database('JOBS'),bucket=await mf.getR2Bucket('ARTIFACTS');
 for(const f of ['0002_cloud_owner_auth.sql','0005_cloud_reference_preview.sql','0006_cloud_canonical_snapshots.sql','0007_cloud_owner_exact_approvals.sql','0008_exact_candidate_consumption.sql']){
  const sql=(await fs.readFile(path.join(root,'cloud/migrations',f),'utf8')).replace(/^--.*$/gm,'');
  for(const stmt of sql.split(/;\s*(?=CREATE |ALTER |$)/g).filter(s=>s.trim()))await db.prepare(stmt).run();
 }
 await db.prepare("INSERT INTO kantent_owner(id,credential_id,public_key,counter,consent_epoch) VALUES(?,?,?,0,1)").bind(ownerId,'fixture','fixture').run();
 const expiry=Date.now()+600000;
 await db.prepare("INSERT INTO kantent_owner_grants(id,owner,client_id,redirect_uri,resource,scope_json,created_ms,expires_ms,redeemed_ms) VALUES(?,?,?,?,?,?,?,?,?)").bind('fixture-grant',ownerId,'fixture-client','https://fixture.example.test/callback',resource,'["kantent.read","kantent.manage"]',Date.now(),expiry,Date.now()).run();
 const owner={verifiedOwner:true,ownerId,epoch:1,oauth:{grantId:'fixture-grant',clientId:'fixture-client',resource,expiresMs:expiry,deadlineMs:expiry,scopes:['kantent.read','kantent.manage']}};
 const actor={verified:true,ownerId,epoch:1,grantId:'fixture-grant',clientId:'fixture-client',resource,tokenExpiryMs:expiry,deadlineMs:expiry,scopes:owner.oauth.scopes};
 const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision:release}),env={JOBS:db,KANTENT_CURRENT_STAGE:'1',KANTENT_CURRENT_RELEASE_SHA256:release};
 const cta=await ctaFixture(),hook={...structuredClone(await readHookLab()),revision:0,readbacks:[]};
 const entries=[];
 // All actual test ledger/context values are synthetic, R2 hash-addressed and
 // loaded from the exact D1 current snapshot. No real provider or owner records.
 const fixtures={'content/cta-lab.json':cta,'content/hook-lab.json':hook,
  'review/fixture-5/approvals/fixture-cta-5.json':ctaContext(cta).approval,'review/fixture-5/publications.json':{records:[]},
  'content/calendar.json':{items:[hookContext().item]},'review/fixture-hook/episode.json':episode,'review/fixture-hook/status.json':hookContext().status,'review/fixture-hook/approval.json':hookContext().approval,'review/fixture-hook/publications.json':{records:[]}};
 for(const [p,v] of Object.entries(fixtures)){const bytes=enc.encode(JSON.stringify(v)),sha256=await hashBytes(bytes);await store.putBlob({ownerId,sha256,bytes});entries.push({path:p,sha256,bytes:bytes.length})}
 await store.seed({version:1,ownerId,sourceRevision:release,entries});
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'kantent-owner-analytics-test-'));t.after(()=>fs.rm(local,{recursive:true,force:true}));
 async function load(manifest,p){const e=manifest.entries.find(x=>x.path===p&&!x.deleted);assert.ok(e);return JSON.parse(new TextDecoder().decode(await store.readBlob(ownerId,e.sha256,e.bytes)));}
 async function context(head,name){
  const common={snapshotDigest:head.digest,sourceRevision:release,language:'ru'};
  if(name==='record_cta_analytics')return {...common,episodeId:'fixture-5',approval:await load(head.manifest,'review/fixture-5/approvals/fixture-cta-5.json'),publications:await load(head.manifest,'review/fixture-5/publications.json')};
  if(name==='record_hook_analytics')return {...common,episodeId:'fixture-hook',item:(await load(head.manifest,'content/calendar.json')).items[0],episode:await load(head.manifest,'review/fixture-hook/episode.json'),status:await load(head.manifest,'review/fixture-hook/status.json'),approval:await load(head.manifest,'review/fixture-hook/approval.json'),publications:await load(head.manifest,'review/fixture-hook/publications.json')};
  return common;
 }
 async function run(j,proof){
  const head=await store.current(),p=ownerAnalyticsLedger(j.name,j.args),ledger=await load(head.manifest,p);
  const claim=await store.claim(j);assert.equal(claim.state,'claimed');
  const prepared=await prepareOwnerAnalytics({job:j,sourceRevision:release,ledger,context:await context(head,j.name),ownerProof:proof,now:Date.now()});
  const file=path.join(local,p.split('/').at(-1));await fs.writeFile(file,JSON.stringify(ledger));
  const saved=await (j.name==='record_hook_analytics'?writeHookLab:writeCtaLab)(prepared.draft,file);
  assert.equal(prepared.validateSaved(saved),true);
  const body=new Uint8Array(await fs.readFile(file)),sha256=await hashBytes(body),entry={path:p,sha256,bytes:body.length};
  await store.putJobBlob(j,claim.fence,{ownerId,sha256,bytes:body});
  const old=head.manifest.entries.find(e=>e.path===p),next={...head.manifest,entries:head.manifest.entries.map(e=>e.path===p?entry:e)},nd=(await verifiedSnapshotWeb(next)).digest;
  const result=await store.commit(j,claim.fence,{state:'prepared',value:prepared.value,receipt:{version:1,ownerId,epoch:1,jobDigest:j.digest,snapshotDigest:head.digest,sourceRevision:release,nextDigest:nd,delta:[{...entry,previous:old.sha256}]},next});
  assert.deepEqual(result.receipt.delta.map(x=>x.path),[p]);assert.deepEqual((await store.claim(j)).result.receipt,result.receipt);return result;
 }
 const c=await job('record_cta_analytics',ctaArgs(),(await store.current()).digest),cr=await run(c);
 assert.equal(cr.value.readback.providerMetricsVerified,false);
 const h=await job('record_hook_analytics',hookArgs,(await store.current()).digest),hr=await run(h);assert.equal(hr.value.readback.capturedAt,observed);
 const head=await store.current(),ledger=await load(head.manifest,'content/cta-lab.json'),comparison=summarizeCtaLab(ledger).comparisons.find(x=>x.candidateFormatId==='fixture-candidate');assert.equal(comparison.decision,'eligible-for-owner-review');
 const a={language:'ru',candidateFormatId:'fixture-candidate',changedVariable:'wording',evidenceReadbackIds:comparison.evidenceReadbackIds,ownerWording:'Synthetic exact selection, not a direct quote.'};
 const unbound=await job('promote_cta_pattern',a,head.digest),ctx=await context(head,unbound.name);
 const candidate=await ownerAnalyticsPromotionCandidate({job:unbound,ledger,sourceRevision:release,context:ctx});
 await assert.rejects(()=>prepareOwnerAnalytics({job:unbound,sourceRevision:release,ledger,context:ctx}),/exact-owner-proof-required|exact_owner_proof_required|analytics-exact-owner-proof-required/);
 const ticket=await stageOwnerExactApproval({env,owner,capability:unbound.name,args:a,snapshotDigest:head.digest,loadVerifiedCandidate:async()=>candidate});
 // Synthetic locally-consumed real challenge fixture (WebAuthn route tested
 // independently). Not a fabricated live owner consent.
 const challenge='z'.repeat(43);await db.prepare("INSERT INTO kantent_owner_challenges(id,kind,expires_ms)VALUES(?,'consent',?)").bind(challenge,expiry).run();
 await confirmOwnerExactApproval(env,{requestId:ticket.requestId,requestDigest:ticket.requestDigest,epoch:1,challengeId:challenge},expiry);
 const verified=await verifiedOwnerExactApproval({env,owner,requestId:ticket.requestId,capability:unbound.name,args:a,snapshotDigest:head.digest,evidenceDigest:candidate.evidenceDigest});assert.ok(verified);
 const j=await job(unbound.name,a,head.digest,{requestId:ticket.requestId,evidenceDigest:candidate.evidenceDigest});
 const proof={requestId:ticket.requestId,evidenceDigest:candidate.evidenceDigest,actionDigest:candidate.actionDigest,snapshotDigest:head.digest,sourceRevision:release,requestDigest:verified.request_digest,confirmedMs:verified.confirmed_ms};
 const p=await run(j,proof);assert.equal(p.value.promotion.approvedBy,'owner-passkey');assert.equal(p.value.promotion.ownerQuotationVerified,false);assert.equal(p.receipt.exactApproval.requestId,ticket.requestId);
 const row=await db.prepare('SELECT consumed_job_digest FROM kantent_owner_exact_approvals WHERE request_id=?').bind(ticket.requestId).first();assert.equal(row.consumed_job_digest,j.digest);
});
