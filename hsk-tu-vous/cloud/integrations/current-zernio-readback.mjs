// Job-scoped, Worker-only provider readback. No upload, post/create or secret in
// the returned envelope. Existing canonical recorder still owns all mutations.
import {verifyZernioPublicationReadback} from './zernio-publication-readback.mjs';
import {hashBytes,verifiedSnapshotWeb} from '../private-executor/canonical-snapshot-contract.mjs';
import {lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {zernioTargetAccountFromMap,zernioRouteFromMap} from '../../scripts/zernio-destination-contract.mjs';
const H=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x),ID=x=>typeof x==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const account=x=>typeof x==='string'&&/^[0-9a-f]{24}$/.test(x), date=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const fail=()=>{throw Error('current_publication_readback_denied')};
const encode=x=>new TextEncoder().encode(JSON.stringify(x));
const hashText=x=>hashBytes(new TextEncoder().encode(x));
const sameTime=(a,b)=>typeof a==='string'&&typeof b==='string'&&Number.isFinite(Date.parse(a))&&Date.parse(a)===Date.parse(b);
const versions={'Zernio GET /v1/posts/{id}':'v1','Zernio GET /v2/posts/{id}':'v2','Zernio posts_get':'v1'};
const username=x=>typeof x==='string'?x.trim().replace(/^@+/,'').toLocaleLowerCase('en-US'):'';
const platforms=new Set(['instagram','facebook','youtube','tiktok','threads']);
const callerFields=new Set(['platform','accountId','accountName','postId','platformPostId','postUrl','publishedAt','verifiedAt','resultVerifiedBy','status','scheduledFor']);
// Offer original record-schema compatibility, but do not use caller result
// status, timestamps, native IDs, URLs or claimed verification as evidence.
export function validateCurrentZernioArgs(args){
 if(!plain(args)||Object.keys(args).some(k=>!['date','language','platforms'].includes(k))||!date(args.date)||!['ru','tg','uz'].includes(args.language??'ru')||
 !Array.isArray(args.platforms)||args.platforms.length<1||args.platforms.length>5)fail();
 const seen=new Set();
 return args.platforms.map(p=>{
  if(!plain(p)||Object.keys(p).some(k=>!callerFields.has(k))||!platforms.has(p.platform)||!account(p.accountId)||
   (p.accountName!==undefined&&(typeof p.accountName!=='string'||p.accountName.length>180))||(p.postId!==undefined&&!account(p.postId)))fail();
  const k=p.platform+'|'+p.accountId;if(seen.has(k))fail();seen.add(k);
  return {platform:p.platform,accountId:p.accountId,...(p.accountName!==undefined?{accountName:p.accountName}:{}),...(p.postId?{postId:p.postId}:{})};
 });
}
export async function currentZernioIdentity({job,manifest,fence}){
 if(!job||job.name!=='record_zernio_publication'||!Number.isSafeInteger(job.epoch)||job.epoch<0||!Number.isSafeInteger(fence)||fence<1||
 !H(job.digest)||!H(job.snapshotDigest))fail();
 validateCurrentZernioArgs(job.args);
 const s=await verifiedSnapshotWeb(manifest);
 if(s.value.ownerId!==job.ownerId||s.digest!==job.snapshotDigest)fail();
 const toolDigest=await lifecycleDigest({name:job.name,ownerId:job.ownerId,payload:job.args});
 const expected=await hashBytes(encode({toolDigest,snapshotDigest:s.digest,sourceRevision:s.value.sourceRevision,epoch:job.epoch}));
 if(expected!==job.digest)fail();
 return {ownerId:job.ownerId,jobDigest:job.digest,epoch:job.epoch,fence,snapshotDigest:s.digest,sourceRevision:s.value.sourceRevision,scope:'kantent.manage'};
}
function refReader(manifest,loadBlob,guard){
 const refs=new Map(manifest.entries.filter(e=>!e.deleted).map(e=>[e.path,e]));
 return {
  has:p=>refs.has(p),
  require:(p,h)=>{const r=refs.get(p);if(!r||h!==undefined&&r.sha256!==h)fail();return r;},
  json:async p=>{
   await guard();
   const r=refs.get(p);if(!r||r.bytes<2||r.bytes>8*1024*1024)fail();
   const x=await loadBlob(manifest.ownerId,r.sha256,r.bytes),b=x instanceof Uint8Array?x:x instanceof ArrayBuffer?new Uint8Array(x):null;
   if(!b||b.byteLength!==r.bytes||await hashBytes(b)!==r.sha256)fail();
   return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
  }
 };
}
export async function readCurrentPublicationCandidate({job,manifest,fence,loadBlob,guard,destinationsSha256,loadConnectedHandoff}){
 const identity=await currentZernioIdentity({job,manifest,fence});
 const assertGuard=async()=>{if(typeof guard!=='function'||await guard(identity)!==true)fail()};
 await assertGuard();
 const snapshot=(await verifiedSnapshotWeb(manifest)).value,refs=refReader(snapshot,loadBlob,assertGuard);
 const lang=job.args.language??'ru',selectors=validateCurrentZernioArgs(job.args);
 const cal=await refs.json('content/calendar.json'),items=cal?.items?.filter(x=>x?.date===job.args.date);
 if(!Array.isArray(items)||items.length!==1||!ID(items[0].id))fail();
 const id=items[0].id,folder=refs.has('content/promos/'+id+'.json')?'review/promos/'+id+'/'+lang:'review/'+id+(lang==='ru'?'':'/'+lang);
 const [status,episode,approval]=await Promise.all(['status','episode','approval'].map(n=>refs.json(folder+'/'+n+'.json')));
 const prior=refs.has(folder+'/publications.json')?await refs.json(folder+'/publications.json'):{schemaVersion:1,episodeId:id,records:[]};
 if(episode.id!==id||episode.languageCode!==({ru:'ru-RU',tg:'tg-TJ',uz:'uz-UZ'})[lang]||approval.episodeId!==id||
  prior.schemaVersion!==1||prior.episodeId!==id||!Array.isArray(prior.records)||!prior.records.every(x=>Array.isArray(x.platforms))||
  !H(status.contentHash)||status.contentHash!==approval.contentHash||approval.state!=='approved-for-zernio-publishing'||
  !['owner-approved-for-zernio-publishing','zernio-publication-recorded','zernio-published','zernio-scheduled','zernio-publication-processing','zernio-publication-partial','zernio-publication-failed'].includes(status.stage)
 )fail();
 const intent=approval.publicationIntent;
 if(!intent||!['now','scheduled'].includes(intent.mode)||!Array.isArray(intent.platforms))fail();
 const mapRef=refs.require('content/publication-destinations.json');
 if(!H(destinationsSha256)||mapRef.sha256!==destinationsSha256)fail();
 const destinations=await refs.json('content/publication-destinations.json');
 const expected=[];
 for(const s of selectors){
  const targets=intent.platforms.filter(t=>t.platform===s.platform&&t.accountId===s.accountId);
  if(targets.length!==1)fail();const target=targets[0];
  // Enforce an owner-verified map hash even before reading any secret.
  const route=zernioTargetAccountFromMap(destinations,lang,s.platform,{},s.accountId);
  if(!username(target.accountName)||username(route.expectedUsername)!==username(target.accountName)||s.accountName!==undefined&&s.accountName!==target.accountName)fail();
  const exported=approval.platformPackages?.[s.platform];if(!exported||!H(exported.videoSha256)||exported.postSha256!==undefined&&!H(exported.postSha256)||exported.captionsSha256!==undefined&&!H(exported.captionsSha256)||!H(exported.contentHash))fail();
  if(status.platformPackages?.[s.platform]&&status.platformPackages[s.platform].videoSha256!==exported.videoSha256)fail();
  // Resolve only the original fixed package layouts; never read old absolute paths.
  const legacy=s.platform==='instagram'?folder:folder+'/'+s.platform,shared=exported.sharedMediaOwner==='instagram';
  if(exported.sharedMediaOwner!==undefined&&!shared)fail();
  const media=shared?folder+'/instagram':legacy,postDir=shared?folder+'/'+s.platform:legacy;
  const videoRef=refs.require(media+'/video.mp4',exported.videoSha256);
  refs.require(media+'/captions.srt',exported.captionsSha256);
  const postRef=refs.require(postDir+'/post.md',exported.postSha256);
  if(exported.coverSha256!==undefined)refs.require(media+'/cover.jpg',exported.coverSha256);
  // Match actual prior verified result associated with this exact approval/media.
  const matches=prior.records.flatMap(r=>r.platforms.map(row=>({r,row}))).filter(({row})=>row.platform===s.platform&&row.accountId===s.accountId);
  if(!matches.length){
   // A new connected connector creation is not trusted because the caller
   // presents an ID. Only an actually issued private media capability plus
   // a real provider GET of that exact source URL can establish this result.
   if(!s.postId||typeof loadConnectedHandoff!=='function')fail();
   const h=await loadConnectedHandoff({identity,folder,approvalRef:refs.require(folder+'/approval.json'),destinationRef:mapRef,language:lang,target,approval,exported,videoRef,postId:s.postId});
   if(!h||!['v1','v2'].includes(h.version)||typeof h.verifySourceMedia!=='function')fail();
   expected.push({language:lang,version:h.version,target,approved:{mode:intent.mode,approvedAt:approval.approvedAt,scheduledFor:intent.scheduledFor},exported,
    issued:{provenance:'verified-connected-media-handoff',postId:s.postId,platform:s.platform,accountId:s.accountId,videoSha256:exported.videoSha256,contentHash:exported.contentHash,approvalConfirmed:true,approvedCaptionSha256:await hashText(target.caption),verifySourceMedia:h.verifySourceMedia}});
   continue;
  }
  if(matches.length!==1)fail();
  const {r,row}=matches[0],postId=row.zernioPostId??row.postId,version=versions[row.resultVerifiedBy];
  if(r.contentHash!==approval.contentHash||row.contentHash!==exported.contentHash||row.videoSha256!==exported.videoSha256||
   row.postPreviewSha256!==undefined&&row.postPreviewSha256!==postRef.sha256||row.accountName!==target.accountName||
   !account(postId)||row.postId!==postId||s.postId!==undefined&&s.postId!==postId||row.approvalConfirmed!==true||
   row.approvedCaptionSha256!==await hashText(target.caption)||row.approvedMode!==intent.mode||!sameTime(row.approvedAt,approval.approvedAt)||
   !Number.isFinite(Date.parse(row.verifiedAt))||Date.parse(row.verifiedAt)<Date.parse(approval.approvedAt)||!version||
   intent.mode==='scheduled'&&!sameTime(row.scheduledFor,target.scheduledFor??intent.scheduledFor))fail();
  expected.push({language:lang,version,target,approved:{mode:intent.mode,approvedAt:approval.approvedAt,scheduledFor:intent.scheduledFor},exported,
   issued:{provenance:'verified-prior-receipt',postId,platform:s.platform,accountId:s.accountId,videoSha256:row.videoSha256,contentHash:row.contentHash,approvalConfirmed:true,approvedCaptionSha256:row.approvedCaptionSha256}});
 }
 await assertGuard();
 return {identity,id,folder,lang,destinations,expected};
}
export async function prepareCurrentZernioReadback({job,manifest,fence,loadBlob,guard,destinationsSha256,env,fetcher=fetch,clock=Date.now,loadConnectedHandoff}){
 const c=await readCurrentPublicationCandidate({job,manifest,fence,loadBlob,guard,destinationsSha256,loadConnectedHandoff});
 const results=[];
 for(const expected of c.expected){
  const result=await verifyZernioPublicationReadback({authority:c.identity,guard,loadExpected:async()=>expected,clock,fetcher,
   resolveCredential:async({language,platform,accountId})=>{
    const a=zernioTargetAccountFromMap(c.destinations,language,platform,env,accountId);
    const r=zernioRouteFromMap(c.destinations,language,env,platform,accountId);
    return {accountId:a.accountId,expectedUsername:a.expectedUsername,secret:r.secret};
   }});
  results.push(result);
 }
 if(await guard(c.identity)!==true)fail();
 const value={version:1,identity:c.identity,episodeId:c.id,folder:c.folder,language:c.lang,verifiedArgs:{date:job.args.date,platforms:results}};
 return {...value,digest:await hashBytes(encode(value))};
}
// Internal container invocation only: private exact-fence transport is the
// trust boundary, never an untrusted tool argument or a general receipt import.
export async function executeCurrentZernioReadback({job,manifest,fence,envelope,guard,callCanonical}){
 const identity=await currentZernioIdentity({job,manifest,fence});
 if(typeof guard!=='function'||await guard(identity)!==true||!plain(envelope)||!H(envelope.digest))fail();
 const {digest,...value}=envelope;
 if(value.version!==1||JSON.stringify(value.identity)!==JSON.stringify(identity)||value.language!==(job.args.language??'ru')||
  value.verifiedArgs?.date!==job.args.date||await hashBytes(encode(value))!==digest||!ID(value.episodeId))fail();
 const standard='review/'+value.episodeId+(value.language==='ru'?'':'/'+value.language),promo='review/promos/'+value.episodeId+'/'+value.language;
 if(![standard,promo].includes(value.folder))fail();
 const selectors=validateCurrentZernioArgs(job.args);
 if(!Array.isArray(value.verifiedArgs.platforms)||selectors.length!==value.verifiedArgs.platforms.length||
  selectors.some((x,i)=>x.platform!==value.verifiedArgs.platforms[i].platform||x.accountId!==value.verifiedArgs.platforms[i].accountId))fail();
 const result=await callCanonical('record_zernio_publication',{...value.verifiedArgs,language:value.language});
 if(!result||result.episodeId!==value.episodeId||await guard(identity)!==true)fail();
 return {value:{...result,reconciliationRequired:!!result.ledger?.needsReconciliation,publicationDispatched:false,providerEvidence:'worker-verified-existing-GET'},
  allowedEffects:[...['episode','status','publications'].map(p=>value.folder+'/'+p+'.json'),'content/feedback/publications.json']};
}
