/**
 * Durable video ↔ script ↔ publication ledger (owner 2026-11-17, content/EXPERIMENTS.md).
 *
 * The verified local publication receipts live in the git-ignored review packages
 * (review/<id>/[<lang>/]publications.json). This module copies each verified
 * Zernio result into the tracked registry content/feedback/publications.json
 * together with what was published: content identity, exact video hash, CTA
 * version and the creative record (script, hook, storytelling, visual style,
 * experiment arm and the brief it was written from). Observations are then
 * joined to it by the Zernio post ID (scripts/content-attribution.mjs), so a
 * result is never matched by date, title or thumbnail.
 *
 *   node scripts/publication-ledger.mjs          dry run: what would be added / updated
 *   node scripts/publication-ledger.mjs --write  write the registry
 *
 * It never invents a field: a receipt without a verified Zernio ID, approval,
 * content identity or video hash is reported and skipped.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TRACKED_PLATFORMS, normalizeUsername, validatePublicationMapping } from "./content-attribution.mjs";
import { editorialPublicationFields } from "./editorial-feedback.mjs";
import { configuredLanguages } from "./language-context.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ledgerLanguages = (root) => (fs.existsSync(path.join(root, "content", "languages.json")) ? configuredLanguages(root) : configuredLanguages());
export const LEDGER_PATH = "content/feedback/publications.json";
const sha = (value) => createHash("sha256").update(value).digest("hex");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const tryJson = (file) => { try { return readJson(file); } catch { return null; } };

/** Read-only protection for isolated comparisons. Tracked provider receipts
 * and local dispatch/history are authoritative even if status.json was reset.
 * Do not interpret absence in the ledger as a fresh provider readback. */
const protectedReviewStage=stage=>/approved|published|scheduled|publishing|publication-(?:processing|partial|failed)/i.test(stage??"")&&stage!=="rendered-pending-owner-approval";
export function assertUnpostedComparison({root=ROOT,reviewRoot,id,language}) {
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id??"")||!ledgerLanguages(root).includes(language)||!reviewRoot)
    throw Error("Invalid motion comparison publication identity");
  const registry=readJson(path.join(root,LEDGER_PATH));
  if(registry.schemaVersion!==1||!Array.isArray(registry.records))
    throw Error("Invalid publication ledger; reconcile before comparison");
  if(registry.records.some(r=>r.content?.id===id&&r.content.language===language))
    throw Error("Motion comparison refuses an existing provider receipt for this locale");
  for(const dir of [reviewRoot,...["youtube","facebook","tiktok","threads","instagram"].map(p=>path.join(reviewRoot,p))]){
    let names;
    try{names=fs.readdirSync(dir);}
    catch(e){if(e.code==="ENOENT")continue;throw e;}
    if(names.includes("approval.json")||names.includes("approvals"))
      throw Error("Motion comparison refuses an existing approval/history");
    if(names.some(name=>/^codex-local-publication-[a-f0-9]{24}\.json$/.test(name)))
      throw Error("Motion comparison refuses existing local publication dispatch history; reconcile first");
    if(names.includes("publications.json")){
      const local=readJson(path.join(dir,"publications.json"));
      if(local.schemaVersion!==1||!Array.isArray(local.records))
        throw Error("Invalid local publication ledger; reconcile before comparison");
      if(local.records.length)throw Error("Motion comparison refuses existing local publication history");
    }
    if(names.includes("status.json")){
      const status=readJson(path.join(dir,"status.json"));
      if(Array.isArray(status.publicationRecords)&&status.publicationRecords.length)
        throw Error("Motion comparison refuses existing status publication history");
      if(protectedReviewStage(status.stage))
        throw Error("Motion comparison refuses protected review status");
    }
  }
  return true;
}

/** Guard destructive render/voice paths. The original strict locale-wide
 * guard remains authoritative for shared media and comparisons. A first
 * independent TikTok take may still be made when only other platforms were
 * approved; consult the root approval archive, not just TikTok's own folder.
 * Explicit manual source edits remain a separate workflow. */
export function assertReviewMediaMutable({root=ROOT,reviewRoot,id,language,platform=null}){
  if(platform!=="tiktok")return assertUnpostedComparison({root,reviewRoot,id,language});
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id??"")||!ledgerLanguages(root).includes(language)||!reviewRoot)
    throw Error("Invalid separate review media identity");
  const registry=readJson(path.join(root,LEDGER_PATH));
  if(registry.schemaVersion!==1||!Array.isArray(registry.records))throw Error("Invalid publication ledger");
  const exact=record=>record.platform==="tiktok";
  if(registry.records.some(r=>r.content?.id===id&&r.content.language===language&&exact(r)))
    throw Error("TikTok media has an existing provider receipt; reconcile first");
  const optional=file=>{try{return readJson(file);}catch(e){if(e.code==="ENOENT")return null;throw e;}};
  const list=dir=>{try{return fs.readdirSync(dir);}catch(e){if(e.code==="ENOENT")return [];throw e;}};
  const variant=path.join(reviewRoot,"tiktok");
  const names=list(variant);
  if(names.includes("approval.json")||names.includes("approvals")||names.includes("publications.json")||
     names.some(name=>/^codex-local-publication-[a-f0-9]{24}\.json$/.test(name)))
    throw Error("TikTok media has existing local approval/publication history");
  const localStatus=optional(path.join(variant,"status.json"));
  if(protectedReviewStage(localStatus?.stage)||localStatus?.publicationRecords?.length)
    throw Error("TikTok media has a protected review status");
  const active=optional(path.join(reviewRoot,"approval.json"));
  const archived=list(path.join(reviewRoot,"approvals")).filter(name=>name.endsWith(".json"))
    .map(name=>readJson(path.join(reviewRoot,"approvals",name)));
  const approvalTargets=approval=>{
    const targets=approval?.publicationIntent?.platforms;
    if(!Array.isArray(targets)||!targets.length)throw Error("Cannot establish platform of previous approval; reconcile first");
    return targets;
  };
  if([...(active?[active]:[]),...archived].some(approval=>approvalTargets(approval).some(exact)))
    throw Error("TikTok media has an existing exact approval in the root archive");
  const status=optional(path.join(reviewRoot,"status.json"));
  const publications=optional(path.join(reviewRoot,"publications.json"));
  if(publications&&(publications.schemaVersion!==1||!Array.isArray(publications.records)||
      publications.records.some(r=>!Array.isArray(r.platforms))))
    throw Error("Invalid local publication ledger; reconcile first");
  const receipts=[...(status?.publicationRecords??[]),...(publications?.records??[]).flatMap(r=>r.platforms)];
  if(receipts.some(exact))throw Error("TikTok media has existing local publication history");
  if(protectedReviewStage(status?.stage)&&!receipts.length&&!active&&!archived.length)
    throw Error("Root protected review status has no exact platform evidence; reconcile first");
  for(const name of list(reviewRoot).filter(n=>/^codex-local-publication-[a-f0-9]{24}\.json$/.test(n))){
    const record=readJson(path.join(reviewRoot,name));
    if(!record.platform||exact(record))throw Error("TikTok media may have existing dispatch history; reconcile first");
  }
  return true;
}

/** The narration a viewer heard, in scene order (the script fingerprint). */
export function scriptText(episode) {
  return (episode?.scenes ?? []).map((scene) => `${scene.id}: ${scene.narration ?? ""}`).join("\n");
}

/** What was published, as a creative record (null fields stay null: never guessed). */
export function creativeRecord(episode, experiments = null) {
  const experiment = episode?.experiment ?? null;
  const arm = experiment && experiments?.experiments?.find((item) => item.id === experiment.id)
    ?.arms?.find((item) => item.id === experiment.arm);
  const hookScene = episode?.scenes?.find((scene) => scene.kind === "hook") ?? episode?.scenes?.[0] ?? null;
  return {
    experimentId: experiment?.id ?? null,
    arm: experiment?.arm ?? null,
    promptSha256: arm?.scriptBrief ? sha(arm.scriptBrief) : null,
    hookId: episode?.hookExperiment?.id ?? null,
    hookFormat: episode?.hookExperiment?.formatId ?? null,
    hookText: hookScene?.narration ?? null,
    storytellingPattern: episode?.storytelling?.pattern ?? null,
    visualStyle: episode?.motionDesignStyle ?? null,
    scriptSha256: episode?.scenes?.length ? sha(scriptText(episode)) : null,
    ...(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(episode?.storytelling?.serialArc?.familyId??'')?{serialFamilyId:episode.storytelling.serialArc.familyId}:{}),
    ...(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(episode?.hookExperiment?.discoveryFormatId??'') ? { discoveryFormatId: episode.hookExperiment.discoveryFormatId } : {}),
    ...(/^HSK\s*[1-6](?:\s*[-–]\s*[1-6])?$/.test(episode?.level??'') ? { hskLevel: episode.level } : {}),
    ...(/^[a-z][a-z0-9-]{2,80}$/.test(episode?.creativeFormatId??'') ? { creativeFormatId: episode.creativeFormatId } : {}),
  };
}

/** Each review package folder holding a local publications.json. */
export function publicationPackages(root = ROOT) {
  const review = path.join(root, "review");
  const out = [];
  const collect=dir=>{
    if(fs.existsSync(path.join(dir,"publications.json")))out.push(dir);
    const folder=path.join(dir,"editorial");
    if(!fs.existsSync(folder))return;
    const entries=fs.readdirSync(folder,{withFileTypes:true}).filter(x=>x.isDirectory())
      .map(x=>x.name).sort();
    for(const name of entries){
      if(!/^(instagram|tiktok|youtube|facebook|threads)\.[a-f0-9]{64}$/.test(name))continue;
      if(fs.existsSync(path.join(folder,name,"publications.json")))out.push(path.join(folder,name));
    }
  };
  for (const id of fs.existsSync(review) ? fs.readdirSync(review).sort() : []) {
    if(id==="promos"){
      const promos=path.join(review,id);
      for(const promo of fs.readdirSync(promos,{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name).sort())
        for(const language of ledgerLanguages(root)){
          const dir=path.join(promos,promo,language);
          collect(dir);
        }
      continue;
    }
    for (const sub of ledgerLanguages(root).map(l => (l === "ru" ? "" : l))) {
      const dir = path.join(review, id, sub);
      collect(dir);
    }
  }
  return out;
}

/** Resolve the exact registered variant for modern receipts. Missing creative
 * evidence remains unknown; do not attach the obsolete root Instagram CTA. */
function episodeForReceipt(dir,item){
  const files=item.platform==="instagram"
    ? ["instagram/production-episode.json","episode.json"]
    : [item.platform+"/episode.json","episode.json"];
  if(item.contentHash!==undefined){
    if(!/^[a-f0-9]{64}$/.test(item.contentHash??""))return null;
    return files.map(file=>tryJson(path.join(dir,file))).filter(Boolean).find(value=>{
      const {publishingStatus:_status,...content}=value;
      return value.ctaReviewOnly!==true&&sha(JSON.stringify(content))===item.contentHash&&
        value.contentIdentity?.id===item.contentIdentity?.id&&value.contentIdentity?.language===item.contentIdentity?.language&&
        (item.contentIdentity?.type==="expert"?value.kind==="expert":item.endingPolicy==="no-cta"?value.endingPolicy==="no-cta":value.ctaExperiment?.id===item.ctaExperimentId);
    })??null;
  }
  return tryJson(path.join(dir,item.platform==="instagram"?"":item.platform,"episode.json"))??tryJson(path.join(dir,"episode.json"));
}

/** Connected MCP is a recording path, not a provider client. It may save
 * agent-supplied evidence from a real GET only; never infer a verified time,
 * native ID or cover submission from a successful create call. */
export function connectedPublicationReceipt({result,target,approval,exported,contentIdentity,existing=null,now=Date.now()}){
  const ctaFree=exported?.endingPolicy==="no-cta";
  if(!exported||!TRACKED_PLATFORMS.includes(result.platform)||target.platform!==result.platform||
     target.accountId!==result.accountId||target.accountName!==result.accountName||
     !/^[a-f0-9]{64}$/.test(exported.videoSha256??"")||!/^[a-f0-9]{64}$/.test(exported.contentHash??"")||
     (ctaFree?(typeof exported.contentVersionId!=="string"||!exported.contentVersionId||exported.ctaExperimentId!=null):(typeof exported.ctaExperimentId!=="string"||!exported.ctaExperimentId)))
    throw Error("Connected publication requires an exact owner-approved destination and media");
  const postId=result.postId,priorId=existing?.zernioPostId??existing?.postId;
  if(priorId&&postId!==priorId)throw Error("A different Zernio post ID is already recorded; reconcile first");
  if(existing?.contentHash&&existing.contentHash!==exported.contentHash||existing?.videoSha256&&existing.videoSha256!==exported.videoSha256)
    throw Error("Connected publication receipt cannot replace existing approved media");
  if(existing?.status==="published"&&result.status!=="published")throw Error("Cannot downgrade a published receipt");
  const failedWithoutPost=result.status==="failed"&&!postId;
  const approvedAt=approval.approvedAt,verifiedAt=result.verifiedAt;
  if(!failedWithoutPost&&(!/^[a-f0-9]{24}$/.test(postId??"")||
    !["Zernio posts_get","Zernio GET /v1/posts/{id}","Zernio GET /v2/posts/{id}"].includes(result.resultVerifiedBy)||
    !Number.isFinite(Date.parse(verifiedAt))||!Number.isFinite(Date.parse(approvedAt))||
    Date.parse(verifiedAt)<Date.parse(approvedAt)||Date.parse(verifiedAt)>now+60000))
    throw Error("Record actual Zernio GET evidence and its verification time, not an inferred create result");
  if(existing?.verifiedAt&&verifiedAt&&Date.parse(verifiedAt)<Date.parse(existing.verifiedAt))
    throw Error("Cannot replace a newer provider readback with an older one");
  const mode=approval.publicationIntent.mode;
  const schedule=target.scheduledFor??approval.publicationIntent.scheduledFor;
  if(!failedWithoutPost&&mode==="scheduled"&&(!result.scheduledFor||Date.parse(result.scheduledFor)!==Date.parse(schedule)))
    throw Error("Connected GET must confirm the exact approved scheduled time");
  if(mode==="now"&&(result.status==="scheduled"||result.scheduledFor))throw Error("GET result conflicts with publish-now approval");
  if(result.status==="published"&&(!Number.isFinite(Date.parse(result.publishedAt))||
     Date.parse(result.publishedAt)>Date.parse(verifiedAt)||Date.parse(result.publishedAt)<Date.parse(approvedAt)))
    throw Error("Published receipt requires actual provider publication time");
  if(existing?.platformPostId&&result.platformPostId&&existing.platformPostId!==result.platformPostId)
    throw Error("Native platform post ID changed");
  if(existing?.publishedAt&&result.publishedAt&&Date.parse(existing.publishedAt)!==Date.parse(result.publishedAt))
    throw Error("Provider publication time changed");
  return {...result,contentIdentity,contentHash:exported.contentHash,
    ...(ctaFree?{contentVersionId:exported.contentVersionId,endingPolicy:"no-cta"}:{ctaExperimentId:exported.ctaExperimentId}),
    video:exported.video,videoSha256:exported.videoSha256,
    ...(exported.postSha256?{postPreviewSha256:exported.postSha256}:{}),
    ...(postId?{zernioPostId:postId,platformPostId:result.platformPostId??existing?.platformPostId??null}:{}),
    approvalConfirmed:!failedWithoutPost,approvedAt,approvedMode:mode,
    approvedCaptionSha256:sha(target.caption),approvedPlatformSettings:target.instagramSettings??target.youtubeSettings??(target.tiktokSettings?{tiktokSettings:target.tiktokSettings}:{}),
    ...(mode==="scheduled"?{scheduledTimezone:approval.publicationIntent.timezone}:{}),
    updatedAt:new Date(now).toISOString()};
}

/** Keep all local destination receipts, not only the most recent CTA group. */
export function summarizeLocalPublications(publications,platformPackages={}){
  if(publications?.schemaVersion!==1||!Array.isArray(publications.records)||
    publications.records.some(r=>!Array.isArray(r.platforms)))throw Error("Invalid local publication ledger; reconcile first");
  const publicationRecords=publications.records.flatMap(record=>record.platforms);
  const statuses=publicationRecords.map(item=>item.status);
  if(!statuses.length||statuses.some(s=>!["published","scheduled","processing","pending","failed"].includes(s)))
    throw Error("Missing or unsupported local publication status");
  const complete=Object.entries(platformPackages).every(([platform,pkg])=>publicationRecords.some(r=>
    r.platform===platform&&(!pkg.contentHash||r.contentHash===pkg.contentHash)&&(!pkg.accountId||r.accountId===pkg.accountId)));
  const stage=statuses.some(s=>s==="processing"||s==="pending")?"zernio-publication-processing":
    statuses.every(s=>s==="failed")?"zernio-publication-failed":
    complete&&statuses.every(s=>s==="published")?"zernio-published":
    complete&&statuses.every(s=>s==="scheduled")?"zernio-scheduled":"zernio-publication-partial";
  return {stage,publicationRecords};
}

/** Ledger mappings from one package's verified receipts, plus why any receipt was skipped. */
export function mappingsFromPackage(dir, experiments = null) {
  const local = tryJson(path.join(dir, "publications.json"));
  const mappings = [];
  const skipped = [];
  if (local?.schemaVersion !== 1 || !Array.isArray(local.records)) return { mappings, skipped: [{ dir, reason: "unsupported publications.json" }] };
  for (const record of local.records) for (const item of record.platforms ?? []) {
    const label = `${path.relative(ROOT, dir) || dir} ${item.platform}`;
    if (!TRACKED_PLATFORMS.includes(item.platform)) { skipped.push({ dir: label, reason: "untracked platform" }); continue; }
    if (item.approvalConfirmed !== true) { skipped.push({ dir: label, reason: "no recorded exact-preview approval" }); continue; }
    if (!["scheduled", "published", "processing"].includes(item.status)) { skipped.push({ dir: label, reason: `status ${item.status}` }); continue; }
    const platformEpisode = episodeForReceipt(dir,item);
    const mapping = {
      content: item.contentIdentity,
      platform: item.platform,
      accountId: item.accountId,
      accountUsername: normalizeUsername(item.accountName ?? ""),
      zernioPostId: item.zernioPostId ?? item.postId ?? null,
      platformPostId: item.platformPostId ?? null,
      status: item.status,
      videoSha256: item.videoSha256,
      approvedVideoSha256: item.videoSha256,
      approvedAt: item.approvedAt,
      verifiedAt: item.verifiedAt,
      scheduledFor: item.scheduledFor ?? null,
      publishedAt: item.publishedAt ?? null,
      ...(item.contentIdentity?.type==="expert"||item.endingPolicy==="no-cta"?{contentVersionId:item.contentVersionId,endingPolicy:item.endingPolicy,contentHash:item.contentHash}:{ctaExperimentId:item.ctaExperimentId??null}),
      postPreviewSha256: item.postPreviewSha256 ?? null,
      ...(item.coverSha256 !== undefined || item.coverDelivery !== undefined ? {coverSha256:item.coverSha256,coverDelivery:item.coverDelivery} : {}),
      creative: creativeRecord(platformEpisode, experiments),
      source: { provider: "Zernio", endpoint: item.resultVerifiedBy ?? "Zernio GET /v1/posts/{id}", localRequestId: item.localRequestId ?? null,
        sourceCommit: item.sourceCommit ?? null },
    };
    if(platformEpisode?.editorial && item.contentHash && item.resultVerifiedBy){
      const status=tryJson(path.join(dir,"status.json"));
      const platformStatus=status?.platformPackages?.[item.platform];
      const saved=platformStatus??status;
      const verified=saved?.auditVerified===true&&saved?.contentHash===item.contentHash&&
        saved?.videoSha256===item.videoSha256&&
        JSON.stringify(saved?.editorial)===JSON.stringify(platformEpisode.editorial);
      Object.assign(mapping,editorialPublicationFields(platformEpisode.editorial,mapping,{auditVerified:verified}));
    }
    const errors = validatePublicationMapping(mapping);
    if (errors.length) skipped.push({ dir: label, reason: errors.join("; ") });
    else mappings.push(mapping);
  }
  return { mappings, skipped };
}

/**
 * Merges verified package receipts into the tracked registry. A known post only
 * gets its provider-returned status / native ID / publish time updated; a post ID
 * is never re-assigned to other content or media.
 */
export function mergeLedger(registry, mappings) {
  const records = (registry?.records ?? []).map((record) => ({ ...record }));
  const added = [];
  const updated = [];
  for (const mapping of mappings) {
    const existing = records.find((record) => mapping.zernioPostId && record.zernioPostId === mapping.zernioPostId);
    if (!existing) { records.push(mapping); added.push(mapping.zernioPostId); continue; }
    if (JSON.stringify(existing.content) !== JSON.stringify(mapping.content) || existing.videoSha256 !== mapping.videoSha256 || existing.accountId !== mapping.accountId || existing.platform !== mapping.platform)
      throw Error(`Zernio post ${mapping.zernioPostId} is recorded for different content or media; reconcile by hand.`);
    if(mapping.content.type==="expert"&&(existing.contentVersionId!==mapping.contentVersionId||existing.contentHash!==mapping.contentHash||existing.endingPolicy!==mapping.endingPolicy||existing.postPreviewSha256!==mapping.postPreviewSha256))throw Error("Conflicting exact Expert content version or post preview for "+mapping.zernioPostId);
    // Local receipts are an earlier snapshot. Replaying a scheduled receipt must
    // never downgrade a live published post or erase a provider-resolved native ID.
    if (existing.platformPostId && mapping.platformPostId && existing.platformPostId !== mapping.platformPostId)
      throw Error(`Conflicting platform post ID for ${mapping.zernioPostId}`);
    if (existing.publishedAt && mapping.publishedAt && existing.publishedAt !== mapping.publishedAt)
      throw Error(`Conflicting publication timestamp for ${mapping.zernioPostId}`);
    if (existing.coverSha256 && mapping.coverSha256 && existing.coverSha256 !== mapping.coverSha256)
      throw Error(`Conflicting approved cover hash for ${mapping.zernioPostId}`);
    if(existing.editorialProvenance&&mapping.editorialProvenance&&
      JSON.stringify(existing.editorialProvenance)!==JSON.stringify(mapping.editorialProvenance))
      throw Error("Conflicting audited editorial provenance for "+mapping.zernioPostId);
    const next = {
      ...existing,
      ...(!existing.editorialProvenance&&mapping.editorialProvenance?{editorialProvenance:mapping.editorialProvenance}:{}),
      ...(!existing.coverSha256 && mapping.coverSha256 ? {coverSha256:mapping.coverSha256,coverDelivery:mapping.coverDelivery} : {}),
      status: existing.status === "published" ? "published" : mapping.status,
      platformPostId: existing.platformPostId ?? mapping.platformPostId,
      publishedAt: existing.publishedAt ?? mapping.publishedAt,
      verifiedAt: existing.verifiedAt > mapping.verifiedAt ? existing.verifiedAt : mapping.verifiedAt,
    };
    if (JSON.stringify(next) !== JSON.stringify(existing)) { Object.assign(existing, next); updated.push(mapping.zernioPostId); }
  }
  return { registry: { schemaVersion: 1, records }, added, updated };
}

/**
 * Apply provider-verified follow-up readbacks to existing approved publications.
 * The connected Feedback agent supplies these readbacks after a Zernio GET.
 * No ID is derived from captions, dates or URLs. Missing native ID stays null.
 * Replaying the same readback is a no-op; publication is irreversible.
 */
export function reconcileProviderReadbacks(registry, readbacks) {
  if (!Array.isArray(readbacks)) throw Error("Provider readbacks must be an array.");
  const records = (registry?.records ?? []).map((record) => ({ ...record }));
  const updated = [], unchanged = [], seen = new Set();
  for (const r of readbacks) {
    const id = r?.zernioPostId;
    if (typeof id !== "string" || seen.has(id)) throw Error("Missing or duplicate readback Zernio ID.");
    seen.add(id);
    const record = records.find((p) => p.zernioPostId === id);
    if (!record) throw Error(`Unknown Zernio post ${id}: cannot create publication without an approved receipt.`);
    if (record.accountId !== r.accountId || record.platform !== r.platform)
      throw Error(`Provider account/platform mismatch for ${id}.`);
    if (!["scheduled", "processing", "published"].includes(r.status))
      throw Error(`Invalid provider status for ${id}.`);
    if (r.status !== "published") { unchanged.push(id); continue; }
    if (!Number.isFinite(Date.parse(r.publishedAt)) || !Number.isFinite(Date.parse(r.checkedAt)))
      throw Error(`Verified publishedAt and checkedAt are required for ${id}.`);
    if (Date.parse(r.checkedAt) < Date.parse(r.publishedAt))
      throw Error(`Readback for ${id} predates publication.`);
    if (typeof r.platformPostUrl !== "string" || !/^https:\/\/(www\.)?(instagram\.com|youtube\.com|tiktok\.com|facebook\.com|threads\.net|threads\.com)\//.test(r.platformPostUrl))
      throw Error(`Verified native platform URL required for ${id}.`);
    if (typeof r.providerEndpoint !== "string" || !r.providerEndpoint.trim())
      throw Error(`Provider endpoint required for ${id}.`);
    if (r.platformPostId != null && !/^[A-Za-z0-9_-]{6,100}$/.test(r.platformPostId))
      throw Error(`Invalid provider native ID for ${id}.`);
    if (record.platformPostId && r.platformPostId && record.platformPostId !== r.platformPostId)
      throw Error(`Native post ID conflict for ${id}.`);
    if (record.publishedAt && record.publishedAt !== r.publishedAt)
      throw Error(`PublishedAt conflict for ${id}.`);
    if (record.platformPostUrl && record.platformPostUrl !== r.platformPostUrl)
      throw Error(`Native post URL conflict for ${id}.`);
    const native = record.platformPostId ?? r.platformPostId ?? null;
    const changed = record.status !== "published" || record.publishedAt == null ||
      record.platformPostUrl == null || native !== record.platformPostId;
    if (!changed) { unchanged.push(id); continue; }
    Object.assign(record, {
      status: "published", publishedAt: r.publishedAt, platformPostId: native,
      platformPostUrl: r.platformPostUrl,
      source: { ...record.source, lastReadback: {
        provider: "Zernio", endpoint: r.providerEndpoint, verifiedAt: r.checkedAt,
        accountId: r.accountId, zernioPostId: id,
      } },
    });
    const errors = validatePublicationMapping(record);
    if (errors.length) throw Error(`Invalid reconciled publication ${id}: ${errors.join("; ")}`);
    updated.push(id);
  }
  return { registry: { schemaVersion: 1, records }, updated, unchanged };
}

export function readExperimentsFile(root = ROOT) {
  return tryJson(path.join(root, "content", "experiments.json"));
}

export function syncPublicationLedger({ root = ROOT, write = false, dirs = null } = {}) {
  const file = path.join(root, LEDGER_PATH);
  let registry;
  try{registry=readJson(file);}catch(error){if(error.code!=="ENOENT")throw error;registry={schemaVersion:1,records:[]};}
  if(registry?.schemaVersion!==1||!Array.isArray(registry.records))throw Error("Invalid publication ledger; preserve and reconcile before sync");
  const experiments = readExperimentsFile(root);
  const mappings = [];
  const skipped = [];
  for (const dir of dirs ?? publicationPackages(root)) {
    const result = mappingsFromPackage(dir, experiments);
    mappings.push(...result.mappings);
    skipped.push(...result.skipped);
  }
  const merged = mergeLedger(registry, mappings);
  if (write && (merged.added.length || merged.updated.length))
    fs.writeFileSync(file, JSON.stringify(merged.registry, null, 2) + "\n");
  return { ...merged, skipped, written: write && Boolean(merged.added.length || merged.updated.length) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const write = process.argv.includes("--write");
  const result = syncPublicationLedger({ write });
  console.log(`${result.added.length} new, ${result.updated.length} updated publication record(s)${write ? "" : " (dry run; --write to save)"}; ${result.registry.records.length} in ${LEDGER_PATH}.`);
  for (const item of result.skipped) console.log(`  skipped: ${item.dir} — ${item.reason}`);
}
