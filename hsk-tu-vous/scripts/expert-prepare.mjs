import path from "node:path";
import {PROJECT_ROOT,getEpisode,readJson,readStatus,requireApprovedVoiceProfile,reviewDir} from "./lib.mjs";
import {readExpertPreflight} from "./expert-format.mjs";
import {requireFreshGitMain} from "./git-freshness.mjs";
import {prepareLanguagePackages} from "./bilingual-production.mjs";
import {lessonArtPreflight} from "./review-lesson-art.mjs";
import {liveEventPreflight} from "./live-event-render.mjs";
import {hasCurrentImportedVoice} from "./voice-import-state.mjs";
import {verifyExpertAudition} from "./expert-audition.mjs";
import {requirePlatformPackage} from "./platform-exports.mjs";
import {enabledVideoPlatforms} from "./video-credentials.mjs";
import {prepareCodexSoundKitTestBrief} from "./codex-soundkit-test.mjs";

const protectedStages=new Set(["owner-approved-for-zernio-publishing","zernio-publication-recorded","zernio-published","zernio-scheduled","zernio-publication-processing","zernio-publication-partial","zernio-publication-failed"]);

/** One shared Expert path for MCP and CLI; all media steps reuse existing scripts.
 * The caller selects an exact ID and locale; no date-based legacy fallback. */
export async function prepareExpertLanguage({id,language,policy,loadEpisode,loadProfile,loadStatus,checkArt,hasVoice,inspectAudition,checkPackage,runStage,prepareSoundKit=null}){
 if(policy.voiceReviewEnabled!==true)return {stage:"expert-voice-review-disabled"};
 const status=await loadStatus(id);
 if(protectedStages.has(status.stage))return {stage:"expert-protected-review",status,nextAgentAction:"Read existing approval/receipt; never rerender or regenerate."};
 const profile=await loadProfile(id);
 let {episode}=await loadEpisode(id);
 if(episode.kind!=="expert"||episode.id!==id||profile.scope!=="expert"||episode.languageCode!==profile.locale)throw Error("Expert preparation identity mismatch");
 const soundKitTest=prepareSoundKit?await prepareSoundKit(id,{language}).catch(error=>({mode:"TEST_ONLY",status:"blocked",reason:error.message,productionEffectsEnabled:false})):null;
 const art=await checkArt(episode);
 if(!art.ready)return {stage:art.stage??"lesson-art-required",art,soundKitTest,nextAgentAction:art.nextAgentAction};
 let imported=await hasVoice(episode,profile);
 if(!imported){
  if(episode.audioSrc||episode.audioSha256||(profile.sampleEpisodeId===id&&(profile.sampleAudio||profile.sampleCaptions||profile.approval)))return {stage:"expert-recovery-required",nextAgentAction:"Restore exact saved audio and word timestamps; do not purchase another take."};
  if(profile.status!=="pending-owner-approval"&&(policy.productionEnabled!==true||profile.status!=="approved"))return {stage:"expert-production-disabled"};
  await runStage("generate-voice-gemini.mjs",id,language);
  ({episode}=await loadEpisode(id));
  imported=await hasVoice(episode,profile);
  if(!imported)throw Error("Expert generator did not produce verified imported audio");
 }
 if(profile.status==="pending-owner-approval")return {stage:"expert-audition-ready",soundKitTest,sample:await inspectAudition(profile,episode,language),nextAgentAction:"Present exact MP3/VTT hashes; wait for owner listening approval. Do not render/publish."};
 if(profile.status!=="approved")throw Error("Expert voice is not approved");
 if(profile.sampleEpisodeId===id)await inspectAudition(profile,episode,language);
 if(policy.renderReviewEnabled!==true)return {stage:"expert-render-review-disabled"};
 let rendered=await loadStatus(id);
 if(rendered.stage!=="rendered-pending-owner-approval"){
  await runStage("render-episode.mjs",id,language);
  ({episode}=await loadEpisode(id));
  rendered=await loadStatus(id);
 }
 if(rendered.stage!=="rendered-pending-owner-approval")throw Error("Expert renderer did not complete preview");
 const platformPackages={};
 for(const platform of enabledVideoPlatforms(language))platformPackages[platform]=await checkPackage(episode,rendered,platform);
 return {stage:"ready-for-review",status:rendered,soundKitTest,platformPackages,reviewFolder:reviewDir(id),publishing:"exact owner approval required; nothing published"};
}

export async function prepareExpertReview(selector,languages,runStage){
 const preflight=await readExpertPreflight(PROJECT_ROOT,selector,languages);
 if(preflight.contentId&&preflight.date>="2026-12-14"){
  const {editorialPreflight}=await import("./editorial.mjs");
  return {contentId:preflight.contentId,date:preflight.date,...await prepareLanguagePackages(languages,
    language=>editorialPreflight(preflight.contentId,language))};
 }
 const policy=(await readJson(path.join(PROJECT_ROOT,"content/creative-formats.json"))).expertPolicy;
 if(!["expert-audition-required","expert-voice-approved"].includes(preflight.stage)||!policy.voiceReviewEnabled)return {...preflight,voiceReviewEnabled:policy.voiceReviewEnabled,renderReviewEnabled:policy.renderReviewEnabled};
 requireFreshGitMain(); // all entrypoints, including date/today MCP, must verify canonical main before media work
 return {contentId:preflight.contentId,date:preflight.date,...await prepareLanguagePackages(languages,language=>prepareExpertLanguage({
  id:preflight.contentId,language,policy,
  loadEpisode:id=>getEpisode(id,{requireEditorialReview:true}),
  loadProfile:requireApprovedVoiceProfile,loadStatus:readStatus,checkArt:async episode=>{const art=await lessonArtPreflight(episode);return art.ready?liveEventPreflight(episode):art;},
  hasVoice:(e,p)=>hasCurrentImportedVoice(e,p,{projectRoot:PROJECT_ROOT}),
  inspectAudition:(profile,episode,language)=>verifyExpertAudition({projectRoot:PROJECT_ROOT,profile,episode,language}),
  checkPackage:requirePlatformPackage,runStage,prepareSoundKit:prepareCodexSoundKitTestBrief
 }))};
}
