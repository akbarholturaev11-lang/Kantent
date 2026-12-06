import fs from "node:fs/promises";
import path from "node:path";
import { assertNotPreviouslyPublished } from "./published-evidence.mjs";
import { requireFreshGitMain } from "./git-freshness.mjs";
import {
  createCtaExperiment,
  ctaContextSnapshot,
  ctaExperimentMetadata,
  getActiveCtaCorrections,
  readCtaLab,
  validateCtaEpisode,
  writeCtaLab,
} from "./cta-lab.mjs";
import { getPlatformCtaStatus, preparePlatformCtaDraft, assertSeparateCtaReview, INSTAGRAM_DM_FORMAT } from "./platform-cta.mjs";
import {assertUnpostedComparison} from "./publication-ledger.mjs";
import {activeLanguage} from "./language-context.mjs";
import {
  PROJECT_ROOT,
  episodeContentHash, assertInstagramReviewBase,
  readJson,
  reviewDir,
  writeJson,
} from "./lib.mjs";

const [id,...args]=process.argv.slice(2);
const platform=args.length===0?"tiktok":args.length===2&&args[0]==="--platform"?args[1]:null;
if(!["tiktok","threads","instagram"].includes(platform))throw Error("Use <episode-ID> [--platform tiktok|threads|instagram]");
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id ?? "")) {
  throw new Error("Foydalanish: node scripts/prepare-tiktok-review.mjs <episode-ID>");
}
const sourceRevision = requireFreshGitMain();
assertNotPreviouslyPublished(id);
const basePath = path.join(reviewDir(id), "episode.json");
const base = await readJson(basePath);
assertSeparateCtaReview(base,platform);
if(platform==="threads"||platform==="instagram")assertUnpostedComparison({root:PROJECT_ROOT,reviewRoot:reviewDir(id),id,language:activeLanguage()});
const folder = path.join(reviewDir(id), platform);
const episodePath = path.join(folder, "episode.json");
const lab = await readCtaLab();
const reviewOnly=platform==="instagram";
const status = getPlatformCtaStatus(lab, platform,{reviewOnly});
if (!status.readyForDraft) {
  throw new Error(`${platform} CTA is not ready: ${status.missing.join(", ")}.`);
}

try {
  const saved = await readJson(episodePath);
  const validation = validateCtaEpisode(saved, lab);
  // A draft whose CTA no longer matches the current template (e.g. an owner
  // CTA correction added AI-assistant icons) is rebuilt, never reused.
  const ctaTemplate = (episode) => {
    const scene = episode.scenes.find((s) => s.kind === "cta");
    return JSON.stringify({visualBeats: scene?.visualBeats, editPlan: scene?.editPlan});
  };
  const sameCta = validation.valid &&
    ctaTemplate(saved) === ctaTemplate(preparePlatformCtaDraft(base, lab, platform,{reviewOnly}));
  // A draft is reusable only while its lesson part still equals the base copy.
  // After an authored visual fix to the unapproved base, keeping the old draft
  // left the export permanently "no longer matches"; archive and rebuild it.
  let sameLesson;
  if(reviewOnly){
    try{sameLesson=assertInstagramReviewBase(base,saved);}catch{sameLesson=false;}
  }else{
    sameLesson=JSON.stringify(ctaContextSnapshot(saved).nonCtaContentHash) ===
      JSON.stringify(ctaContextSnapshot(base).nonCtaContentHash) &&
      JSON.stringify(base.scenes.filter((s) => s.kind !== "cta")) ===
      JSON.stringify(saved.scenes.filter((s) => s.kind !== "cta"));
  }
  if (sameLesson && sameCta) {
    console.log(`${platform} review draft already exists: ${episodePath}`);
    process.exit(0);
  }
  const archived = episodePath.replace(/\.json$/, `.stale-${Date.now()}.json`);
  await fs.rename(episodePath, archived);
  console.log(`${platform} draft ${sameLesson ? "CTA is stale" : "lesson differs from the base copy"}; archived ${archived} and rebuilding.`);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const episode = preparePlatformCtaDraft(base, lab, platform,{reviewOnly});
if(reviewOnly)episode.ctaReviewBaseHash=episodeContentHash(base);
// All newly produced TikTok video types use the universal AI-install-help ending.
const formatId = reviewOnly?INSTAGRAM_DM_FORMAT:platform==="threads"?"threads-post-text-link":"tiktok-ai-install";
const active = getActiveCtaCorrections(lab, {
  episodeId: episode.id,
  formatId,
});
let version = 1;
while (lab.experiments.some((entry) => entry.id === `${id}-${platform}-cta-v${version}`)) {
  version += 1;
}
const registration = createCtaExperiment({
  lab,
  episode,
  id: `${id}-${platform}-cta-v${version}`,
  formatId,
  comparisonGroupId: formatId+"-v1",
  keyword: reviewOnly?"HSK":null,
  hypothesis: "Bind the owner-approved "+platform+" CTA and cue-synced typography to this reviewed video; performance remains unmeasured.",
  changedVariable: "baseline",
  acknowledgedCorrectionIds: active.map((item) => item.id),
});
lab.experiments.push(registration);
const savedLab = await writeCtaLab(lab);
episode.ctaExperiment = ctaExperimentMetadata(registration);
const validation = validateCtaEpisode(episode, savedLab);
if (!validation.valid) {
  throw new Error(`${platform} CTA registration failed validation:\n${validation.errors.join("\n")}`);
}
await fs.mkdir(folder, { recursive: true });
await writeJson(episodePath, episode);
await writeJson(path.join(folder, "status.json"), {
  stage: platform+"-review-prepared",
  updatedAt: new Date().toISOString(),
  sourceRevision,
  ctaExperimentId: registration.id,
  ctaRuleVersion: registration.ruleVersion,
  publicationAuthorized: false,
});
console.log(`${platform} review draft prepared: ${episodePath}`);
console.log(`CTA registration: ${registration.id} (CTA Lab revision ${savedLab.revision}).`);
console.log(`${platform} destination authorization: ${status.publishingAuthorized}; exact video/post preview approval is still required before publishing.`);
