// Only one exact already approved MP4/JPEG per opaque expiring handoff; never
// an arbitrary key, bucket URL/list operation, public draft, or provider post.
import {createCanonicalD1Store} from '../private-executor/canonical-d1-store.mjs';
import {verifiedSnapshotWeb,hashBytes} from '../private-executor/canonical-snapshot-contract.mjs';
import {verifyStream,checkedByteStream} from '../private-executor/verified-stream.mjs';
import {zernioTargetAccountFromMap,expertDuplicateDestinationFromMap} from '../../scripts/zernio-destination-contract.mjs';
import {validatePublicationTarget,validatePublicationSchedule,publicationScheduledFor} from '../../scripts/publication-policy.mjs';
const ORIGIN='https://kantent-cloud.hsk-ai-shop.workers.dev',RESOURCE=ORIGIN+'/mcp',PREFIX='/publication-media/';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),id=x=>typeof x==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const account=x=>typeof x==='string'&&/^[a-f0-9]{24}$/.test(x),T=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const nowSQL="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const fail=()=>{throw Error('publication_media_denied')},enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true}),hash=x=>hashBytes(enc.encode(JSON.stringify(x))),shaToken=x=>hashBytes(enc.encode(x));
const token=()=>{const a=crypto.getRandomValues(new Uint8Array(32));return btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const user=x=>typeof x==='string'?x.trim().replace(/^@+/,'').toLowerCase():'';
export const publicationMediaEnabled=env=>env.KANTENT_PUBLICATION_MEDIA_ENABLED==='1'&&env.KANTENT_PUBLICATION_PAUSED!=='1'&&H(env.KANTENT_CURRENT_RELEASE_SHA256)&&H(env.KANTENT_ZERNIO_DESTINATIONS_SHA256)&&!!env.JOBS&&!!env.ARTIFACTS;
const p=(db,q,...a)=>db.prepare(q).bind(...a);
const actorFrom=(owner,deadline)=>{
 const o=owner?.oauth;if(owner?.verifiedOwner!==true||!o?.scopes?.includes('kantent.manage')||o.resource!==RESOURCE||!Number.isSafeInteger(o.expiresMs)||!Number.isSafeInteger(deadline))fail();
 const a={verified:true,ownerId:owner.ownerId,epoch:owner.epoch,grantId:o.grantId,clientId:o.clientId,resource:o.resource,tokenExpiryMs:o.expiresMs,deadlineMs:Math.min(o.expiresMs,deadline),scopes:o.scopes};
 if(a.ownerId!=='kantent_owner'||Date.now()>=a.deadlineMs)fail();return a;
};
const key=(owner,kind,sha)=>{if(owner!=='kantent_owner'||!H(sha)||!['canonical','archive'].includes(kind))fail();return kind==='canonical'?'canonical/private/v1/'+owner+'/blobs/'+sha:'archive/v1/objects/'+sha.slice(0,2)+'/'+sha};
const authSQL=`EXISTS(SELECT 1 FROM kantent_owner o JOIN kantent_owner_grants g ON g.owner=o.id WHERE o.id=? AND o.active=1 AND o.consent_epoch=? AND g.id=? AND g.client_id=? AND g.resource=?
 AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL AND g.expires_ms>${nowSQL} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage'))`;
const authArgs=a=>[a.ownerId,a.epoch,a.grantId,a.clientId,a.resource];
const find=(m,path)=>m.entries.find(x=>x.path===path&&!x.deleted);
async function currentManifest(env,owner,sourceRevision){
 const head=await p(env.JOBS,'SELECT * FROM kantent_canonical_heads WHERE owner=? AND source_revision=?',owner,sourceRevision).first();
 if(!head||!H(head.snapshot_digest))fail();
 const o=await env.ARTIFACTS.get('canonical/private/v1/'+owner+'/snapshots/'+head.snapshot_digest);
 if(!o||o.size>16*1024*1024)fail();
 const bytes=new Uint8Array(await o.arrayBuffer());if(await hashBytes(bytes)!==head.snapshot_digest)fail();
 const s=await verifiedSnapshotWeb(JSON.parse(dec.decode(bytes)));
 if(s.digest!==head.snapshot_digest||s.value.ownerId!==owner||s.value.sourceRevision!==sourceRevision)fail();
 return s;
}
async function locate(env,owner,h,n){
 const canonical=await env.ARTIFACTS.head(key(owner,'canonical',h));
 if(canonical){if(canonical.size!==n)fail();return{kind:'canonical',head:canonical}}
 const row=await p(env.JOBS,`SELECT 1 ok FROM kantent_canonical_archive_objects a JOIN kantent_canonical_imports i ON i.owner=a.owner AND i.plan_digest=a.plan_digest
 WHERE a.owner=? AND a.sha=? AND a.bytes=? AND i.state IN ('verified','seeded') LIMIT 1`,owner,h,n).first();
 if(!row)fail();const archived=await env.ARTIFACTS.head(key(owner,'archive',h));if(!archived||archived.size!==n)fail();
 return{kind:'archive',head:archived};
}
async function snapshotJson(env,m,ref){
 if(!ref||ref.bytes<2||ref.bytes>8*1024*1024)fail();
 const l=await locate(env,m.ownerId,ref.sha256,ref.bytes),o=await env.ARTIFACTS.get(key(m.ownerId,l.kind,ref.sha256),{onlyIf:{etagMatches:l.head.etag}});
 if(!o||typeof o.arrayBuffer!=='function'||o.size!==ref.bytes)fail();const b=new Uint8Array(await o.arrayBuffer());if(await hashBytes(b)!==ref.sha256)fail();return JSON.parse(dec.decode(b));
}
async function activeLanguage(env,m,language){
 if(env.KANTENT_PUBLICATION_PAUSED==='1'||find(m,'review/.publication-paused'))fail();
 const s=find(m,'review/.ai-control/state.json');
 if(s){const d=await snapshotJson(env,m,s);if(d.version!==1||!Array.isArray(d.paused)||d.paused.some(l=>!['ru','tg','uz'].includes(l))||d.paused.includes(language))fail()}
}
async function authorityRow(env,actor,digest){
 const j=await p(env.JOBS,`SELECT * FROM kantent_canonical_jobs WHERE owner=? AND digest=? AND epoch=? AND source_revision=? AND state='committed' AND scope='kantent.manage' AND ${authSQL}`,
 actor.ownerId,digest,actor.epoch,env.KANTENT_CURRENT_RELEASE_SHA256,...authArgs(actor)).first();
 if(!j)fail();
 if(['approve_video_package','approve_expert_video_package'].includes(j.tool_name)){
  const proof=await p(env.JOBS,`SELECT request_id FROM kantent_owner_exact_approvals WHERE owner=? AND epoch=? AND consumed_job_digest=? AND request_id=? AND action_digest=? AND evidence_digest=? AND release_digest=? AND snapshot_digest=? AND capability=? AND confirmed_ms IS NOT NULL AND consumed_ms IS NOT NULL`,
   actor.ownerId,actor.epoch,digest,j.approval_request_id,j.approval_action_digest,j.approval_evidence_digest,j.source_revision,j.previous_digest,j.tool_name).first();
  if(!proof)fail();return{job:j,kind:'exact-owner'};
 }
 if(j.tool_name==='weekly-expert-approval-v1'){
  const standing=await p(env.JOBS,'SELECT * FROM kantent_weekly_expert_approval_receipts WHERE owner=? AND epoch=? AND job_digest=? AND source_revision=? AND source_snapshot=?',actor.ownerId,actor.epoch,digest,j.source_revision,j.previous_digest).first();
  if(!standing)fail();return{job:j,kind:'weekly-expert',standing};
 }
 fail();
}
function reviewFolder(file,id,lang){
 const candidate='review/'+id+(lang==='ru'?'':'/'+lang),promo='review/promos/'+id+'/'+lang;
 return [candidate,promo].find(x=>file===x+'/approval.json'||file.startsWith(x+'/approvals/')&&/^[a-zA-Z0-9_-]+\.json$/.test(file.slice(x.length+'/approvals/'.length)))??null;
}
async function approvalCandidate(env,actor,args,{weeklyClock=Date.now,skipWeeklyFreshness=false}={}){
 const auth=await authorityRow(env,actor,args.approvalJobDigest);
 const store=createCanonicalD1Store({db:env.JOBS,bucket:env.ARTIFACTS,actor,scope:'kantent.manage',sourceRevision:env.KANTENT_CURRENT_RELEASE_SHA256});
 const result=await store.statusByDigest(args.approvalJobDigest),head=await store.current();
 if(result?.state!=='committed'||!head||!Array.isArray(result.receipt?.delta)||result.receipt.jobDigest!==args.approvalJobDigest)fail();
 if(auth.kind==='exact-owner'&&result.receipt.exactApproval?.requestId!==auth.job.approval_request_id)fail();
 const m=head.manifest;await activeLanguage(env,m,args.language);
 const mapRef=find(m,'content/publication-destinations.json');
 if(mapRef?.sha256!==env.KANTENT_ZERNIO_DESTINATIONS_SHA256)fail();
 const destinations=await snapshotJson(env,m,mapRef),route=zernioTargetAccountFromMap(destinations,args.language,args.platform,{},args.accountId);
 const spec=expertDuplicateDestinationFromMap(destinations,args.language,args.platform,args.accountId)??destinations.videoDestinations?.[args.language]?.platforms?.[args.platform];
 if(spec?.zernioPublishingAuthorized!==true)fail();
 const choices=[];
 for(const e of result.receipt.delta){
  if(e.deleted||!/^review\/.+\/(?:approval\.json|approvals\/[a-zA-Z0-9_-]+\.json)$/.test(e.path))continue;
  const r=find(m,e.path);if(!r||r.sha256!==e.sha256||r.bytes!==e.bytes)continue;
  const approval=await snapshotJson(env,m,r),intent=approval?.publicationIntent;
  if(!id(approval?.episodeId)||approval.state!=='approved-for-zernio-publishing'||!intent||!['now','scheduled'].includes(intent.mode)||!Number.isFinite(Date.parse(approval.approvedAt)))continue;
  const folder=reviewFolder(e.path,approval.episodeId,args.language);if(!folder)continue;
  if(auth.kind==='weekly-expert'&&(approval.authority!=='weekly-expert'||approval.publicationIntent.weeklyExpert?.binding!==auth.standing.weekly_binding||auth.standing.approval_path!==e.path||auth.standing.approval_sha!==r.sha256))continue;
  if(auth.kind==='exact-owner'&&approval.authority==='weekly-expert')continue;
  const targets=intent.platforms?.filter(t=>t.platform===args.platform&&t.accountId===args.accountId);if(targets?.length!==1)continue;
  const target=targets[0],scheduledFor=publicationScheduledFor(intent,args.platform),scheduledMs=intent.mode==='scheduled'?Date.parse(scheduledFor):null;
  if(validatePublicationTarget(target).length||validatePublicationSchedule({mode:intent.mode,platforms:[target],...(intent.scheduledFor?{scheduledFor:intent.scheduledFor}:{})}).length||user(target.accountName)!==user(route.expectedUsername)||Date.parse(approval.approvedAt)>Date.now())fail();
  if(approval.episodeId.startsWith('expert-')&&(intent.mode!=='scheduled'||scheduledMs<=Date.now()+20*60000))fail();
  const exported=approval.platformPackages?.[args.platform];if(!exported||!H(exported.contentHash)||!H(exported.videoSha256)||exported.sharedMediaOwner!==undefined&&exported.sharedMediaOwner!=='instagram')fail();
  const mediaDir=exported.sharedMediaOwner==='instagram'?folder+'/instagram':args.platform==='instagram'?folder:folder+'/'+args.platform;
  const mediaPath=mediaDir+'/'+(args.role==='video'?'video.mp4':'cover.jpg'),media=find(m,mediaPath),wanted=args.role==='video'?exported.videoSha256:exported.coverSha256;
  if(!H(wanted)||!media||media.sha256!==wanted||media.bytes<=0)fail();
  choices.push({approval,approvalRef:r,target,scheduledFor,scheduledMs,folder,media,mapRef});
 }
 if(!choices.length)fail();const chosen=choices.find(x=>x.approvalRef.path.endsWith('/approval.json'))??choices[0];
 if(choices.some(c=>JSON.stringify(c.target)!==JSON.stringify(chosen.target)||c.media.sha256!==chosen.media.sha256||c.scheduledMs!==chosen.scheduledMs))fail();
 // Never hand out a new transfer URL for an already-issued post. Existing IDs
 // are reconciled by GET, including an ambiguous/failed previous create.
 const local=find(m,chosen.folder+'/publications.json');
 if(local){const old=await snapshotJson(env,m,local);if(old.schemaVersion!==1||!Array.isArray(old.records))fail();
  if(old.records.flatMap(r=>r.platforms??[]).some(r=>r.platform===args.platform&&r.accountId===args.accountId&&(r.postId||r.zernioPostId)))fail()}
 const global=find(m,'content/feedback/publications.json');
 let records=[];
 if(global){const old=await snapshotJson(env,m,global);if(!Array.isArray(old.records))fail();records=old.records;
  if(records.some(r=>r.content?.id===chosen.approval.episodeId&&r.platform===args.platform&&r.accountId===args.accountId&&(r.zernioPostId||r.postId)))fail()}
 if(auth.kind==='weekly-expert'){
  if(!global||route.expertDuplicate||spec.weeklyStandingApproval===false||spec.expertPrimaryPublicationAuthorized===false||!['ru','uz'].includes(args.language))fail();
  const q=chosen.approval.publicationIntent.weeklyExpert,now=weeklyClock(),start=Date.parse(q?.startedAt);
  const localDay=x=>new Date(x+8*3600000).toISOString().slice(0,10);
  // Original standing route is the current Sunday run for the next Monday-
  // Sunday; never treat a past standing approval as a new posting window.
  if(!Number.isFinite(start)||new Date(start+8*3600000).getUTCDay()!==0||localDay(start)!==localDay(now)||q.weekStart!==localDay(start+86400000))fail();
  const policy=await snapshotJson(env,m,find(m,'content/weekly-autopilot.json')),fourth=policy.fourthFormat;
  if(policy.enabled!==true||policy.run?.taskName!=='hsk-hafta-rejachisi'||!policy.run.languages?.includes(args.language)||policy.approval?.standingOwnerApproval!==true||
   fourth?.standingOwnerApproval!==true||fourth.approvalMode!=='owner-standing-approval-2026-12-19'||fourth.prepareDuringWeeklyRun!==true||!fourth.primaryLanguages?.includes(args.language)||fourth.prepareLanguages?.[args.language]?.active!==true||
   !Array.isArray(q.gates)||JSON.stringify(q.gates)!==JSON.stringify(policy.approval.requiredGates.map(name=>({name,passed:true}))))fail();
  const calendar=await snapshotJson(env,m,find(m,'content/calendar.json')),row=calendar.expertQueue?.items?.find(x=>x.id===chosen.approval.episodeId&&x.status==='reserved');
  const slot=row?.reservation?.targets?.find(t=>t.auto===true&&t.language===args.language&&t.platform===args.platform&&t.accountKey===args.platform+'/'+args.accountId);
  if(!slot||Date.parse(slot.scheduledFor)!==chosen.scheduledMs||row.date<q.weekStart||row.date>localDay(start+7*86400000))fail();
  if(records.some(r=>r.accountId===args.accountId&&r.platform===args.platform&&r.content?.id!==chosen.approval.episodeId&&['scheduled','processing','pending','published'].includes(r.status)&&
   Math.abs(Date.parse(r.scheduledFor??r.publishedAt)-chosen.scheduledMs)<1800000))fail();
  const proof=q.accounts?.find(a=>a.platform===args.platform&&a.accountId===args.accountId&&a.scheduledFor===chosen.scheduledFor),at=Date.parse(proof?.checkedAt);
  const targetDigest=await hash({target:chosen.target,scheduledFor:chosen.scheduledFor??null,mode:chosen.approval.publicationIntent.mode});
  if(!skipWeeklyFreshness){
   const fresh=proof?.connected===true&&proof.slotFree===true&&proof.settingsVerified===true&&Number.isFinite(at)&&at>=start&&at<=now&&now-at<=1800000;
   if(!fresh){
    const r=await p(env.JOBS,`SELECT checked_ms FROM kantent_weekly_expert_account_refreshes WHERE owner=? AND job_digest=? AND platform=? AND account_id=? AND approval_sha=? AND weekly_binding=? AND target_digest=?
      AND checked_ms>? AND checked_ms<=? AND checked_ms>=? ORDER BY checked_ms DESC LIMIT 1`,actor.ownerId,args.approvalJobDigest,args.platform,args.accountId,chosen.approvalRef.sha256,q.binding,targetDigest,at,now,now-1800000).first();
    if(!r)fail();
   }
  }
  chosen.weekly={binding:q.binding,start,at,targetDigest};
 }
 return{...chosen,head,authority:auth.kind};
}
export async function issuePublicationMedia({env,owner,deadline,args,weeklyClock=Date.now}){
 if(!publicationMediaEnabled(env)||!args||Object.keys(args).sort().join(',')!=='accountId,approvalJobDigest,language,platform,role'||!H(args.approvalJobDigest)||!account(args.accountId)||
 !['ru','tg','uz'].includes(args.language)||!['instagram','facebook','tiktok','youtube','threads'].includes(args.platform)||!['video','cover'].includes(args.role))fail();
 const actor=actorFrom(owner,deadline),chosen=await approvalCandidate(env,actor,args,{weeklyClock}),l=await locate(env,actor.ownerId,chosen.media.sha256,chosen.media.bytes),object=await env.ARTIFACTS.get(key(actor.ownerId,l.kind,chosen.media.sha256),{onlyIf:{etagMatches:l.head.etag}});
 const stream=object?.body;if(!stream||object.size!==chosen.media.bytes)fail();await verifyStream(stream,{sha256:chosen.media.sha256,bytes:chosen.media.bytes});
 const after=await currentManifest(env,actor.ownerId,env.KANTENT_CURRENT_RELEASE_SHA256);
 if(find(after.value,chosen.approvalRef.path)?.sha256!==chosen.approvalRef.sha256||find(after.value,chosen.media.path)?.sha256!==chosen.media.sha256||find(after.value,chosen.mapRef.path)?.sha256!==chosen.mapRef.sha256)fail();
 await activeLanguage(env,after.value,args.language);
 const now=Date.now(),expires=Math.min(now+30*60000,actor.tokenExpiryMs,chosen.scheduledMs??Number.MAX_SAFE_INTEGER);
 if(now>=actor.deadlineMs||expires<=now||!await p(env.JOBS,'SELECT 1 ok WHERE '+authSQL,...authArgs(actor)).first())fail();
 const secret=token(),tokenSha=await shaToken(secret),targetDigest=await hash({target:chosen.target,scheduledFor:chosen.scheduledFor??null,mode:chosen.approval.publicationIntent.mode});
 const row=await p(env.JOBS,`INSERT INTO kantent_publication_media_capabilities(token_sha,owner,epoch,grant_id,grant_client,grant_resource,source_revision,approval_job,approval_path,approval_sha,destination_sha,language,platform,account_id,role,media_path,media_sha,media_bytes,object_etag,storage_kind,target_digest,scheduled_ms,created_ms,expires_ms)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${authSQL} RETURNING token_sha`,
 tokenSha,actor.ownerId,actor.epoch,actor.grantId,actor.clientId,actor.resource,env.KANTENT_CURRENT_RELEASE_SHA256,args.approvalJobDigest,chosen.approvalRef.path,chosen.approvalRef.sha256,chosen.mapRef.sha256,args.language,args.platform,args.accountId,args.role,chosen.media.path,chosen.media.sha256,chosen.media.bytes,l.head.etag,l.kind,targetDigest,chosen.scheduledMs,now,expires,...authArgs(actor)).first();
 if(!row)fail();
 return{mediaUrl:ORIGIN+PREFIX+secret,role:args.role,sha256:chosen.media.sha256,bytes:chosen.media.bytes,expiresAt:new Date(expires).toISOString(),target:chosen.target,
 mode:chosen.approval.publicationIntent.mode,...(chosen.scheduledFor?{scheduledFor:chosen.scheduledFor}:{}),approvalAuthority:chosen.authority,approvalJobDigest:args.approvalJobDigest,targetDigest,
 providerPreflightRequired:true,publicationDispatched:false};
}
function parseRange(raw,n){
 if(!raw)return null;const m=/^bytes=(\d*)-(\d*)$/.exec(raw);if(!m||!m[1]&&!m[2]||m[1].length>15||m[2].length>15)return false;
 const first=m[1]?Number(m[1]):null,end=m[2]?Number(m[2]):null;
 if(first===null){if(!end||!Number.isSafeInteger(end))return false;const length=Math.min(end,n);return{offset:n-length,length}}
 if(!Number.isSafeInteger(first)||first>=n||end!==null&&(!Number.isSafeInteger(end)||end<first))return false;
 return{offset:first,length:(end===null?n-1:Math.min(end,n-1))-first+1};
}
const response=(status=404,headers={})=>new Response(null,{status,headers:{'cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',...headers}});
export function isPublicationMediaPath(path){return path.startsWith(PREFIX)}
export async function servePublicationMedia(request,env){
 try{
  const url=new URL(request.url),opaque=url.pathname.slice(PREFIX.length);
  if(!publicationMediaEnabled(env)||url.origin!==ORIGIN||!T(opaque)||url.search||!['GET','HEAD'].includes(request.method))return response();
  const h=await shaToken(opaque),row=await p(env.JOBS,`SELECT c.* FROM kantent_publication_media_capabilities c JOIN kantent_owner o ON o.id=c.owner JOIN kantent_owner_grants g ON g.id=c.grant_id AND g.owner=c.owner
  WHERE c.token_sha=? AND o.active=1 AND o.consent_epoch=c.epoch AND g.client_id=c.grant_client AND g.resource=c.grant_resource AND g.revoked_ms IS NULL
  AND g.redeemed_ms IS NOT NULL AND g.expires_ms>${nowSQL} AND c.expires_ms>${nowSQL} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage')`,h).first();
  if(!row||row.source_revision!==env.KANTENT_CURRENT_RELEASE_SHA256||row.destination_sha!==env.KANTENT_ZERNIO_DESTINATIONS_SHA256)return response();
  const m=(await currentManifest(env,row.owner,row.source_revision)).value;
  if(find(m,row.approval_path)?.sha256!==row.approval_sha||find(m,'content/publication-destinations.json')?.sha256!==row.destination_sha||find(m,row.media_path)?.sha256!==row.media_sha||find(m,row.media_path)?.bytes!==row.media_bytes)return response();
  await activeLanguage(env,m,row.language);
  const range=parseRange(request.headers.get('range'),row.media_bytes);if(range===false)return response(416,{'content-range':'bytes */'+row.media_bytes,'accept-ranges':'bytes'});
  const options={onlyIf:{etagMatches:row.object_etag},...(range?{range}:{})},object=await env.ARTIFACTS.get(key(row.owner,row.storage_kind,row.media_sha),options);
  const body=object?.body;if(!body||object.etag!==row.object_etag||object.size!==row.media_bytes)return response();
  const length=range?range.length:row.media_bytes;
  const headers={'cache-control':'private, no-store','content-type':row.role==='video'?'video/mp4':'image/jpeg','content-length':String(length),'accept-ranges':'bytes','referrer-policy':'no-referrer','x-content-type-options':'nosniff',...(range?{'content-range':'bytes '+range.offset+'-'+(range.offset+length-1)+'/'+row.media_bytes}:{})};
  if(request.method==='HEAD'){await body.cancel();return new Response(null,{status:range?206:200,headers})}
  return new Response(range?body:checkedByteStream(body,{sha256:row.media_sha,bytes:row.media_bytes}),{status:range?206:200,headers});
 }catch{return response()}
}

// New connected-provider result: caller selects an actual post ID, but only
// authentic provider GET containing the exact previously issued media URL
// can establish a new initial receipt. Provider-rehosted URL without exact
// source evidence is a reconciliation HOLD, never an inferred media match.
export async function loadConnectedPublicationHandoff(env,{identity,folder,approvalRef,destinationRef,language,target,approval,exported,videoRef,postId}){
 if(!H(identity?.jobDigest)||identity.ownerId!=='kantent_owner'||identity.scope!=='kantent.manage'||!account(postId)||target.accountId===undefined||
 !H(videoRef.sha256)||exported.videoSha256!==videoRef.sha256||destinationRef.sha256!==env.KANTENT_ZERNIO_DESTINATIONS_SHA256||
 env.KANTENT_PUBLICATION_MEDIA_ENABLED!=='1')fail();
 const targetDigest=await hash({target,scheduledFor:publicationScheduledFor(approval.publicationIntent,target.platform)??null,mode:approval.publicationIntent.mode});
 const rows=await p(env.JOBS,`SELECT token_sha,approval_path,approval_sha,created_ms FROM kantent_publication_media_capabilities
 WHERE owner=? AND epoch=? AND source_revision=? AND destination_sha=? AND language=? AND platform=? AND account_id=? AND role='video' AND media_path=? AND media_sha=? AND media_bytes=? AND target_digest=?`,
 identity.ownerId,identity.epoch,identity.sourceRevision,destinationRef.sha256,language,target.platform,target.accountId,videoRef.path,videoRef.sha256,videoRef.bytes,targetDigest).all();
 const m=(await currentManifest(env,identity.ownerId,identity.sourceRevision)).value,valid=new Set();
 for(const r of rows.results??[]){
  // Main approval or canonical per-platform archived approval is allowed
  // only if fully identical to the current selected approved target/asset.
  if(!r.approval_path.startsWith(folder+'/')||find(m,r.approval_path)?.sha256!==r.approval_sha||r.created_ms<Date.parse(approval.approvedAt))continue;
  const candidate=await snapshotJson(env,m,find(m,r.approval_path)),match=candidate.publicationIntent?.platforms?.find(t=>t.platform===target.platform&&t.accountId===target.accountId);
  if(candidate.episodeId===approval.episodeId&&candidate.approvedAt===approval.approvedAt&&candidate.platformPackages?.[target.platform]?.videoSha256===videoRef.sha256&&JSON.stringify(match)===JSON.stringify(target)&&H(r.token_sha))valid.add(r.token_sha);
 }
 if(!valid.size)fail();
 const version=env.ZERNIO_API_VERSION??'v1';if(!['v1','v2'].includes(version))fail();
 return{version,verifySourceMedia:async post=>{
  const videos=post?.mediaItems?.filter(m=>m.type==='video');
  if(!Array.isArray(videos)||videos.length!==1||post.mediaItems.length!==1||typeof videos[0].url!=='string')return false;
  let url;try{url=new URL(videos[0].url)}catch{return false}
  if(url.origin!==ORIGIN||!url.pathname.startsWith(PREFIX)||url.search||url.hash||!T(url.pathname.slice(PREFIX.length)))return false;
  return valid.has(await shaToken(url.pathname.slice(PREFIX.length)));
 }};
}

// Trusted scheduled-agent service callback only. Original account readback
// refresh extends the *same* binding in the *same* Sunday run, not approval or
// a second post. No public invocation or caller-typed connected/slot flags.
export async function refreshWeeklyPublicationAccount({env,owner,deadline,args,verifyProviderAccountSlot,clock=Date.now}){
 if(!publicationMediaEnabled(env)||typeof verifyProviderAccountSlot!=='function')fail();
 const actor=actorFrom(owner,deadline),chosen=await approvalCandidate(env,actor,args,{weeklyClock:clock,skipWeeklyFreshness:true});
 if(chosen.authority!=='weekly-expert'||!chosen.weekly)fail();
 const q={ownerId:actor.ownerId,epoch:actor.epoch,approvalJobDigest:args.approvalJobDigest,approvalSha256:chosen.approvalRef.sha256,weeklyBinding:chosen.weekly.binding,targetDigest:chosen.weekly.targetDigest,
  platform:args.platform,accountId:args.accountId,scheduledFor:chosen.scheduledFor,target:chosen.target};
 const proof=await verifyProviderAccountSlot(q),at=Date.parse(proof?.checkedAt),now=clock();
 if(proof?.verified!==true||proof.connected!==true||proof.slotFree!==true||proof.settingsVerified!==true||!H(proof.receiptDigest)||
 !Number.isFinite(at)||at<=chosen.weekly.at||at>now||now-at>1800000||Object.entries(q).some(([k,v])=>JSON.stringify(proof[k])!==JSON.stringify(v)))fail();
 const current=await approvalCandidate(env,actor,args,{weeklyClock:clock,skipWeeklyFreshness:true});
 if(current.approvalRef.sha256!==q.approvalSha256||current.weekly?.binding!==q.weeklyBinding||current.weekly?.targetDigest!==q.targetDigest)fail();
 const row=await p(env.JOBS,`INSERT INTO kantent_weekly_expert_account_refreshes(owner,job_digest,platform,account_id,approval_sha,weekly_binding,target_digest,checked_ms,provider_receipt_sha)
 SELECT ?,?,?,?,?,?,?,?,? WHERE ${authSQL} RETURNING provider_receipt_sha`,actor.ownerId,args.approvalJobDigest,args.platform,args.accountId,q.approvalSha256,q.weeklyBinding,q.targetDigest,at,proof.receiptDigest,...authArgs(actor)).first();
 if(!row)fail();return{state:'verified-current-weekly-account-refresh',checkedAt:proof.checkedAt,receiptDigest:proof.receiptDigest};
}
