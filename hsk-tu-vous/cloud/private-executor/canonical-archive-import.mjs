import {verifyStream} from './verified-stream.mjs';
// Operator-only private archive bootstrap. This module registers no MCP route.
// Select one exact tree/revision; never flatten alternate branch paths or copy
// archive bytes into duplicate R2 objects. Membership proves verified archive.
import {dataPath,hashBytes,verifiedSnapshotWeb} from './canonical-snapshot-contract.mjs';
import {standalonePath} from './standalone-project-contract.mjs';
import {createCanonicalD1Store} from './canonical-d1-store.mjs';
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),G=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const treeId=x=>['primary','uzbek','growth-ci'].includes(x),localeSet=new Set(['ru-RU','tg-TJ','uz-UZ']),slug=x=>typeof x==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const MAX=16*1024*1024,NOW="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const fail=x=>{throw Error(x)};
const guard=`EXISTS(SELECT 1 FROM kantent_owner o JOIN kantent_owner_grants g ON g.owner=o.id
 WHERE o.id=? AND o.active=1 AND o.consent_epoch=? AND g.id=? AND g.client_id=? AND g.resource=?
 AND g.revoked_ms IS NULL AND g.redeemed_ms IS NOT NULL AND g.expires_ms>${NOW}
 AND ?>${NOW} AND ?>${NOW} AND EXISTS(SELECT 1 FROM json_each(g.scope_json) WHERE value='kantent.manage'))`;
const scoped=a=>[a.ownerId,a.epoch,a.grantId,a.clientId,a.resource,a.tokenExpiryMs,a.deadlineMs];
async function exactObject(bucket,key,digest,bytes){
 const o=await bucket.get(key);if(!o||!Number.isSafeInteger(o.size)||o.size<0||o.size>MAX||bytes!==undefined&&o.size!==bytes)fail('archive-object-missing');
 const b=new Uint8Array(await o.arrayBuffer());if(await hashBytes(b)!==digest)fail('archive-object-integrity');return b;
}
function selectedRecord(r,selection){
 const parts=r.path.split('/');
 if(parts[0]==='videos')return selection.workingSet==='active-archive'&&r.tree==='primary'&&r.sourceRevision===selection.sourceRevision&&standalonePath(r.path)&&(r.locale==='unspecified'||selection.locales.includes(r.locale))?r.path:null;
 if(parts[0]!=='hsk-tu-vous')return null;
 const p=parts.slice(1).join('/');
 const shared=/^public\/(?:branding|cta|sfx)\//.test(p);
 if(!dataPath(p)){if(shared&&!p.endsWith('/.gitkeep'))fail('archive-shared-asset-path');return null;} // original archive remains untouched
 const pathLang=/^content\/locales\/(ru|tg|uz)\//.exec(p)?.[1]??/^review\/(?:promos\/)?[^/]+\/(ru|tg|uz)\//.exec(p)?.[1]??/^public\/generated\/(ru|tg|uz)\//.exec(p)?.[1];
 const realLang=pathLang?({ru:'ru-RU',tg:'tg-TJ',uz:'uz-UZ'}[pathLang]):null;
 if(realLang&&r.locale!=='unspecified'&&r.locale!==realLang)fail('archive-locale-conflict');
 if(realLang&&!selection.locales.includes(realLang)||r.locale!=='unspecified'&&!selection.locales.includes(r.locale))return null;
 if(selection.workingSet==='active-archive')return p;
 if(shared||p.startsWith('.cta-voice-cache/'))return p;
 if(p.startsWith('content/')&&/\.(?:json|jsonl|md|txt)$/i.test(p)&&!p.startsWith('content/archive/'))return p;
 const chosen=selection.episodeIds.some(id=>p.split('/').includes(id));
 // Core owner status, approval, publication and working-copy metadata survives
 // even when a large historical preview is not restored into current scratch.
 if(p.startsWith('review/')&&(/\/(?:status|episode|content-identity|approval|publication(?:s|[-_][^/]*)?)\.json$/i.test(p)||
    /^review\/\.ai-control\/[^/]+\.jsonl?$/.test(p)))return p;
 if(chosen&&(p.startsWith('review/')||p.startsWith('public/')))return p;
 // Static asset source is pinned by the deployment manifest; only selected
 // actual episode-dependent art/voice/cues are restored from private archive.
 return null;
}
export async function planArchiveImport({bucket,ownerId,archiveSha,archiveKeyId,releaseRevision,selection,authorizationEpoch=0}){
 if(!H(archiveSha)||archiveKeyId!==undefined&&!H(archiveKeyId))fail('archive-location');
 const key=archiveKeyId??archiveSha;
 const raw=await exactObject(bucket,'archive/v1/snapshots/'+key+'/manifest.json',archiveSha);
 return planVerifiedArchive({m:JSON.parse(dec.decode(raw)),ownerId,archiveSha,archiveKeyId,releaseRevision,selection,authorizationEpoch});
}
// Metadata-only planner; caller above verifies the operator-pinned immutable JSON bytes.
export async function planVerifiedArchive({m,ownerId,archiveSha,archiveKeyId,releaseRevision,selection,authorizationEpoch=0}){
 const full=selection?.workingSet==='active-archive',adds=selection?.supplements??[];
 if(!Number.isSafeInteger(authorizationEpoch)||authorizationEpoch<0||!H(archiveSha)||!H(releaseRevision)||typeof ownerId!=='string'||!treeId(selection?.tree)||!G(selection?.sourceRevision)||
 !Array.isArray(selection?.locales)||!selection.locales.length||new Set(selection.locales).size!==selection.locales.length||selection.locales.some(x=>!localeSet.has(x))||
 !H(selection.sharedAssetsManifestSha256)||!Array.isArray(selection.episodeIds)||selection.episodeIds.length>50000||selection.episodeIds.some(x=>!slug(x))||
 (selection.workingSet!==undefined&&!full)||!Array.isArray(adds)||adds.length>2||adds.length&&!full||full&&(selection.tree!=='primary'||selection.episodeIds.length))fail('archive-selection');
 const sources=[{tree:selection.tree,sourceRevision:selection.sourceRevision},...adds];
 if(sources.some(x=>!x||!treeId(x.tree)||!G(x.sourceRevision)||Object.keys(x).sort().join(',')!=='sourceRevision,tree')||new Set(sources.map(x=>x.tree)).size!==sources.length)fail('archive-supplement');
 if(m?.version!==1||!H(m.sourceManifestSha256)||archiveKeyId!==undefined&&m.sourceManifestSha256!==archiveKeyId||!Array.isArray(m.trees)||!Array.isArray(m.files)||m.files.length>50000||
 sources.some(s=>!m.trees.some(t=>t.id===s.tree&&t.sourceRevision===s.sourceRevision)))fail('archive-manifest');
 const accepted=new Map(),origins=new Map(),shadowed=[];let omitted=0;
 for(const s of sources){
  const seen=new Set();
  for(const r of m.files){
   if(r.tree!==s.tree)continue;
   if(r.sourceRevision!==s.sourceRevision||r.tier!=='A'||typeof r.path!=='string'||!H(r.sha256)||!Number.isSafeInteger(r.bytes)||r.bytes<0||!['unspecified',...localeSet].includes(r.locale)||r.gitBlobSha1!==undefined&&!G(r.gitBlobSha1))fail('archive-row');
   const p=selectedRecord(r,selection);if(!p){omitted++;continue}
   if(seen.has(p)||r.bytes>512*1024*1024)fail('archive-selected-path');seen.add(p);
   const prior=accepted.get(p);
   if(prior){
    if(prior.sha256!==r.sha256||prior.bytes!==r.bytes)shadowed.push({path:p,selected:origins.get(p),alternate:s.tree,sha256:r.sha256,bytes:r.bytes});
    continue;
   }
   // First tree is the live source of truth, supplements fill absent paths only.
   // Their colliding originals remain immutable and restorable in the archive.
   origins.set(p,s.tree);accepted.set(p,{path:p,bytes:r.bytes,sha256:r.sha256});
  }
 }
 const entries=[...accepted.values()],shared=entries.filter(e=>/^public\/(?:branding|cta|sfx)\//.test(e.path)).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 if(await hashBytes(enc.encode(JSON.stringify(shared)))!==selection.sharedAssetsManifestSha256||!shared.some(e=>e.path==='public/branding/hsk-ai-logo-1024.png')||!shared.some(e=>e.path==='public/sfx/live/manifest.json'))fail('archive-shared-assets-proof');
 const snapshot=await verifiedSnapshotWeb({version:1,ownerId,sourceRevision:releaseRevision,entries});
 const selected={tree:selection.tree,sourceRevision:selection.sourceRevision,locales:[...selection.locales].sort(),episodeIds:[...new Set(selection.episodeIds)].sort(),sharedAssetsManifestSha256:selection.sharedAssetsManifestSha256,
 ...(full?{workingSet:'active-archive',supplements:adds.map(x=>({tree:x.tree,sourceRevision:x.sourceRevision}))}:{})};
 const uniqueObjects=new Map();for(const e of snapshot.value.entries){const old=uniqueObjects.get(e.sha256);if(old&&old.bytes!==e.bytes)fail('archive-digest-size');uniqueObjects.set(e.sha256,{sha256:e.sha256,bytes:e.bytes})}
 const objects=[...uniqueObjects.values()].sort((a,b)=>a.sha256.localeCompare(b.sha256));
 if(!objects.length||!snapshot.value.entries.some(x=>x.path==='content/calendar.json'))fail('archive-required-content');
 const plan={version:1,authorizationEpoch,archiveSha,...(archiveKeyId?{archiveKeyId}:{}),sourceManifestSha:m.sourceManifestSha256,selection:selected,snapshotDigest:snapshot.digest,ownerId,releaseRevision,
 ...(full?{shadowedCount:shadowed.length,shadowedDigest:await hashBytes(enc.encode(JSON.stringify(shadowed)))}:{})};
 return {planDigest:await hashBytes(enc.encode(JSON.stringify(plan))),plan,manifest:snapshot.value,objects,omitted};
}
export function createArchiveImporter({db,bucket,actor,sourceRevision,memo}){
 if(actor?.verified!==true||!actor.scopes?.includes('kantent.manage')||!H(sourceRevision))fail('archive-owner');
 const p=(sql,...args)=>db.prepare(sql).bind(...args),auth=()=>p('SELECT 1 ok WHERE '+guard,...scoped(actor)).first();
 async function load(config){
  if(!await auth())fail('archive-owner-expired');
  const pin=JSON.stringify([actor.ownerId,actor.epoch,sourceRevision,config.archiveSha,config.archiveKeyId??null,config.selection]);
  if(memo?.pin===pin)return memo.plan;
  const plan=await planArchiveImport({bucket,ownerId:actor.ownerId,archiveSha:config.archiveSha,archiveKeyId:config.archiveKeyId,releaseRevision:sourceRevision,selection:config.selection,authorizationEpoch:actor.epoch});
  // Process-local, single immutable map only. A cold Durable Object recomputes it.
  // Authorization above and every authoritative D1 write are independent of this cache.
  if(memo){memo.pin=pin;memo.plan=plan;}
  return plan;
 }
 const row=(digest)=>p(`SELECT i.* FROM kantent_canonical_imports i WHERE i.owner=? AND i.plan_digest=? AND i.epoch=? AND ${guard}`,actor.ownerId,digest,actor.epoch,...scoped(actor)).first();
 return{
  async begin(config){const q=await load(config);
   // Recompute exact approved plan on cold continuation; DB stores only stable
   // immutable manifest and snapshot identity, no external path or secret.
   await p(`INSERT INTO kantent_canonical_imports(owner,plan_digest,archive_digest,snapshot_digest,source_revision,epoch,objects,state)
      SELECT ?,?,?,?,?,?,?,'verifying' WHERE ${guard} ON CONFLICT(owner,plan_digest) DO NOTHING`,
      actor.ownerId,q.planDigest,q.plan.archiveSha,q.plan.snapshotDigest,sourceRevision,actor.epoch,q.objects.length,...scoped(actor)).run();
   const i=await row(q.planDigest);if(!i||i.snapshot_digest!==q.plan.snapshotDigest||i.objects!==q.objects.length)fail('archive-plan-conflict');
   return{planDigest:q.planDigest,snapshotDigest:q.plan.snapshotDigest,cursor:i.cursor,objects:i.objects,selectedPaths:q.manifest.entries.length,omitted:q.omitted,state:i.state}
  },
  // Bounded resumable operator calls; no hidden scheduler or public endpoint.
  async verifyBatch(config,{maxObjects=16}={}){
   if(!Number.isSafeInteger(maxObjects)||maxObjects<1||maxObjects>32)fail('archive-batch');
   const q=await load(config);let i=await row(q.planDigest);
   if(!i||i.snapshot_digest!==q.plan.snapshotDigest||i.objects!==q.objects.length)fail('archive-plan-missing');
   if(i.state!=='verifying')return{state:i.state,cursor:i.cursor,objects:i.objects,planDigest:q.planDigest};
   // Hash actual existing R2 streams. Four at a time, never collect media bytes in memory.
   // A rejected/missing member leaves the entire batch cursor unchanged; retries are immutable.
   const batch=[];let size=0;
   for(const obj of q.objects.slice(i.cursor,i.cursor+maxObjects)){
    if(batch.length&&size+obj.bytes>64*1024*1024)break;
    batch.push(obj);size+=obj.bytes;
   }
   if(!batch.length)fail('archive-empty-batch');
   let idx=0;
   const verify=async()=>{while(idx<batch.length){const object=batch[idx++];
    const archived=await bucket.get('archive/v1/objects/'+object.sha256.slice(0,2)+'/'+object.sha256);
    if(!archived||archived.size!==object.bytes)fail('archive-object-missing');
    await verifyStream(archived.body??new ReadableStream({start(c){c.close()}}),{bytes:object.bytes,sha256:object.sha256});
   }};
   // Wait for siblings to settle even if one corrupt object fails.
   const verified=await Promise.allSettled(Array.from({length:Math.min(4,batch.length)},verify));
   const failure=verified.find(r=>r.status==='rejected');if(failure)throw failure.reason;
   const compact=JSON.stringify(batch.map(({sha256,bytes})=>[sha256,bytes]));
   const next=i.cursor+batch.length;
   // SQLite batch is atomic. Cursor+grant checked at both writes. Every verified object must
   // be indexed with its exact size before the durable cursor becomes visible to the next alarm.
   const result=await db.batch([
    p(`INSERT INTO kantent_canonical_archive_objects(owner,plan_digest,sha,bytes)
       SELECT ?,?,json_extract(input.value,'$[0]'),json_extract(input.value,'$[1]') FROM json_each(?) input
       WHERE EXISTS(SELECT 1 FROM kantent_canonical_imports i WHERE i.owner=? AND i.plan_digest=? AND i.cursor=? AND i.state='verifying')
       AND ${guard} ON CONFLICT(owner,plan_digest,sha) DO NOTHING`,
       actor.ownerId,q.planDigest,compact,actor.ownerId,q.planDigest,i.cursor,...scoped(actor)),
    p(`UPDATE kantent_canonical_imports SET cursor=?,state=CASE WHEN ?=objects THEN 'verified' ELSE 'verifying' END
       WHERE owner=? AND plan_digest=? AND epoch=? AND cursor=? AND state='verifying' AND ${guard}
       AND NOT EXISTS(SELECT 1 FROM json_each(?) input WHERE NOT EXISTS(
        SELECT 1 FROM kantent_canonical_archive_objects a WHERE a.owner=? AND a.plan_digest=?
        AND a.sha=json_extract(input.value,'$[0]') AND a.bytes=json_extract(input.value,'$[1]')))`,
       next,next,actor.ownerId,q.planDigest,actor.epoch,i.cursor,...scoped(actor),compact,actor.ownerId,q.planDigest)
   ]);
   if(result[1].meta.changes!==1)fail('archive-import-stale');
   i=await row(q.planDigest);if(!i)fail('archive-owner-expired');
   return{state:i.state,cursor:i.cursor,objects:i.objects,planDigest:q.planDigest}
  },
  async finish(config){const q=await load(config),i=await row(q.planDigest);
   if(!i||!['verified','seeded'].includes(i.state)||i.cursor!==i.objects||i.snapshot_digest!==q.plan.snapshotDigest)fail('archive-not-verified');
   if(i.state==='seeded')return{state:'seeded',snapshotDigest:i.snapshot_digest,objects:i.objects,selectedPaths:q.manifest.entries.length,archiveRetained:true};
   const store=createCanonicalD1Store({db,bucket,actor,scope:'kantent.manage',sourceRevision});
   const current=await store.current();if(current&&current.digest!==q.plan.snapshotDigest)fail('archive-existing-current');
   const seeded=current?.digest??await store.seed(q.manifest,{archivePlanDigest:q.planDigest});
   const r=await p(`UPDATE kantent_canonical_imports SET state='seeded' WHERE owner=? AND plan_digest=? AND epoch=? AND state='verified' AND ${guard}`,actor.ownerId,q.planDigest,actor.epoch,...scoped(actor)).run();
   if(r.meta.changes!==1)fail('archive-seed-receipt');
   return{state:'seeded',snapshotDigest:seeded,objects:i.objects,selectedPaths:q.manifest.entries.length,archiveRetained:true}
  }
 };
}
