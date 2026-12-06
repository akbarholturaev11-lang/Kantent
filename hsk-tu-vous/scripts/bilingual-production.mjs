import path from "node:path";
import { readLanguages, requireLanguage, withLanguage } from "./language-context.mjs";

export function requestedLanguages(language = "all") {
  return language === "all" ? readLanguages().defaultProductionLanguages : [requireLanguage(language)];
}

/** Each language owns its package. A failure never labels the other package complete. */
export async function prepareLanguagePackages(languages, prepare) {
  if (!Array.isArray(languages) || !languages.length || new Set(languages).size !== languages.length)
    throw new Error("Production needs a unique nonempty language list.");
  languages.forEach(requireLanguage);
  const variants = {};
  for (const language of languages) {
    try {
      const result = await withLanguage(language, () => prepare(language));
      variants[language] = { language, ...result };
    } catch (error) {
      variants[language] = { language, stage: "blocked", error: error.message };
    }
  }
  const ready = (value) => value.stage === "ready-for-review" || value.status?.stage === "externally-verified-published";
  const hasReviewOutput = (value) => ready(value) || value.stage === "partial";
  const complete = Object.values(variants).every(ready);
  return {
    stage: complete ? "ready-for-review" : Object.values(variants).some(hasReviewOutput) ? "partial" : "blocked",
    complete, requestedLanguages: languages, variants,
    publishing: "manual-review-required; nothing was published",
  };
}

/** Explicit opt-in to the existing isolated Instagram lesson preview.
 * Normal production is unchanged. No candidate joins the publishable
 * platformPackages map; the renderer and voice stage enforce source guards. */
export async function prepareInstagramKeywordReview({requested=false,episode,folder,runStage,readJson}){
  if(!requested)return null;
  const safety={reviewOnly:true,publicationAuthorized:false};
  if(episode?.kind==="expert"||episode?.contentIdentity?.type!=="lesson"||episode.ctaEnding!==undefined)
    return {...safety,stage:"not-applicable"};
  const candidateFolder=path.join(folder,"instagram");
  try{
    await runStage("prepare-tiktok-review.mjs","--platform","instagram");
    // Existing generator checks the original voice and candidate hash even
    // on the cache hit; matching imported audio exits before paid API calls.
    await runStage("generate-voice-gemini.mjs","--platform","instagram");
    await runStage("render-tiktok-review.mjs","--platform","instagram");
    const status=await readJson(path.join(candidateFolder,"status.json"));
    if(status.stage!=="rendered-pending-owner-approval"||status.platform!=="instagram"||
      status.ctaReviewOnly!==true||status.publicationAuthorized!==false||
      !/^[a-f0-9]{64}$/.test(status.videoSha256??"")||!/^[a-f0-9]{64}$/.test(status.postSha256??"")||
      !/^[a-f0-9]{64}$/.test(status.ctaReviewBaseHash??"")||
      status.sharedMediaOwner!=="instagram"||
      !["instagram","facebook"].every(target=>status.sharedReviewTargets?.[target]?.publicationAuthorized===false&&
        /^[a-f0-9]{24}$/.test(status.sharedReviewTargets[target].accountId??"")&&
        /^[a-f0-9]{24}$/.test(status.sharedReviewTargets[target].automationId??"")&&
        status.sharedReviewTargets[target].videoSha256===status.videoSha256)||
      status.sharedReviewTargets.instagram.accountId===status.sharedReviewTargets.facebook.accountId||
      status.sharedReviewTargets.instagram.automationId===status.sharedReviewTargets.facebook.automationId)
      throw Error("Instagram candidate did not return an isolated hash-bound review");
    const files={video:path.join(candidateFolder,"video.mp4"),postText:path.join(candidateFolder,"post.md"),
        subtitles:path.join(candidateFolder,"captions.srt"),cover:path.join(candidateFolder,"cover.jpg")};
    // One media artifact, two future destinations; never prepare/render a
    // second Facebook take and never add this candidate to active exports.
    return {...safety,stage:"ready-for-isolated-review",status,files,
      sharedReviewTargets:Object.fromEntries(["instagram","facebook"].map(target=>[target,{...status.sharedReviewTargets[target],video:files.video}]))};
  }catch(error){return {...safety,stage:"blocked",reason:error.message};}
}
