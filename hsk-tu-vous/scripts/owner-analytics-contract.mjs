// Private native owner analytics contract, shared with the typed admission
// lane. No source/client confirmation flag can be used as a proof.
const names=new Set(['record_cta_analytics','record_hook_analytics','promote_cta_pattern']);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const slug=x=>typeof x==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const str=(x,min,max)=>typeof x==='string'&&x.trim().length>=min&&x.length<=max;
const int=(x,min=0,max=1e9)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(x)&&Number.isFinite(Date.parse(x));
const fail=()=>{throw Error('owner_analytics_input')};
const CTA_COUNTS=['hskCommenters','profileLinkClickers','deliveredDms','linkClicks','downloads'];
const HOOK_COUNTS=['viewsAt3Seconds','shownInFeed','completedViews','saves','shares','comments','likes','followersGained'];
export const isOwnerAnalytics=name=>names.has(name);
export function validateOwnerAnalyticsArgs(name,args,{now=Date.now()}={}){
 if(!names.has(name)||!plain(args)||!['ru','tg','uz'].includes(args.language??'ru'))fail();
 if(name==='promote_cta_pattern'){
  const keys=['language','candidateFormatId','changedVariable','evidenceReadbackIds','ownerWording'];
  if(Object.keys(args).some(k=>!keys.includes(k)||args[k]===null)||!slug(args.candidateFormatId)||!['wording','visual','placement'].includes(args.changedVariable)||
  !Array.isArray(args.evidenceReadbackIds)||!args.evidenceReadbackIds.length||args.evidenceReadbackIds.length>1000||args.evidenceReadbackIds.some(x=>!slug(x))||
  new Set(args.evidenceReadbackIds).size!==args.evidenceReadbackIds.length||!str(args.ownerWording,1,12000))fail();
  return;
 }
 const common=['language','observationSource','publicationSource','platform','window','publishedAt','metricDefinition','views','postReference'];
 const cta=['experimentId','capturedAt','videoDurationSeconds',...CTA_COUNTS,'supersedes','notes'];
 const hook=['date','platformName','snapshotAt','primaryMetric',...HOOK_COUNTS,'averageViewDurationSeconds','choseToViewRatePercent'];
 if(Object.keys(args).some(k=>!(name==='record_cta_analytics'?[...common,...cta]:[...common,...hook]).includes(k)))fail();
 if(!['manual','provider'].includes(args.observationSource)||args.publicationSource!==undefined&&!['recorded-receipt','manual-reported'].includes(args.publicationSource)||
 args.observationSource==='provider'&&args.publicationSource==='manual-reported'||!['24h','7d'].includes(args.window)||
 !iso(args.publishedAt)||Date.parse(args.publishedAt)>now||!int(args.views,name==='record_cta_analytics'?0:1))fail();
 if(args.postReference!==undefined&&!str(args.postReference,1,180))fail();
 if(name==='record_cta_analytics'){
  if(!slug(args.experimentId)||!str(args.platform,1,80)||!str(args.postReference,1,180)||!iso(args.capturedAt)||Date.parse(args.capturedAt)>now||Date.parse(args.capturedAt)<Date.parse(args.publishedAt)||
   !Number.isFinite(args.videoDurationSeconds)||args.videoDurationSeconds<=0||!str(args.metricDefinition,5,1000)||
   CTA_COUNTS.some(k=>args[k]!==undefined&&args[k]!==null&&!int(args[k]))||
   args.supersedes!==undefined&&args.supersedes!==null&&!slug(args.supersedes)||args.notes!==undefined&& !str(args.notes,0,3000))fail();
 }else{
  if(typeof args.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(args.date)||!Number.isFinite(Date.parse(args.date))||
   !['instagram-reels','youtube-shorts','tiktok','other'].includes(args.platform)||args.platform==='other'&&!str(args.platformName,1,80)||
   args.platformName!==undefined&&!str(args.platformName,0,80)||!iso(args.snapshotAt)||Date.parse(args.snapshotAt)>now||Date.parse(args.snapshotAt)<Date.parse(args.publishedAt)||
   !['three-second-hold-rate','average-watch-ratio','chose-to-view-rate'].includes(args.primaryMetric)||!str(args.metricDefinition,5,240)||
   HOOK_COUNTS.some(k=>args[k]!==undefined&&!int(args[k]))||
   args.viewsAt3Seconds>args.views||args.completedViews>args.views||
   args.averageViewDurationSeconds!==undefined&&(!Number.isFinite(args.averageViewDurationSeconds)||args.averageViewDurationSeconds<0||args.averageViewDurationSeconds>3600)||
   args.choseToViewRatePercent!==undefined&&(!Number.isFinite(args.choseToViewRatePercent)||args.choseToViewRatePercent<0||args.choseToViewRatePercent>100)||
   args.primaryMetric==='three-second-hold-rate'&&args.viewsAt3Seconds===undefined||
   args.primaryMetric==='average-watch-ratio'&&args.averageViewDurationSeconds===undefined||
   args.primaryMetric==='chose-to-view-rate'&&args.choseToViewRatePercent===undefined||
   args.observationSource==='provider'&&!str(args.postReference,1,180))fail();
 }
}
export function ownerAnalyticsLedger(name,args){
 validateOwnerAnalyticsArgs(name,args);
 return ((args.language??'ru')==='ru'?'content/':'content/locales/'+args.language+'/')+(name==='record_hook_analytics'?'hook-lab.json':'cta-lab.json');
}
export function analyticsObservation(name,args){
 if(name==='promote_cta_pattern')throw Error('owner_analytics_input');
 const keys=name==='record_cta_analytics'?['experimentId','platform','window','postReference','publishedAt','capturedAt','videoDurationSeconds','metricDefinition','views',...CTA_COUNTS]:
  ['date','platform','platformName','postReference','window','publishedAt','snapshotAt','primaryMetric','metricDefinition','views',...HOOK_COUNTS,'averageViewDurationSeconds','choseToViewRatePercent'];
 return Object.fromEntries(keys.filter(k=>args[k]!==undefined).map(k=>[k,args[k]]));
}
