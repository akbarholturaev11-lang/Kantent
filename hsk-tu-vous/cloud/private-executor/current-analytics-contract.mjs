// Only the two original observation operations use this non-Passkey lane.
// Promotion remains a separate exact-owner-decision operation.
import {ownerAnalyticsLedger,validateOwnerAnalyticsArgs} from '../../scripts/owner-analytics-contract.mjs';
export const CURRENT_ANALYTICS_NAMES=Object.freeze(['record_cta_analytics','record_hook_analytics']);
export const isCurrentAnalytics=n=>CURRENT_ANALYTICS_NAMES.includes(n);
const fail=()=>{throw Error('private_analytics_receipt')};
export function validateCurrentAnalyticsArgs(name,args){
 if(!isCurrentAnalytics(name))fail();
 return validateOwnerAnalyticsArgs(name,args);
}
export const ANALYTICS_BLOCKED=Object.freeze(['verified_provider_analytics_unavailable','analytics_snapshot_evidence_unavailable','analytics_observation_not_recordable']);
export function analyticsBlockedReceipt(job,out){
 if(out?.state!=='verified'||out.jobDigest!==job.digest||out.sourceDigest!==job.snapshotDigest||
  Object.keys(out).sort().join(',')!=='jobDigest,sourceDigest,state,value'||out.value?.state!=='blocked'||
  !ANALYTICS_BLOCKED.includes(out.value.reason)||Object.keys(out.value).sort().join(',')!=='reason,state')fail();
}
export function analyticsDeltaContract({job,manifest,out}){
 validateCurrentAnalyticsArgs(job.name,job.args);
 const ledger=ownerAnalyticsLedger(job.name,job.args),previous=manifest.entries.find(x=>x.path===ledger&&!x.deleted),delta=out?.receipt?.delta,r=out?.value?.readback;
 if(job.args.observationSource!=='manual'||!previous||!Array.isArray(delta)||delta.length!==1||delta[0].path!==ledger||
  delta[0].deleted||delta[0].previous!==previous.sha256||
  !r||r.source!=='agent-supplied-manual-observation'||r.providerMetricsVerified!==false||r.ownerObservationVerified!==false||
  r.observationJobDigest!==job.digest||r.window!==job.args.window||r.views!==job.args.views||out.value.observationDoesNotAuthorizePublication!==true||
  !['recorded-zernio-publication-receipt','explicit-manual-publication-report-not-provider-verified'].includes(r.publicationEvidence)||
  (r.publicationEvidence==='recorded-zernio-publication-receipt'?!/^[a-f0-9]{64}$/.test(r.publicationReceiptDigest??''):r.publicationReceiptDigest!==null))fail();
 return ledger;
}
