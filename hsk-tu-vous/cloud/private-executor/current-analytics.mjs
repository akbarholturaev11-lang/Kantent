// Private runner only. Reuse the exact native lab functions and existing
// owner analytics rules; never invoke the legacy client-confirmation flags.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {ownerAnalyticsLedger} from '../../scripts/owner-analytics-contract.mjs';
import {validateCurrentAnalyticsArgs} from './current-analytics-contract.mjs';
const slug=x=>typeof x==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
const failed=()=>{throw Error('analytics_snapshot_evidence_unavailable')};
export async function executeCurrentAnalytics({workspace,job,manifest,sourceRevision,guard}){
 validateCurrentAnalyticsArgs(job.name,job.args);
 await guard();
 // The present aggregate V2 reader does not prove the exact observation
 // window/metric definitions. Never label caller counts as provider verified.
 if(job.args.observationSource!=='manual')return{blocked:'verified_provider_analytics_unavailable'};
 const a=job.args,language=a.language??'ru',cta=job.name==='record_cta_analytics',ledgerPath=ownerAnalyticsLedger(job.name,a),refs=new Map(manifest.entries.map(x=>[x.path,x]));
 const present=p=>refs.has(p)&&!refs.get(p).deleted;
 const exact=async(p,{optional=false}={})=>{
  if(!present(p)){if(optional)return null;failed();}
  const r=refs.get(p);if(r.bytes<2||r.bytes>16*1024*1024)failed();
  await guard();const raw=await fs.readFile(path.join(workspace,p));
  if(raw.byteLength!==r.bytes||sha(raw)!==r.sha256)failed();
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 };
 const load=script=>import(pathToFileURL(path.join(workspace,'scripts',script)).href);
 let ledger,context,mod,withLanguage,prepared;
 try{
  await exact(ledgerPath);
  if(cta&&language!=='ru')await exact('content/cta-lab.json');
  ({withLanguage}=await load('language-context.mjs'));
  mod=await load(cta?'cta-lab.mjs':'hook-lab.mjs');
  ledger=await withLanguage(language,()=>cta?mod.readCtaLab():mod.readHookLab());
  const cal=cta?null:await exact('content/calendar.json'),rows=cta?ledger.experiments.filter(e=>e.id===a.experimentId):cal.items.filter(e=>e.date===a.date);
  if(rows.length!==1)failed();
  const id=cta?rows[0].episodeId:rows[0].id;
  if(!slug(id))failed();
  const folder=present('content/promos/'+id+'.json')?'review/promos/'+id+'/'+language:'review/'+id+(language==='ru'?'':'/'+language);
  // Local immutable exact approval and publication receipt are the authority.
  // The central aggregate registry has no equivalent exact per-CTA hash; do
  // not reconstruct a missing record from its counters.
  const approval=await exact(folder+(cta?'/approvals/'+a.experimentId:'/approval')+'.json'),
        publications=await exact(folder+'/publications.json',{optional:true});
  if(approval.episodeId!==undefined&&approval.episodeId!==id)failed();
  if(publications!==null&&(!Array.isArray(publications.records)||publications.episodeId!==undefined&&publications.episodeId!==id))failed();
  context={snapshotDigest:job.snapshotDigest,sourceRevision,language,episodeId:id,approval,publications:publications??{records:[]},
   ...(!cta?{item:rows[0],episode:await exact(folder+'/episode.json'),status:await exact(folder+'/status.json')}:{})};
 }catch{return{blocked:'analytics_snapshot_evidence_unavailable'}}
 await guard();
 // Import the original domain only in the restored job workspace. Its legacy
 // receipt reader resolves publication-destinations.json beside its own source;
 // no private destination map belongs in the base image at module load.
 try{const {prepareOwnerAnalytics}=await load('owner-analytics-actions.mjs');
  prepared=await prepareOwnerAnalytics({job,sourceRevision,ledger,context});}
 catch{return{blocked:'analytics_observation_not_recordable'}}
 if(prepared.ledgerPath!==ledgerPath)failed();
 await guard();
 // Native lock + revision check and exact saved-value verification from the
 // original lab. Only the seeded ledger may change; no new approval/post.
 const saved=await withLanguage(language,()=>cta?mod.writeCtaLab(prepared.draft):mod.writeHookLab(prepared.draft));
 prepared.validateSaved(saved);await guard();
 return{value:prepared.value,ledgerPath};
}
