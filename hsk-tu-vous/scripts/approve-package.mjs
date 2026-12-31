import fs from "node:fs/promises";
import path from "node:path";
import {
  getEpisode,
  episodeContentHash,
  requireCurrentCta,
  safeId,
  readStatus,
  reviewDir,
  writeJson,
  writeStatus,
  readJson,
  PROJECT_ROOT,
} from "./lib.mjs";
import { APPROVED_PUBLICATION_PLATFORMS, validatePublicationSchedule, validatePublicationTarget } from "./publication-policy.mjs";
import { requirePlatformPackage,noCtaExportIdentity } from "./platform-exports.mjs";
import { ctaFreeEpisode } from "./cta-endings.mjs";
import {requireExpertPublicationGate,assertExpertPublicationIntent,expertDuplicateApprovalFilename} from "./expert-publication.mjs";
import {expertDuplicateDestination,zernioTargetAccount,assertZernioPublishingAuthorized} from "./video-credentials.mjs";
import {assertWeeklyExpert} from "./weekly-expert.mjs";
import {inspectPackage} from "./ai-media-audit.mjs";
import {assertFinalMediaFaceReview} from "./studio/face-review-policy.mjs";
import {languageFromCode} from "./language-context.mjs";

const id = process.argv[2];
const publicationIntentJson = process.argv[3];
const expertId=/^expert-[a-z0-9-]+$/.test(id??"");
if (!id || !publicationIntentJson)
  throw new Error(
    "Foydalanish: npm run content:approve -- <mavzu-ID> '<Zernio nashr preview JSON>'",
  );
let publicationIntent;
try {
  publicationIntent = JSON.parse(publicationIntentJson);
} catch {
  throw new Error("Zernio publication intent JSON sifatida o‘qilmadi.");
}
if (
  !publicationIntent ||
  !["now", "scheduled"].includes(publicationIntent.mode) ||
  publicationIntent.timezone !== "Asia/Shanghai" ||
  !Array.isArray(publicationIntent.platforms) ||
  publicationIntent.platforms.length < 1 ||
  publicationIntent.platforms.length > APPROVED_PUBLICATION_PLATFORMS.length
)
  throw new Error("Zernio publication intent maydoni noto‘g‘ri.");
const selectedPlatforms = new Set();
for (const target of publicationIntent.platforms) {
  const targetErrors = validatePublicationTarget(target);
  if (targetErrors.length)
    throw new Error(
      `Zernio preview target noto‘g‘ri: ${targetErrors.join("; ")}`,
    );
  if (selectedPlatforms.has(target.platform))
    throw new Error(
      "Zernio previewda har bir platformadan bittadan akkaunt tanlang.",
    );
  selectedPlatforms.add(target.platform);
}
const scheduleErrors = validatePublicationSchedule(publicationIntent);
if (scheduleErrors.length) throw new Error(scheduleErrors.join("; "));

const { episode } = await getEpisode(id, { seed: false, requireEditorialReview:expertId, readOnly:process.argv[4]==='--private-final-preview' });
if(episode.ctaReviewOnly===true)throw Error("Isolated Instagram CTA candidate cannot be approved for publication.");
const expert=episode.kind==="expert";
// Expert and (owner 2026-12-07) dated serial parts have one CTA-free video for
// every platform; they are approved by content version, not a CTA registration.
const ctaFree=ctaFreeEpisode(episode);
const language=languageFromCode(episode.languageCode);
const weeklyExpert=Object.hasOwn(publicationIntent,"weeklyExpert");
if(weeklyExpert!==(process.argv[4]==="--weekly-expert")||(weeklyExpert&&!expert))throw Error("Use the scheduled weekly Expert route only");
const duplicateTargets=publicationIntent.platforms.filter(target=>expertDuplicateDestination(language,target.platform,target.accountId));
const duplicateOnly=duplicateTargets.length>0;
if(duplicateOnly&&(!expert||duplicateTargets.length!==publicationIntent.platforms.length))
  throw Error("Expert secondary accounts require a separate exact format-4 preview; do not mix with primary approval");
for(const target of publicationIntent.platforms){
  const route=zernioTargetAccount(language,target.platform,{},target.accountId);
  assertZernioPublishingAuthorized(language,target.platform,route.accountId);
  if(route.expectedUsername.replace(/^@/,"").toLowerCase()!==target.accountName.replace(/^@/,"").toLowerCase())
    throw Error("Preview account name differs from the exact verified account");
}
if(expert)requireExpertPublicationGate((await readJson(path.join(PROJECT_ROOT,"content/creative-formats.json"))).expertPolicy);
const ctaValidation = expert?null:await requireCurrentCta(episode);
const noCtaIdentity = ctaFree?noCtaExportIdentity(episode):null;
if (episode.kind !== "advertisement" && !episode.learningFactSources?.length) {
  throw new Error(
    "Перед одобрением добавьте learningFactSources с URL и датой проверки для китайских учебных фактов. Плановые referenceFacts сами по себе не являются проверкой.",
  );
}
const folder = reviewDir(id);
const status = await readStatus(id);
if (status.stage !== "rendered-pending-owner-approval" &&
    !(duplicateOnly&&["zernio-published","zernio-scheduled","zernio-publication-processing","zernio-publication-partial"].includes(status.stage))) {
  throw new Error(
    "Текущая версия сценария ещё не собрана в пакет для проверки. Сначала обновите озвучку и субтитры, затем соберите Remotion.",
  );
}
if (
  status.contentHash !== episodeContentHash(episode) ||
  (ctaFree?status.contentVersionId!==noCtaIdentity.contentVersionId:status.ctaExperimentId !== episode.ctaExperiment.id)
)
  throw new Error(
    "Rendered package no longer matches this episode/CTA version. Render the current plan before approval.",
  );
for (const filename of ["video.mp4", "captions.srt", "post.md"]) {
  try {
    await fs.access(path.join(folder, filename));
  } catch {
    throw new Error(
      `${filename} topilmadi. Avval npm run content:render -- ${id} ni bajaring.`,
    );
  }
}
const platformPackages = {};
for (const target of publicationIntent.platforms) {
  platformPackages[target.platform] = await requirePlatformPackage(
    episode,
    status,
    target.platform,
  );
  const exported = platformPackages[target.platform];
  const faceReview =
    exported.faceReview ??
    status.faceReview ??
    publicationIntent.faceReview;
  const externalFootage =
    episode.externalFootage === true || exported.externalFootage === true;
  if (faceReview !== undefined || externalFootage) {
    assertFinalMediaFaceReview({
      videoSha256: exported.videoSha256,
      coverSha256: exported.coverSha256,
      faceReview,
      requireMovingTrack: externalFootage,
    });
  }
}
for(const target of publicationIntent.platforms.filter(t=>t.platform==="threads"||platformPackages[t.platform]?.sharedMediaOwner)){
  const exported=platformPackages[target.platform];
  const post=await fs.readFile(exported.post,"utf8");
  const footer=/\n\n(?:Тема|Мавзӯъ|Mavzu):/u.exec(post);
  if(!footer||post.slice(0,footer.index)!==target.caption)
    throw Error("Caption must match the exact rendered destination post preview");
  if(exported.sharedMediaOwner){
    const route=zernioTargetAccount(language,target.platform,{},target.accountId);
    if(route.accountId!==exported.accountId||route.expectedUsername.replace(/^@/,"").toLowerCase()!==target.accountName.replace(/^@/,"").toLowerCase())
      throw Error("Shared private-message approval requires the exact verified destination");
    assertZernioPublishingAuthorized(language,target.platform,route.accountId);
  }
}
if(weeklyExpert){
  assertWeeklyExpert(PROJECT_ROOT,id,language,publicationIntent,{approving:true});
  const {summary,identity}=await inspectPackage(PROJECT_ROOT,id,language);
  if(summary.stale.length||!summary.events||identity.videoSha256!==status.platformPackages.instagram.videoSha256)
    throw Error("Weekly Expert requires current spoken cues and live events");
}
if(expert){
  const destinations=(await readJson(path.join(PROJECT_ROOT,"content/publication-destinations.json"))).videoDestinations;
  const calendar=await readJson(path.join(PROJECT_ROOT,"content/calendar.json"));
  const records=duplicateOnly?(await readJson(path.join(PROJECT_ROOT,"content/feedback/publications.json"))).records:[];
  assertExpertPublicationIntent({episode,intent:publicationIntent,packages:platformPackages,destinations,preview:publicationIntent.exactExpertPreview,calendar,records});
  for(const target of publicationIntent.platforms){
    const post=await fs.readFile(platformPackages[target.platform].post,"utf8");
    const footer=/\n\n(?:Тема|Мавзӯъ|Mavzu):/u.exec(post);
    if((footer?post.slice(0,footer.index):post).trim()!==target.caption)throw Error("Expert caption does not match the exact rendered post preview");
  }
}
// X-14: the approval records exactly which source produced the media. A
// render from uncommitted files is disclosed (not blocked: the pipeline
// itself updates tracked ledgers such as cta-lab.json during a local run).
const renderSource = status.sourceRevision ?? {};
const renderSourceRevision = {
  localHeadSha: renderSource.localHeadSha ?? null,
  sourceTreeClean: renderSource.sourceTreeClean ?? null,
  ...(renderSource.sourceTreeClean === false ? {
    dirtyPathCount: renderSource.dirtyPathCount,
    dirtyPaths: renderSource.dirtyPaths,
    dirtySourceSha256: renderSource.dirtySourceSha256,
  } : {}),
};
if (renderSource.sourceTreeClean === false)
  console.warn("Approving media rendered from " + renderSource.dirtyPathCount +
    " uncommitted project file(s) on top of " + String(renderSource.localHeadSha).slice(0, 12) +
    "; recorded in approval.json. Commit them to make this video reproducible from Git.");
// Read-only native preview uses the same complete original validation above.
// No approval.json, mutation, Zernio request, render or provider token.
if(process.argv[4]==='--private-final-preview'){
  const {finalPlatformPreview}=await import('./final-platform-preview.mjs');
  const preview=await finalPlatformPreview({root:PROJECT_ROOT,id,language,folder,duplicateOnly,ctaFree,status,episode,platformPackages,intent:publicationIntent,
   approvalFileName:(t,p)=>duplicateOnly?expertDuplicateApprovalFilename(p.contentVersionId,t.platform,t.accountId):safeId(ctaFree?p.contentVersionId+'-'+t.platform:p.ctaExperimentId)+'.json'});
  process.stdout.write(JSON.stringify(preview)+'\n');
  process.exitCode=0;
}else{
const approval = {
  episodeId: id,
  renderSourceRevision,
  state: "approved-for-zernio-publishing",
  approvedAt: new Date().toISOString(),
  ...(ctaFree?noCtaIdentity:{ctaExperimentId: episode.ctaExperiment.id,ctaCopyHash: episode.ctaExperiment.copyHash,ctaRuleVersion: ctaValidation.ruleVersion}),
  contentHash: status.contentHash,
  publicationIntent,
  platformPackages,
  ...(weeklyExpert?{authority:"weekly-expert"}:{}),
  note: weeklyExpert?"Hafta Rejachisi used the weekly Expert authorization after package QA. No individual owner preview was requested.":"Владелец подтвердил показанный Zernio preview. Для фактической публикации нужен отдельный owner-approved вызов Zernio MCP или source-specific GitHub Actions workflow.",
};
if(duplicateOnly){
  const archive=path.join(folder,"approvals");
  await fs.mkdir(archive,{recursive:true});
  // Separate append-only exact approval in the existing archive. Never
  // replace the primary approval or alter the original episode/status.
  for(const target of publicationIntent.platforms){
    const exported=platformPackages[target.platform];
    const file=path.join(archive,expertDuplicateApprovalFilename(exported.contentVersionId,target.platform,target.accountId));
    await fs.writeFile(file,JSON.stringify({...approval,platformPackages:{[target.platform]:exported},
      publicationIntent:{...publicationIntent,platforms:[target]}},null,2)+"\n",{flag:"wx"});
    console.log("Expert secondary exact preview approval recorded: "+file);
  }
  process.exit(0);
}
if(weeklyExpert){
  assertWeeklyExpert(PROJECT_ROOT,id,language,publicationIntent,{approving:true});
  await fs.writeFile(path.join(folder,"approval.json"),JSON.stringify(approval,null,2)+"\n",{flag:"wx",mode:0o600});
}else await writeJson(path.join(folder, "approval.json"), approval);
// Archive each selected CTA/video version separately for honest attribution.
for (const target of publicationIntent.platforms) {
  const exported = platformPackages[target.platform];
  await writeJson(
    path.join(folder, "approvals", `${safeId(ctaFree?exported.contentVersionId+"-"+target.platform:exported.ctaExperimentId)}.json`),
    {
      ...approval,
      contentHash: exported.contentHash,
      ...(ctaFree?{contentVersionId:exported.contentVersionId,endingPolicy:exported.endingPolicy}:{ctaExperimentId:exported.ctaExperimentId,ctaCopyHash:exported.ctaCopyHash,ctaRuleVersion:exported.ctaRuleVersion}),
      publicationIntent: { ...publicationIntent, platforms: [target] },
    },
  );
}
await writeStatus(id, {
  ...status,
  stage: "owner-approved-for-zernio-publishing",
  updatedAt: approval.approvedAt,
});
episode.publishingStatus = approval.state;
await writeJson(path.join(folder, "episode.json"), episode);
console.log(
  "Zernio publication preview tasdig‘i yozildi. Bu buyruqning o‘zi post joylamaydi.",
);

}
