import {ACTION_KINDS, validateActionLesson, validateVisualHold} from "./action-design-plan.mjs";
// Visual changes are anchored to verified spoken words, never equal scene slices.
export const MOTION_KINDS = [
  "question", "two-meanings", "compare-preview", "example", "purchase",
  "particle", "verb-focus", "completed", "intention", "stop", "reconsider",
  "end-position", "changed-state", "completed-reminder", "changed-reminder",
  "not-past", "recall", "end-answer", "takeaway", "positions", "meaning", ...ACTION_KINDS,
];
const normalize = (text, locale) => {
  let value = String(text ?? "").normalize("NFKC").toLowerCase();
  if (locale === "uz-UZ") {
    value = value.replace(/[\u0300\u0301]/gu, "").replace(/['‘’ʻʼʹ`]/gu, "'");
    return (value.match(/[\p{L}\p{M}\p{N}]+(?:'[\p{L}\p{M}\p{N}]+)*/gu) ?? []).map((t) => t.replace(/'/gu, ""));
  }
  if (locale !== "tg-TJ") value = value.replace(/ё/g, "е").replace(/[\u0300\u0301]/gu, "");
  return value.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
};
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

/** Check that authored visual cues still occur once, in order, in the current narration. */
export function validateMotionBeatNarration(scene, locale = "ru-RU") {
  if (!scene.motionBeats?.length) return [];
  const words=normalize(scene.narration,locale),errors=[];
  let previous=-1;
  for(const beat of scene.motionBeats){
    const cue=normalize(beat.cueText,locale),matches=[];
    for(let start=0;cue.length&&start+cue.length<=words.length;start++)
      if(same(words.slice(start,start+cue.length),cue))matches.push(start);
    const occurrence=beat.cueOccurrence;
    if(!matches.length||(occurrence===undefined&&matches.length!==1)||
       (occurrence!==undefined&&(!Number.isInteger(occurrence)||occurrence<1||occurrence>matches.length))){
      errors.push(`${scene.id}/${beat.id}: motion cue is missing or ambiguous in narration: ${beat.cueText}`);
      continue;
    }
    const start=matches[(occurrence??1)-1];
    if(start<=previous)errors.push(`${scene.id}/${beat.id}: motion cue is out of narration order: ${beat.cueText}`);
    previous=start;
  }
  return errors;
}

export function validateGraphicTrackTiming(scene, beats) {
  for(let index=0;index<beats.length;index++){
    const beat=beats[index];
    if(beat.kind!=="graphic")continue;
    const deadline=beats[index+1]?.startMs??scene.endMs;
    const availableMs=deadline-beat.startMs;
    for(const track of beat.visual.graphic.tracks){
      if(track.loop)continue;
      const settleMs=track.keyframes.at(-1).atMs;
      if(settleMs>availableMs){
        throw Error(`${scene.id}/${beat.id}: ${track.nodeId}/${track.property} settles at ${settleMs}ms but the next spoken cue arrives after ${availableMs}ms.`);
      }
    }
  }
  return true;
}

export function resolveMotionBeats(scene, captions, fps = 30, locale = "ru-RU") {
  if (!scene.motionBeats?.length) return [];
  if (!Number.isFinite(scene.startMs) || !Number.isFinite(scene.endMs) ||
      !Number.isFinite(fps) || fps <= 0) throw Error(scene.id + ": verified scene timing required");
  // A spoken word belongs to the scene where it STARTS. The importer can
  // cap the hook at six seconds while its last word finishes in the outgoing
  // crossfade. Do not lose that real cue or borrow a word starting next scene.
  const firstToken = normalize(scene.narration, locale)[0];
  const sceneFrame = Math.round((scene.startMs * fps) / 1000);
  const words = captions.filter((word) => {
    if (word.startMs >= scene.startMs && word.startMs < scene.endMs) return true;
    // Scene boundaries snap up with Math.ceil(boundaryMs * fps / 1000), which can leave a
    // zero-gap opening word less than one frame before scene.startMs on the exact start frame.
    return word.startMs < scene.startMs &&
      word.endMs >= scene.startMs &&
      Math.ceil((word.startMs * fps) / 1000) >= sceneFrame &&
      (!firstToken || normalize(word.text, locale)[0] === firstToken);
  });
  let previous = -1;
  const ids = new Set();
  return scene.motionBeats.map(beat => {
    if (!/^[a-z][a-z0-9-]*$/.test(beat.id ?? "") || ids.has(beat.id) || !MOTION_KINDS.includes(beat.kind))
      throw Error(scene.id + ": invalid/duplicate motion beat id or kind");
    ids.add(beat.id);
    const cue = normalize(beat.cueText, locale);
    if (!cue.length) throw Error(scene.id + ": motion beat needs cueText");
    const matches = [];
    for (let i=0; i<words.length; i++) {
      let combined=[];
      for(let j=i;j<words.length && combined.length<cue.length;j++) {
        const crossesLanguage = j > i && (/[\p{Script=Han}]/u.test(words[j].text) !== /[\p{Script=Han}]/u.test(words[j - 1].text));
        if(j>i && words[j].startMs-words[j-1].endMs>(crossesLanguage ? 900 : 400)) break;
        combined=combined.concat(normalize(words[j].text, locale));
        if(combined.length>=cue.length && same(combined.slice(0, cue.length),cue)) {
          matches.push({first:words[i],last:words[j],captionIndex:captions.indexOf(words[i])});
          break;
        }
      }
    }
    const occurrence = beat.cueOccurrence;
    if (!matches.length || (occurrence === undefined && matches.length !== 1) ||
        (occurrence !== undefined && (!Number.isInteger(occurrence) || occurrence<1 || occurrence>matches.length)))
      throw Error(scene.id + "/" + beat.id + ": missing/ambiguous exact spoken cue: " + beat.cueText);
    const match=matches[(occurrence ?? 1)-1];
    if(match.first.startMs<=previous) throw Error(scene.id + ": motion beats must follow speech order");
    if(!Number.isFinite(match.first.startMs) || !Number.isFinite(match.last.endMs) ||
        match.last.endMs<=match.first.startMs) throw Error(scene.id + ": invalid cue timing");
    previous=match.first.startMs;
    const startFrame=Math.ceil(match.first.startMs*fps/1000);
    return {...beat,startMs:match.first.startMs,endMs:match.last.endMs,startFrame,
      localFrame:startFrame-Math.round(scene.startMs*fps/1000),captionIndex:match.captionIndex};
  });
}

export function compileMotionDesignTimeline(episode, presentationPolicy, { skipVisualHold = false } = {}) {
  const scenes = episode.scenes.filter(scene => scene.motionBeats?.length);
  if(!scenes.length && episode.motionDesignStyle!=="explain-actions-v1") return null;
  if(episode.motionDesign!==true || episode.captionSource!=="gemini-word-timestamps" || !episode.captions?.length)
    throw Error("Narrated motion design requires its explicit style and verified Gemini captions.");
  if(!["le-context-v1", "explain-actions-v1"].includes(episode.motionDesignStyle))
    throw Error("Unsupported narrated motion style; add a truthful renderer before using a new lesson treatment.");
  if(scenes.some(scene=>scene.kind==="cta")) throw Error("Central CTA cannot contain lesson motion beats.");
  const coverage = episode.motionDesignStyle==="explain-actions-v1" ? validateActionLesson(episode) : undefined;
  if (!coverage && scenes.some(s=>s.motionBeats.some(b=>ACTION_KINDS.includes(b.kind))))
    throw Error("Reusable actions require explain-actions-v1; legacy styles cannot silently render them.");
  return {schemaVersion:1,episodeId:episode.id,style:episode.motionDesignStyle,timingSource:episode.captionSource,
    ...(coverage ? {coverage} : {}),
    scenes:scenes.map(scene=>{
      const beats=resolveMotionBeats(scene,episode.captions,30,episode.languageCode);
      if(episode.motionDesignStyle==="explain-actions-v1")validateGraphicTrackTiming(scene,beats);
      const visualHold = !skipVisualHold && presentationPolicy && episode.motionDesignStyle==="explain-actions-v1" &&
        episode.date >= presentationPolicy.visibleStateValidationFromDate
        ? validateVisualHold(scene,beats,presentationPolicy.maximumVisualHoldSec) : undefined;
      return {sceneId:scene.id,beats,...(visualHold ? {visualHold} : {})};
    })};
}
