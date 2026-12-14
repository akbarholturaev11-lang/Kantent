import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {editorialPublicationFields,buildEditorialFeedback,editorialGuidance,zernioEditorialObservations} from './editorial-feedback.mjs';
import {mappingsFromPackage,mergeLedger} from './publication-ledger.mjs';
import {createHash} from 'node:crypto';

const policy={enabled:true,mode:'active',minimumViews:3000,minimumAgeHours:72,maximumInitialAttempts:2};
const publishedAt='2026-12-10T00:00:00Z', observedAt='2026-12-14T00:00:00Z',asOf=new Date(observedAt);
const h='a'.repeat(64),other='b'.repeat(64);
const mk=(suffix,extra={})=>{
  const id='lesson-'+suffix;
  const e={id,platform:'instagram',accountId:'mock-account',language:'ru',format:'lesson',scriptHash:suffix==='one'?h:other,hookId:'hook-'+suffix,hypothesisId:'visual-contrast',...extra};
  const p={content:{id,type:e.format,language:e.language,sourceHash:h},platform:e.platform,accountId:e.accountId,
    accountUsername:'mock-user',zernioPostId:'fake_z_'+suffix,platformPostId:'fake_n_'+suffix,approvedVideoSha256:h,videoSha256:h,
    status:'published',publishedAt,approvedAt:'2026-12-09T00:00:00Z',verifiedAt:publishedAt,
    source:{provider:'Zernio',endpoint:'Zernio GET /v2/posts/{id}'}};
  return {...p,...editorialPublicationFields(e,p,{auditVerified:true})};
};
const read=(p,views,organicViews=null)=>({platform:p.platform,accountId:p.accountId,platformPostId:p.platformPostId,zernioPostId:p.zernioPostId,
  accountUsername:p.accountUsername,publishedAt,observedAt,mediaType:'video',window:'lifetime',
  source:{provider:'Zernio',endpoint:'analytics_get_analytics',providerMetricUpdatedAt:observedAt,syncedAt:observedAt,syncStatus:'synced',stale:false},
  metrics:{views,organicViews,reach:null,likes:null,comments:null,saves:null,shares:null,avgWatchMs:null,skipRatePercent:null,durationSeconds:31}});
const result=(orders,metrics)=>buildEditorialFeedback({orders,metrics,policy,asOf});
test('exact native + Zernio post/destination IDs and maturity required',()=>{
  const p=mk('one'), good=read(p,1800);
  for(const obs of [{...good,zernioPostId:'foreign'}, {...good,accountId:'foreign'},
    {...good,isAd:true},{...good,pinned:true},{...good,metrics:{...good.metrics,views:null}},
    {...good,source:{...good.source,syncStatus:'pending'}},{...good,source:{...good.source,stale:true}},
    {...good,source:{...good.source,providerMetricUpdatedAt:'2026-12-12T23:59:59Z'}}]){
    const [x]=result([p],[obs]);assert.equal(x.decision,'await-data');assert.equal(x.attempts[0].views,null);
  }
  const old={...p,publishedAt:'2026-11-18T00:00:00Z',approvedAt:'2026-11-17T00:00:00Z',verifiedAt:'2026-11-18T00:00:00Z'};
  const late={...good,publishedAt:old.publishedAt};
  assert.equal(result([old],[late])[0].decision,'await-data');
  const lateHit={...late,metrics:{...late.metrics,views:105000,organicViews:101000}};
  assert.deepEqual(result([old],[lateHit])[0].attempts[0].organicMilestones,[10000,50000,100000]);
  assert.equal(result([old],[lateHit])[0].attempts[0].decisionViews,null);
  assert.equal(result([p],[{...good,source:{...good.source,stale:undefined}}])[0].decision,'await-data');
  assert.equal(result([p],[good])[0].decision,'retry-new-topic');
  assert.equal(result([p],[good,good])[0].attempts.length,1);
});
test('stop only two distinct lesson misses in same destination; winning evidence suggests a fresh-topic retest',()=>{
  const p=mk('one'), q=mk('two'), diff=mk('two',{accountId:'other-account'});
  assert.equal(result([p,q],[read(p,100),read(q,200)])[0].decision,'retire-hypothesis');
  const earlyAt='2026-12-03T00:00:00Z', earlyMeasured='2026-12-07T00:00:00Z';
  const early={...p,publishedAt:earlyAt,approvedAt:'2026-12-02T00:00:00Z',verifiedAt:earlyAt};
  const snap=read(p,100);
  const first={...snap,publishedAt:earlyAt,observedAt:earlyMeasured,source:{...snap.source,syncedAt:earlyMeasured,providerMetricUpdatedAt:earlyMeasured}};
  assert.equal(result([early,q],[first,read(q,200)])[0].decision,'retire-hypothesis');
  assert.equal(result([early,q],[{...first,observedAt},read(q,200)])[0].decision,'await-data');
  assert.ok(result([p,diff],[read(p,100),read(diff,200)]).every(x=>x.decision==='retry-new-topic'));
  assert.equal(result([p,q],[read(p,100)])[0].decision,'await-data');
  assert.equal(result([p,q],[read(p,5000),read(q,200)])[0].decision,'retest-winning-mechanism');
});
test('organic milestone is unknown unless separately sourced; provider positives are never replaced with an inferred zero',()=>{
  const p=mk('one');
  assert.equal(result([p],[read(p,999999)])[0].attempts[0].organicMilestones,null);
  assert.deepEqual(result([p],[read(p,120000,100000)])[0].attempts[0].organicMilestones,[10000,50000,100000]);
  assert.deepEqual(result([p],[read(p,120000,55000)])[0].attempts[0].organicMilestones,[10000,50000]);
  assert.equal(result([p],[read(p,1,2)])[0].attempts[0].views,null);
});
test('raw Zernio export never turns isAd:false or ambiguous targeting into verified organic performance',()=>{
  const p=mk('one');
  const row={platform:p.platform,latePostId:p.zernioPostId,publishedAt,mediaType:'video',isAd:false,
    platforms:[{platform:p.platform,accountUsername:p.accountUsername,accountId:p.accountId,syncStatus:'synced',platformPostId:p.platformPostId}],
    analytics:{views:80000,lastUpdated:observedAt}};
  const observations=zernioEditorialObservations({result:JSON.stringify({overview:{dataStaleness:{staleAccountCount:0}},posts:[row,{...row,platforms:[...row.platforms,...row.platforms]}]})},{observedAt});
  assert.equal(observations.length,1);
  assert.equal(observations[0].source.stale,false);
  assert.equal(zernioEditorialObservations({overview:{dataStaleness:{staleAccountCount:1}},posts:[row]},{observedAt})[0].source.stale,true);
  assert.equal(zernioEditorialObservations({posts:[row]},{observedAt})[0].source.stale,true);
  assert.equal(zernioEditorialObservations({posts:[{...row,platforms:[{...row.platforms[0],stale:false}]}]},{observedAt})[0].source.stale,false);assert.equal(result([p],observations)[0].attempts[0].organicMilestones,null);
});
test('local writing brief blocks same-topic retry and obsolete same-cohort hypothesis',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'editorial-feedback-'));
  try{
    const dir=path.join(root,'content','feedback');
    fs.mkdirSync(path.join(dir,'observations'),{recursive:true});
    const p=mk('one'),q=mk('two');
    const write=(f,v)=>fs.writeFileSync(f,JSON.stringify(v));
    write(path.join(root,'content','hook-lab.json'),{policy:{discoveryPilot:policy}});
    write(path.join(dir,'publications.json'),{records:[p]});
    write(path.join(dir,'observations','readback.json'),{observations:[read(p,200),read(q,600)]});
    assert.equal(editorialGuidance(p.editorialProvenance,root,{asOf}).blocked,true);
    const target={...p.editorialProvenance,id:'lesson-next'};
    assert.equal(editorialGuidance(target,root,{asOf}).decision,'retry-new-topic');
    write(path.join(dir,'publications.json'),{records:[p,q]});
    assert.equal(editorialGuidance(target,root,{asOf}).blocked,true);
    assert.equal(editorialGuidance({...target,platform:'youtube'},root,{asOf}).blocked,false);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('actual ledger requires exact audited status and forbids retroactive script attribution changes',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'editorial-receipt-'));
  try{
    const p=mk('one');
    const e={editorial:p.editorialProvenance,contentIdentity:p.content,ctaExperiment:{id:'cta-one'}};
    const contentHash=createHash('sha256').update(JSON.stringify(e)).digest('hex');
    const receipt={...p,accountName:p.accountUsername,contentIdentity:p.content,contentHash,ctaExperimentId:'cta-one',
      approvalConfirmed:true,resultVerifiedBy:p.source.endpoint};
    delete receipt.editorialProvenance;
    fs.writeFileSync(path.join(dir,'publications.json'),JSON.stringify({schemaVersion:1,records:[{platforms:[receipt]}]}));
    fs.writeFileSync(path.join(dir,'episode.json'),JSON.stringify(e));
    const status=fields=>fs.writeFileSync(path.join(dir,'status.json'),JSON.stringify({platformPackages:{instagram:{editorial:e.editorial,contentHash,videoSha256:h,...fields}}}));
    status({auditVerified:true,videoSha256:other});
    assert.equal(mappingsFromPackage(dir).mappings[0].editorialProvenance,undefined);
    status({auditVerified:true});
    const [mapping]=mappingsFromPackage(dir).mappings;
    assert.equal(mapping.editorialProvenance.scriptHash,h);
    const old={...mapping};delete old.editorialProvenance;
    assert.equal(mergeLedger({records:[old]},[mapping]).registry.records[0].editorialProvenance.scriptHash,h);
    assert.throws(()=>mergeLedger({records:[mapping]},[{...mapping,editorialProvenance:{...mapping.editorialProvenance,scriptHash:other}}]),/Conflicting audited/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
