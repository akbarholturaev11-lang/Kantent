import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {TRACKED_PLATFORMS,validatePublicationMapping} from './content-attribution.mjs';
import {validateObservation} from './feedback-analyzer.mjs';

const ROOT=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const hour=3600000;
const hash=/^[a-f0-9]{64}$/;
const slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const formats=['lesson','advertisement','series-part','expert'];
const time=s=>typeof s==='string'?Date.parse(s):NaN;
const fingerprint=(...a)=>JSON.stringify(a);
const cohort=x=>fingerprint(x.platform,x.accountId,x.language,x.format);
const family=x=>x.hypothesisId??x.hookId;
const milestones=[10000,50000,100000];

export function editorialPublicationFields(editorial,mapping,{auditVerified=false}={}){
  if(!auditVerified||!editorial||mapping.status!=='published'||validatePublicationMapping(mapping).length||
     !/^Zernio (?:posts_get|GET \/v[12]\/posts\/\{id\})$/.test(mapping.source.endpoint)||
     !mapping.platformPostId||!Number.isFinite(time(mapping.publishedAt))||
     time(mapping.publishedAt)<time(mapping.approvedAt)||time(mapping.publishedAt)>time(mapping.verifiedAt)||
     editorial.id!==mapping.content.id||editorial.platform!==mapping.platform||
     editorial.accountId!==mapping.accountId||editorial.language!==mapping.content.language||
     editorial.format!==mapping.content.type||!hash.test(editorial.scriptHash??'')||
     !slug.test(editorial.hookId??'')||
     (editorial.hypothesisId!=null&&!slug.test(editorial.hypothesisId)))return {};
  return {editorialProvenance:{id:editorial.id,platform:editorial.platform,accountId:editorial.accountId,
    language:editorial.language,format:editorial.format,scriptHash:editorial.scriptHash,hookId:editorial.hookId,
    ...(editorial.hypothesisId?{hypothesisId:editorial.hypothesisId}:{}),
    ...(typeof editorial.hook==='string'?{hook:editorial.hook}:{})}};
}

/** Accept only actual Zernio export rows with an unambiguous platform target.
 * Account-scoped normalized observation files also work. Counts remain provider
 * native. isAd===false labels the post, not the organic/boosted view split. */
export function zernioEditorialObservations(exported,{observedAt}={}){
  const payload=typeof exported?.result==='string'?JSON.parse(exported.result):exported;
  if(!Array.isArray(payload?.posts)||!Number.isFinite(time(observedAt)))throw Error('Zernio export needs posts and collection time');
  return payload.posts.flatMap(row=>{
    const candidates=(row.platforms??[]).filter(t=>t.platform===row.platform&&t.platformPostId&&t.accountId);
    if(candidates.length!==1)return [];
    const t=candidates[0], a=row.analytics??{};
    const scopeStale=payload.overview?.dataStaleness?.staleAccountCount;
    const targetFresh=t.stale===false||row.stale===false;
    // A report-wide stale account notice cannot clear the target unless
    // the provider affirmatively marks this row or target fresh.
    const stale=(!targetFresh&&scopeStale!==0)||row.stale===true||t.stale===true;
    return [{platform:t.platform,accountId:t.accountId,platformPostId:t.platformPostId,
      zernioPostId:row.latePostId??null,accountUsername:t.accountUsername,publishedAt:row.publishedAt,
      observedAt,window:'lifetime',mediaType:row.mediaType,
      source:{provider:'Zernio',endpoint:'analytics_get_analytics',syncedAt:a.lastUpdated,
        providerMetricUpdatedAt:a.lastUpdated,syncStatus:t.syncStatus,stale},
      metrics:{views:a.views??null,organicViews:a.organicViews??null,reach:a.reach??null,likes:a.likes??null,
        comments:a.comments??null,saves:a.saves??null,shares:a.shares??null,
        avgWatchMs:t.platform==='instagram'?a.igReelsAvgWatchTime??null:null,
        skipRatePercent:t.platform==='instagram'?a.reelsSkipRate??null:null,durationSeconds:a.videoDurationSeconds??null},
      isAd:row.isAd,pinned:row.isPinned??t.isPinned}];
  });
}
const count=n=>Number.isSafeInteger(n)&&n>=0;
function evaluate(post,o,now,window){
  if(validateObservation(o).length||o.mediaType&&o.mediaType!=='video'||o.isAd===true||o.pinned===true||
    o.source.stale!==false||o.source.syncStatus!=='synced'||o.window!=='lifetime')return null;
  const observed=time(o.observedAt),updated=time(o.source.providerMetricUpdatedAt),published=time(post.publishedAt);
  if(!Number.isFinite(updated)||observed>now||updated>observed||observed-updated>window.maxStaleHours*hour||
    updated-published<window.minimumAgeHours*hour||Math.abs(published-time(o.publishedAt))>60000)return null;
  if((o.content&&(o.content.id!==post.content.id||o.content.type!==post.content.type||o.content.language!==post.content.language||o.content.sourceHash!==post.content.sourceHash))||
     (o.episodeId&&o.episodeId!==post.content.id)||(o.videoSha256&&o.videoSha256!==post.videoSha256)||
     (o.creative?.scriptSha256&&o.creative.scriptSha256!==post.creative?.scriptSha256&&o.creative.scriptSha256!==post.editorialProvenance.scriptHash))return null;
  const views=o.metrics.views,organicViews=o.metrics.organicViews??null;
  if(!count(views)||(organicViews!=null&&(!count(organicViews)||organicViews>views)))return null;
  return {views,organicViews,updated,ageHours:(updated-published)/hour,
    decisionEligible:updated-published<=(window.minimumAgeHours+48)*hour,
    organicMilestones:organicViews==null?null:milestones.filter(v=>organicViews>=v)};
}

/** Independent per-destination hypotheses. Existing lesson 3K / 72h / retry-once
 * policy uses 72–120h snapshots, separate from the 10K+ verified organic target. Two misses stop
 * only the same registered hypothesis in the same cohort, on distinct topics. */
export function buildEditorialFeedback({orders,metrics,policy,asOf=new Date(),maxStaleHours=48}){
  const now=+asOf;
  if(!Number.isFinite(now)||!count(policy?.minimumViews)||policy.minimumViews<1||
    !Number.isFinite(policy.minimumAgeHours)||policy.minimumAgeHours<1||
    !Number.isSafeInteger(policy.maximumInitialAttempts)||policy.maximumInitialAttempts!==2||
    !Number.isFinite(maxStaleHours)||maxStaleHours<=0)throw Error('Invalid editorial feedback cutoff or discovery thresholds');
  const posts=new Map();
  for(const p of orders){
    const e=p.editorialProvenance;
    if(!e||!editorialPublicationFields(e,p,{auditVerified:true}).editorialProvenance||
       time(p.verifiedAt)>now||now-time(p.publishedAt)>30*24*hour)continue;
    const k=fingerprint(p.platform,p.accountId,p.platformPostId);
    if(posts.has(k))throw Error('Duplicate audited editorial publication key');
    posts.set(k,p);
  }
  const snapshots=new Map(), decisionSnapshots=new Map();
  for(const o of metrics){
    const k=fingerprint(o.platform,o.accountId??o.source?.providerAccountId,o.platformPostId);
    const p=posts.get(k);
    if(!p||o.zernioPostId!==p.zernioPostId)continue;
    const sample=evaluate(p,o,now,{minimumAgeHours:policy.minimumAgeHours,maxStaleHours});
    if(!sample)continue;
    const prev=snapshots.get(k);
    if(prev?.updated===sample.updated&&(prev.views!==sample.views||prev.organicViews!==sample.organicViews))
      throw Error('Conflicting Zernio snapshots for same post and timestamp');
    if(!prev||prev.updated<sample.updated)snapshots.set(k,sample);
    if(sample.decisionEligible){
      const earlier=decisionSnapshots.get(k);
      if(!earlier||earlier.updated<sample.updated)decisionSnapshots.set(k,sample);
    }
  }
  const groups=new Map();
  for(const [k,p] of posts){
    const e=p.editorialProvenance, groupKey=fingerprint(cohort(e),family(e));
    const g=groups.get(groupKey)??{platform:e.platform,accountId:e.accountId,language:e.language,format:e.format,
      hypothesisId:family(e),attempts:[]};
    const sample=snapshots.get(k)??null, decisionSample=decisionSnapshots.get(k)??null;
    g.attempts.push({id:e.id,scriptHash:e.scriptHash,hookId:e.hookId,publishedAt:p.publishedAt,
      ...(sample??{views:null,organicViews:null,organicMilestones:null}),decisionViews:decisionSample?.views??null});
    groups.set(groupKey,g);
  }
  return [...groups.values()].sort((a,b)=>fingerprint(cohort(a),a.hypothesisId).localeCompare(fingerprint(cohort(b),b.hypothesisId)))
    .map(g=>{
      g.attempts.sort((a,b)=>time(a.publishedAt)-time(b.publishedAt)||a.scriptHash.localeCompare(b.scriptHash));
      const known=g.attempts.filter(x=>x.decisionViews!==null);
      const wins=known.filter(x=>x.decisionViews>=policy.minimumViews);
      const misses=known.filter(x=>x.decisionViews<policy.minimumViews);
      const distinctMisses=new Set(misses.map(x=>x.id)).size>=2&&new Set(misses.map(x=>x.scriptHash)).size>=2;
      const decision=g.format!=='lesson'?(g.attempts.some(x=>x.organicMilestones?.includes(10000))?'retest-winning-mechanism':'observe'):
        wins.length?'retest-winning-mechanism':g.attempts.length!==known.length?'await-data':
        distinctMisses?'retire-hypothesis':misses.length?'retry-new-topic':'await-data';
      return {...g,decision};
    });
}

const advice={
  'await-data':'No sufficiently mature, fresh matched analytics. Do not rank or infer a zero.',
  'retest-winning-mechanism':'Retest the mechanism on a different topic; not a promotion or reach guarantee.',
  'retry-new-topic':'One trial missed the lesson threshold. Change the topic and opening execution for the one retry.',
  'retire-hypothesis':'Two distinct trials missed the lesson threshold. Use a different hypothesis for this destination.',
  observe:'Record evidence without applying the lesson-only retry policy.'
};
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
export function editorialGuidance(target,root=ROOT,{asOf=new Date()}={}){
  if(!TRACKED_PLATFORMS.includes(target?.platform)||!formats.includes(target?.format))throw Error('Invalid editorial feedback scope');
  const dir=path.join(root,'content','feedback');
  const {records:orders}=read(path.join(dir,'publications.json'));
  const {policy}=read(path.join(root,'content','hook-lab.json'));
  if(policy.discoveryPilot?.enabled!==true||policy.discoveryPilot?.mode!=='active')return {blocked:false,advice:advice.observe,decision:'observe',attempts:[]};
  const source=path.join(dir,'observations');
  const metrics=fs.readdirSync(source).filter(f=>f.endsWith('.json')).sort().flatMap(f=>{
    const rows=read(path.join(source,f));
    return (rows.observations??[]).filter(o=>o.platform===target.platform&&
      (o.accountId??o.source?.providerAccountId)===target.accountId);
  });
  const localExport=path.join(root,'review','editorial-zernio-export.json');
  if(fs.existsSync(localExport)){
    const {exported,observedAt}=read(localExport);
    metrics.push(...zernioEditorialObservations(exported,{observedAt}).filter(o=>o.platform===target.platform&&o.accountId===target.accountId));
  }
  const result=buildEditorialFeedback({orders:orders.filter(p=>p.platform===target.platform&&p.accountId===target.accountId),
    metrics,policy:policy.discoveryPilot,asOf}).find(r=>cohort(r)===cohort(target)&&r.hypothesisId===family(target));
  let decision=result?.decision??'await-data';
  if(decision==='retry-new-topic'&&result.attempts.some(a=>a.id===target.id))decision='retry-must-change-topic';
  return {blocked:['retire-hypothesis','retry-must-change-topic'].includes(decision),decision,
    advice:advice[decision]??advice['retry-new-topic'],attempts:result?.attempts??[]};
}
