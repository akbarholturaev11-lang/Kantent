import {sourceHash} from "./content-attribution.mjs";
import {validateMotionBeatNarration} from "./motion-design-plan.mjs";
import {EXPERT_STYLE} from "./expert-presentation.mjs";
import {readLanguages} from "./language-context.mjs";
import {programId} from "./studio/professional-program.mjs";
import {assertProgramExport} from "./studio/program-export-check.mjs";
const text=x=>typeof x==="string"&&x.trim().length>0;
export function assertExpertSource(source, row, brief, language, canonical=source) {
 if(brief?.editorialStatus==="topic-plan")throw Error("Expert topic plan requires localized editorial authoring before media work");
 const locale=readLanguages().languages[language]?.languageCode;
 if(!locale||!row||!brief||source?.id!==row.id||source.id!==brief.id||source.kind!=="expert"||source.languageCode!==locale||source.date!==null||source.motionDesignStyle!==EXPERT_STYLE||source.motionDesign===true||source.briefHash!==sourceHash(brief)||!text(source.title)||!Array.isArray(source.scenes)||source.scenes.length<3||source.scenes[0].kind!=="hook")throw Error("Expert source is missing, stale or mismatched to its exact queue identity");
 if(language!=="ru"&&(canonical.languageCode!=="ru-RU"||canonical.id!==source.id||canonical.briefHash!==source.briefHash||source.localization?.sourceHash!==sourceHash(canonical)||source.localization?.sourceEpisodeId!==source.id||source.localization?.language!==language))throw Error(`Expert ${language} source is stale or not localized from the canonical source`);
 assertExpertNarration(source);
 const approved=brief[language];
 if(approved){
  assertExpertBriefNarration(source,approved);
 }
 return source;
}
export function assertExpertNarration(episode) {
 if(programId(episode?.id))return assertProgramExport(episode);
 if(episode.kind!=="expert"||episode.motionDesignStyle!==EXPERT_STYLE||episode.scenes?.length<3||episode.scenes[0]?.kind!=="hook"||["cta","ctaExperiment","ctaEnding","ctaPlatform","hookExperiment","semanticVisual","storytelling"].some(k=>Object.hasOwn(episode,k)))throw Error("Expert sources must be independent and CTA/experiment-free");
 const ids=new Set();
 for(const scene of episode.scenes){
  if(!/^[a-z0-9-]+$/.test(scene.id??"")||ids.has(scene.id)||scene.kind==="cta"||!text(scene.headline)||!text(scene.narration)||scene.narration.length>1200||scene.promoVisual||scene.motionBeats||scene.semanticShot||!Array.isArray(scene.expertShots)||!scene.expertShots.length)throw Error("Invalid expert scene");
  ids.add(scene.id);
  for(const shot of scene.expertShots){
   if(!text(shot.id)||!text(shot.cueText)||!text(shot.focalSubject)||!text(shot.action)||!/^lesson-art\/[a-z0-9-]+\/[a-z0-9-]+\.jpg$/.test(shot.assetPath??"")||!shot.assetPath.startsWith("lesson-art/"+episode.id+"/"))throw Error("Invalid expert shot");
  }
  const errors=validateMotionBeatNarration({...scene,motionBeats:scene.expertShots},episode.languageCode);
  if(errors.length)throw Error(errors.join("; "));
 }
 return true;
}
/** The editorial source is immutable while a saved paid take or review exists. */
export function expertSourceIdentity(source,language){return {id:source.id,type:"expert",language,sourceHash:sourceHash(source)};}

/** Editorial drafts may be inspected, never voiced until source and language checks are recorded against this exact source. */
export function assertExpertEditorialReady(source) {
 if(programId(source?.id))return assertProgramExport(source,{review:true});
 const {editorialReview,...reviewed}=source;
 if(source.editorialStatus!=="reviewed"||editorialReview?.sourceHash!==sourceHash(reviewed)||!text(editorialReview.reviewer)||!Number.isFinite(Date.parse(editorialReview.checkedAt))||editorialReview.languageChecked!==true||editorialReview.claimsChecked!==true||!source.learningFactSources?.length||source.learningFactSources.some(f=>!/^https:\/\//.test(f.url??"")||!text(f.title)||!text(f.supports)||!/^\d{4}-\d{2}-\d{2}$/.test(f.checkedAt??"")))throw Error("Expert editorial draft needs an exact source-bound fact and language review before voice/render");
 return true;
}

/** Match the current canonical localized brief, not a historical wording lock.
 * Eligible unvoiced drafts may revise the brief and rebind exact source/review
 * hashes. Useful example/clarification scenes have no word or scene-count cap.
 * Preserve protected media and agreed brand endings; editorial QA remains required. */
export function assertExpertBriefNarration(source,approved) {
 const additions=source.scenes.filter(s=>s.kind==="expert-addition");
 const core=source.scenes.filter(s=>s.kind!=="expert-addition");
 const expected=[approved.hook,approved.body,...(approved.brandClosing?[approved.brandClosing]:[])].join(" ");
 if(source.scenes[0].narration!==approved.hook||core.map(s=>s.narration).join(" ")!==expected||
    (approved.brandClosing&&source.scenes.at(-1).narration!==approved.brandClosing))
   throw Error("Expert narration must match the current canonical hook, body and agreed ending");
 if(additions.some(s=>!["practical-example","clarification"].includes(s.additionReason)||!s.narration.trim()||
    /(?:подпишись|подписывайся|скачай|напиши мне|купить|переходи по ссылке|обуна шав|боргирӣ кун|ба ман навис|харид кун|obuna\s+bo['‘’ʻʼ]?l|yuklab\s+ol|menga\s+yoz|sotib\s+ol)/iu.test(s.narration)))
   throw Error("Expert additions must be useful examples or clarifications, not filler or CTA");
 return true;
}
