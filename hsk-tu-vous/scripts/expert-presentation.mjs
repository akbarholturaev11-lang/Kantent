import {resolveMotionBeats,validateMotionBeatNarration} from "./motion-design-plan.mjs";
import languagesConfig from "../content/languages.json" with {type:"json"};
const CONFIGURED_LANGUAGE_CODES=Object.values(languagesConfig.languages??{}).map(entry=>entry.languageCode).filter(Boolean);
export const EXPERT_STYLE="expert-editorial-v1";
const validImage=/^lesson-art\/[a-z0-9-]+\/[a-z0-9-]+\.jpg$/;
export function validateExpertPresentation(p) {
  if(p?.styleId!==EXPERT_STYLE || p.reviewOnly!==true || p.look!=="documentary-editorial" || !Array.isArray(p.shotTargetSec) || p.shotTargetSec.length!==2 || !p.shotTargetSec.every(Number.isFinite) || p.shotTargetSec[0]<=0 || p.shotTargetSec[1]<p.shotTargetSec[0] || p.maxShotHoldSec<p.shotTargetSec[1] || ![p.maxShotHoldSec,p.firstCueMaxSec,p.headlineMaxCharacters,p.headlineFontPx,p.headlineTopPx,p.safeLeftPx,p.safeRightPx,p.logoTopPx,p.logoSizePx,p.zoomEnd,p.entryFrames].every(Number.isFinite) || p.brandAsset!=="branding/hsk-ai-logo-1024.png") throw Error("Invalid expert presentation preset");
  return true;
}
/** Reuse the exact same cue resolver for editorial video cuts and sound.
 * The initial shot begins at frame zero and is not a sound accent. */
export function resolveExpertShotCues(scene,captions,fps,locale){
  return resolveMotionBeats({...scene,motionBeats:scene.expertShots.map(shot=>({...shot,kind:"example"}))},captions,fps,locale);
}
export function resolveExpertCutAnchors(scene,timed,timeline,locale){
  const resolved=resolveExpertShotCues(scene,timeline.wordCues,timeline.fps,locale);
  if(!Array.isArray(timed?.expertShots)||timed.expertShots.length!==resolved.length||
     resolved.some((shot,i)=>timed.expertShots[i]?.id!==shot.id||
       timed.expertShots[i]?.assetPath!==shot.assetPath||timed.expertShots[i]?.startFrame!==(i===0?0:shot.localFrame)))
    throw Error("SoundKit stale or forged Expert cut anchors");
  return resolved.slice(1);
}
export function compileExpertShots(episode, policy, fps=30) {
  if(episode.motionDesignStyle!==EXPERT_STYLE) {
    if(episode.scenes.some(s=>s.expertShots))throw Error("Expert shots require explicit expert presentation");
    return null;
  }
  validateExpertPresentation(policy);
  if(episode.kind!=="expert" || !/^expert-[a-z0-9-]+$/.test(episode.id) || !CONFIGURED_LANGUAGE_CODES.includes(episode.languageCode) || episode.motionDesign || episode.semanticVisual || episode.cta || episode.ctaExperiment || episode.captionSource!=="gemini-word-timestamps" || !episode.captions?.length) throw Error("Expert montage requires an isolated CTA-free voice-aligned review");
  return new Map(episode.scenes.map(scene=>{
    if(scene.kind==="cta" || scene.promoVisual || scene.motionBeats?.length || scene.semanticShot || !scene.expertShots?.length) throw Error("Expert scene requires its own shots, never lesson/promo/CTA scenes");
    const beats=scene.expertShots.map(shot=>{
      if(!validImage.test(shot.assetPath??"") || !shot.assetPath.startsWith("lesson-art/"+episode.id+"/") || typeof shot.focalSubject!=="string" || !shot.focalSubject.trim() || typeof shot.action!=="string" || !shot.action.trim() || (shot.headline!==undefined&&(typeof shot.headline!=="string" || shot.headline.length>policy.headlineMaxCharacters))) throw Error(scene.id+": invalid shot asset or editorial intent");
      return {...shot,kind:"example"};
    });
    const adapted={...scene,motionBeats:beats};
    const errors=validateMotionBeatNarration(adapted,episode.languageCode);
    if(errors.length) throw Error(errors.join("; "));
    const resolved=resolveExpertShotCues(scene,episode.captions,fps,episode.languageCode);
    if(resolved[0].localFrame>policy.firstCueMaxSec*fps || resolved[0].localFrame<0) throw Error(scene.id+": first shot must match opening words");
    if(!Number.isInteger(scene.durationFrames)||scene.durationFrames<=0)throw Error("Expert shot timing requires aligned scene frames");
    for(let i=0;i<resolved.length;i++){
      const start=i===0?0:resolved[i].localFrame;
      const end=resolved[i+1]?.localFrame??scene.durationFrames;
      if(end<=start || end>scene.durationFrames || end-start>policy.maxShotHoldSec*fps) throw Error(scene.id+": missing or excessive visible shot hold; author meaningful additional cue-linked shots");
    }
    return [scene.id,resolved.map(({id,assetPath,headline,localFrame},i)=>({id,assetPath,headline,startFrame:i===0?0:localFrame}))];
  }));
}
