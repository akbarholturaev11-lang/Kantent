import {createHash} from 'node:crypto';
import {createCtaReadback,createCtaPromotion,summarizeCtaLab} from './cta-lab.mjs';
import {createHookReadback} from './hook-lab.mjs';
import {validateOwnerAnalyticsArgs,ownerAnalyticsLedger,analyticsObservation} from './owner-analytics-contract.mjs';
import {lifecycleDigest} from './cloud-lifecycle-registry.mjs';
const clone=x=>JSON.parse(JSON.stringify(x));
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const stable=x=>Array.isArray(x)?x.map(stable):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const sha=x=>createHash('sha256').update(JSON.stringify(stable(x))).digest('hex');
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=x=>{throw Error(x)};
const time=x=>Date.parse(x),sameTime=(a,b)=>Number.isFinite(time(a))&&time(a)===time(b);
const approvedStates=new Set(['approved-for-zernio-publishing','approved-for-manual-publishing']);
const getPlatform=a=>a.platform==='instagram-reels'?'instagram':a.platform==='youtube-shorts'?'youtube':a.platform==='other'?a.platformName.toLowerCase():a.platform.toLowerCase();
const sourceLabels=new Set(['Zernio posts_get','Zernio GET /v1/posts/{id}','Zernio GET /v2/posts/{id}']);
function verifyContext({job,sourceRevision,context}){
 if(!plain(context)||context.snapshotDigest!==job.snapshotDigest||context.sourceRevision!==sourceRevision||
  context.language!==(job.args.language??'ru'))fail('analytics-context-unverified');
}
// Only context loaded from the exact verified, seeded owner snapshot; no
// tool args can declare a receipt, approval, or provider analytics as truth.
export function ownerAnalyticsPublicationEvidence({name,args,context,experiment,now=Date.now()}){
 const approval=context.approval,status=context.status,platform=getPlatform(args);
 const contentHash=name==='record_cta_analytics'?approval?.contentHash:status?.contentHash;
 if(!H(contentHash))fail('analytics-approval-evidence');
 const records=context.publications?.records;
 const relevant=[];
 for(const r of Array.isArray(records)?records:[]){
  for(const p of Array.isArray(r.platforms)?r.platforms:[]){
   const matchesHash=name==='record_cta_analytics'?(p.contentHash??r.contentHash)===contentHash:r.contentHash===contentHash;
   const matchesVersion=name!=='record_cta_analytics'||(p.ctaExperimentId??r.ctaExperimentId)===experiment.id;
   if(!matchesHash||!matchesVersion||p.platform!==platform)continue;
   if(args.postReference&&![p.zernioPostId,p.postId,p.platformPostId].includes(args.postReference))continue;
   relevant.push(p);
  }
 }
 const actual=relevant.filter(p=>p.status==='published'&&p.approvalConfirmed===true&&sourceLabels.has(p.resultVerifiedBy)&&
   /^[a-f0-9]{24}$/.test(p.zernioPostId??p.postId??'')&&typeof p.accountId==='string'&&p.accountId&&H(p.videoSha256)&&
   Number.isFinite(time(p.approvedAt))&&Number.isFinite(time(p.verifiedAt))&&time(p.approvedAt)<=time(p.publishedAt)&&time(p.verifiedAt)<=now&&sameTime(p.publishedAt,args.publishedAt)&&time(p.publishedAt)<=time(p.verifiedAt));
 if(actual.length>1&&!actual.every(x=>same(x,actual[0])))fail('analytics-publication-ambiguous');
 if(actual.length){
  if(args.publicationSource==='manual-reported')fail('analytics-publication-source-mismatch');
  const p=actual[0],receipt={provider:'Zernio',postId:p.zernioPostId??p.postId,accountId:p.accountId,platform,
   videoSha256:p.videoSha256,contentHash:p.contentHash??contentHash,publishedAt:p.publishedAt,verifiedAt:p.verifiedAt};
  return {label:'recorded-zernio-publication-receipt',receipt,digest:sha(receipt)};
 }
 // Explicit manual observation is an unverified report, NEVER a verified
 // publication. Existing exact approval is required and contradictory known
 // provider status cannot be silently overwritten by a claimed publication.
 if(args.observationSource!=='manual'||args.publicationSource!=='manual-reported'||
  relevant.some(p=>p.status!=='published')||!plain(approval)||!approvedStates.has(approval.state)||
  approval.contentHash!==contentHash||!Number.isFinite(time(approval.approvedAt))||time(approval.approvedAt)>time(args.publishedAt))
   fail('analytics-publication-evidence');
 return {label:'explicit-manual-publication-report-not-provider-verified',receipt:null,digest:null};
}
async function verifiedObservation({job,sourceRevision,evidence,publication,now}){
 const a=job.args,metrics=analyticsObservation(job.name,a),observationDigest=sha(metrics);
 if(a.observationSource==='manual'){
  if(evidence!==undefined&&evidence!==null)fail('analytics-manual-evidence-mismatch');
  return {source:'agent-supplied-manual-observation',ownerObservationVerified:false,providerMetricsVerified:false,
   publicationEvidence:publication.label,publicationReceiptDigest:publication.digest,observationDigest};
 }
 // The trusted backend obtains actual provider metrics and passes this
 // server-bound envelope outside the original MCP args. Do not infer missing
 // platform metrics from publication status or from a client boolean.
 const actionDigest=await lifecycleDigest({name:job.name,ownerId:job.ownerId,payload:a});
 if(!publication.receipt||!plain(evidence)||evidence.kind!=='zernio-verified-analytics-v1'||evidence.ownerId!==job.ownerId||evidence.epoch!==job.epoch||
  evidence.jobDigest!==job.digest||evidence.snapshotDigest!==job.snapshotDigest||evidence.sourceRevision!==sourceRevision||
  evidence.actionDigest!==actionDigest||evidence.publicationReceiptDigest!==publication.digest||evidence.observationDigest!==observationDigest||
  !same(evidence.metrics,metrics)||!H(evidence.rawProviderReceiptSha256)||!isoTime(evidence.verifiedAt,now)||
  time(evidence.verifiedAt)<time(a.capturedAt??a.snapshotAt))fail('analytics-provider-evidence-unverified');
 return {source:'verified-zernio-provider-analytics',ownerObservationVerified:false,providerMetricsVerified:true,
  publicationEvidence:publication.label,publicationReceiptDigest:publication.digest,observationDigest,providerReceiptSha256:evidence.rawProviderReceiptSha256,providerVerifiedAt:evidence.verifiedAt};
}
function isoTime(v,now){return typeof v==='string'&&Number.isFinite(time(v))&&time(v)<=now;}
function validateCtaApproval(ledger,args,context){
 const experiment=ledger.experiments.find(e=>e.id===args.experimentId),approval=context.approval;
 if(!experiment||context.episodeId!==experiment.episodeId||!plain(approval)||!approvedStates.has(approval.state)||
 approval.ctaExperimentId!==experiment.id||approval.ctaCopyHash!==experiment.copyHash||!Number.isFinite(time(approval.approvedAt))||
 time(approval.approvedAt)>time(args.publishedAt))fail('analytics-cta-approval-mismatch');
 return experiment;
}
function validateHookContext(args,context){
 const ep=context.episode,status=context.status,item=context.item;
 if(!plain(ep)||!plain(status)||!plain(item)||item.date!==args.date||item.id!==ep.id||context.episodeId!==ep.id||
  !['ru-RU','tg-TJ','uz-UZ'].includes(ep.languageCode)||ep.languageCode!==({'ru':'ru-RU','tg':'tg-TJ','uz':'uz-UZ'}[args.language??'ru'])||
  !Array.isArray(ep.scenes)||!ep.scenes.length||!plain(ep.hookExperiment)||![ep.hookExperiment.primaryMetric,ep.hookExperiment.fallbackMetric].includes(args.primaryMetric))fail('analytics-hook-version-mismatch');
 // Canonical episodeContentHash deliberately excludes only publishingStatus.
 const {publishingStatus:_ignored,...content}=ep;
 if(status.contentHash!==createHash('sha256').update(JSON.stringify(content)).digest('hex'))fail('analytics-hook-content-mismatch');
 if(!['zernio-publication-recorded','zernio-published','zernio-scheduled','zernio-publication-processing','zernio-publication-partial','owner-approved-for-manual-publishing'].includes(status.stage))fail('analytics-hook-publication-state');
 return ep;
}
export async function ownerAnalyticsPromotionCandidate({job,ledger,sourceRevision,context,now=Date.now()}){
 validateOwnerAnalyticsArgs(job.name,job.args,{now});if(job.name!=='promote_cta_pattern')fail('analytics-promotion-required');
 verifyContext({job,sourceRevision,context});
 const a=job.args;
 const p=createCtaPromotion({lab:ledger,candidateFormatId:a.candidateFormatId,changedVariable:a.changedVariable,evidenceReadbackIds:a.evidenceReadbackIds,ownerWording:a.ownerWording,approvedAt:new Date(now).toISOString(),ownerConfirmed:true});
 const rows=a.evidenceReadbackIds.map(id=>ledger.readbacks.find(r=>r.id===id));
 if(rows.some(r=>!r))fail('analytics-promotion-evidence');
 const evidenceDigest=sha({ledgerRevision:ledger.revision,comparison:p.comparisonSnapshot,readbacks:rows});
 const actionDigest=await lifecycleDigest({name:job.name,ownerId:job.ownerId,payload:a});
 const providerRows=rows.filter(r=>r.providerMetricsVerified===true).length;
 return {kind:'verified-cta-pattern-readback-v1',ownerId:job.ownerId,epoch:job.epoch,actionDigest,snapshotDigest:job.snapshotDigest,sourceRevision,evidenceDigest,
 display:[`CTA candidate: ${a.candidateFormatId}; variable: ${a.changedVariable}`,
 `Comparable evidence: ${rows.length} readbacks; ${providerRows} marked provider-verified, ${rows.length-providerRows} manual/legacy (not provider-verified).`,
 `Evidence readback IDs: ${a.evidenceReadbackIds.join(', ')}`,`Supplied decision wording (not a verified direct quote): ${a.ownerWording}`,
 'Owner-selected candidate only; not statistical/causal proof or publishing.']};
}
export async function prepareOwnerAnalytics({job,sourceRevision,ledger,context,providerReceipt,ownerProof,now=Date.now()}){
 validateOwnerAnalyticsArgs(job.name,job.args,{now});verifyContext({job,sourceRevision,context});
 if(!plain(ledger)||!Number.isSafeInteger(ledger.revision??0)||!Array.isArray(ledger.readbacks))fail('analytics-ledger');
 const draft=clone(ledger),a=job.args,name=job.name,ledgerPath=ownerAnalyticsLedger(name,a);
 let value;
 if(name==='promote_cta_pattern'){
  const candidate=await ownerAnalyticsPromotionCandidate({job,ledger,sourceRevision,context,now});
  if(!plain(ownerProof)||!job.exactApproval||ownerProof.requestId!==job.exactApproval.requestId||
    candidate.evidenceDigest!==job.exactApproval.evidenceDigest||ownerProof.evidenceDigest!==candidate.evidenceDigest||
    ownerProof.actionDigest!==candidate.actionDigest||ownerProof.snapshotDigest!==job.snapshotDigest||ownerProof.sourceRevision!==sourceRevision||
    !H(ownerProof.requestDigest)||!Number.isSafeInteger(ownerProof.confirmedMs)||ownerProof.confirmedMs>now)fail('analytics-exact-owner-proof-required');
  const promotion=createCtaPromotion({lab:draft,candidateFormatId:a.candidateFormatId,changedVariable:a.changedVariable,evidenceReadbackIds:a.evidenceReadbackIds,ownerWording:a.ownerWording,
    approvedAt:new Date(ownerProof.confirmedMs).toISOString(),ownerConfirmed:true});
  Object.assign(promotion,{approvedBy:'owner-passkey',ownerQuotationVerified:false,wordingProvenance:'agent-supplied-not-verified-owner-quotation',ownerApprovalRequestDigest:ownerProof.requestDigest,evidenceDigest:candidate.evidenceDigest});
  draft.promotions.push(promotion);value={promotion,learning:summarizeCtaLab(draft)};
 }else if(name==='record_cta_analytics'){
  const experiment=validateCtaApproval(draft,a,context),publication=ownerAnalyticsPublicationEvidence({name,args:a,context,experiment,now});
  const evidence=await verifiedObservation({job,sourceRevision,evidence:providerReceipt,publication,now});
  const readback={...createCtaReadback({lab:draft,...a}),...evidence,observationJobDigest:job.digest};
  draft.readbacks.push(readback);value={readback,learning:summarizeCtaLab(draft)};
 }else{
  const episode=validateHookContext(a,context),publication=ownerAnalyticsPublicationEvidence({name,args:a,context,now});
  const evidence=await verifiedObservation({job,sourceRevision,evidence:providerReceipt,publication,now});
  const platform=a.platform==='other'?a.platformName:a.platform;
  // Use the recorded observation timestamp, never fabricated server capture.
  const readback={...createHookReadback({episode,level:episode.level,topic:episode.topic,...a,platform,capturedAt:a.snapshotAt}),...evidence,observationJobDigest:job.digest};
  if(!Number.isFinite(readback.primaryMetricValue)||!Number.isFinite(readback.videoDurationSeconds)||readback.videoDurationSeconds<=0)fail('analytics-hook-duration');
  const key=x=>`${x.episodeId}|${x.hookExperimentId}|${x.platform}|${x.window}`;
  const previousCount=draft.readbacks.length;draft.readbacks=draft.readbacks.filter(r=>key(r)!==key(readback));draft.readbacks.push(readback);draft.status='measured';
  value={date:a.date,episodeId:episode.id,replacedExistingSnapshot:draft.readbacks.length===previousCount,readback};
 }
 // The original writeCtaLab/writeHookLab functions add exactly one revision;
 // runner writes draft with old revision then verifies returned 'next'.
 const next={...draft,revision:(ledger.revision??0)+1};
 return {ledgerPath,draft,next,value:{...value,revision:next.revision,observationDoesNotAuthorizePublication:true},validateSaved:saved=>{if(!same(saved,next))fail('analytics-ledger-delta');return true}};
}
// A backend receipt must derive its metrics from actual provider readback;
// this helper only calculates the exact argument hash for that adapter.
export const analyticsObservationDigest=(name,args)=>sha(analyticsObservation(name,args));
