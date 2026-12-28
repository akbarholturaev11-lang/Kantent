// Shared pure identity for internal original scheduled weekly approval only.
import {verifiedSnapshotWeb,hashBytes} from './canonical-snapshot-contract.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
const ID=x=>typeof x==='string'&&/^expert-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x),enc=new TextEncoder();
export const WEEKLY_EXPERT_APPROVAL='weekly-expert-approval-v1';
export async function weeklyExpertApprovalJob({manifest,epoch,id,language,settings}){
 const s=await verifiedSnapshotWeb(manifest);
 if(!ID(id)||!['ru','uz'].includes(language)||!Number.isSafeInteger(epoch)||epoch<0||!settings||typeof settings!=='object'||Array.isArray(settings)||!Object.keys(settings).length)throw Error('weekly_expert_standing_denied');
 const args={id,language,settings},toolDigest=await lifecycleDigest({name:WEEKLY_EXPERT_APPROVAL,ownerId:s.value.ownerId,payload:args});
 const digest=await hashBytes(enc.encode(JSON.stringify({toolDigest,snapshotDigest:s.digest,sourceRevision:s.value.sourceRevision,epoch})));
 return {ownerId:s.value.ownerId,epoch,name:WEEKLY_EXPERT_APPROVAL,args,snapshotDigest:s.digest,digest};
}
