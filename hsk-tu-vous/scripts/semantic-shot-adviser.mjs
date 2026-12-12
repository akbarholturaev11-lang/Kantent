import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(fs.readFileSync(path.join(root, "content/semantic-shot-intents.json"), "utf8"));
const visual = JSON.parse(fs.readFileSync(path.join(root, "content/semantic-visual-system.json"), "utf8"));
const wordPattern = /[\p{L}\p{M}\p{N}]+/gu;
const tokenize = text => String(text ?? "").normalize("NFKC").toLocaleLowerCase("und").match(wordPattern) ?? [];
const normalized = text => String(text ?? "").normalize("NFKC").toLocaleLowerCase("und");
const contains = (body, term) => normalized(body).includes(normalized(term));
const allowed = new Set(visual.previewSupportedActions);
const negativeWords = new Set(["не","нет","ни","никогда","нельзя","невозможно","без"]);

// V1 is historical. V2 uses actual tokens and explicitly configured
// inflection stems, rather than substring matches such as чай in случай.
const v2ContextMatch=(body,term,prefix=false)=>{
  if(/^\p{Script=Han}+$/u.test(term))return contains(body,term);
  const words=tokenize(body),tokens=tokenize(term);
  if(!tokens.length)return false;
  return words.some((_,i)=>tokens.every((token,k)=>prefix?words[i+k]?.startsWith(token):words[i+k]===token));
};
function bestContext(episode, scene, motionVersion=1) {
  const sources = [
    ["narration", scene.narration ?? ""],
    ["headline", scene.headline ?? ""],
    ["screenCaption", scene.screenCaption ?? ""],
    ["editPlan", scene.editPlan ?? ""],
    ["topic", episode.topic ?? ""],
  ];
  for (const [sourceField, body] of sources) {
    for (const context of registry.contexts) {
      const isTajik=episode.languageCode==="tg-TJ";
      const terms=motionVersion===2&&isTajik
        ?[...context.v2TajikTerms??[],...context.terms.filter(term=>/^\p{Script=Han}+$/u.test(term))]
        :context.terms;
      const found=motionVersion===1?terms.find(term=>contains(body,term)):
        terms.find(term=>v2ContextMatch(body,term))??
          (!isTajik?context.v2RussianPrefixTerms?.find(term=>v2ContextMatch(body,term,true)):undefined);
      if (found) return {environmentId:context.id,sourceField,evidenceTerm:found,confidence:sourceField==="narration"?"narration-evidence":"review-required"};
    }
  }
  return {environmentId:"neutral",sourceField:"none",evidenceTerm:null,confidence:"review-required"};
}

function suggestedActionCandidates(scene, context,{motionVersion=1,locale="ru-RU"}={}) {
  const words=tokenize(scene.narration);
  const output=[];
  const warnings=[];
  for (const rule of registry.actions) {
    if(!allowed.has(rule.id)) continue;
    if(rule.needsContext && rule.needsContext !== context.environmentId) continue;
    const forms=motionVersion===2&&locale==="tg-TJ"?(rule.v2TajikCueForms??[]):rule.cueForms;
    const negation=motionVersion===2&&locale==="tg-TJ"?new Set(registry.policy.v2TajikNegationTokens):negativeWords;
    const matched=[];
    for(let i=0;i<words.length;i++) {
      if(!forms.includes(words[i])) continue;
      const preceding=words.slice(Math.max(0,i-2),i);
      const following=words.slice(i+1,i+3);
      if(preceding.some(word=>negation.has(word))||
         (motionVersion===2&&locale==="tg-TJ"&&following.some(word=>["нест","нестанд"].includes(word)))){
        warnings.push("Negated motion token excluded: "+words[i]);
        continue;
      }
      matched.push({scriptToken:words[i],tokenIndex:i});
    }
    if(!matched.length) continue;
    for (const match of matched.slice(0,registry.policy.maxSuggestionsPerScene)) {
      const matchingBeats=(scene.visualBeats??[]).map((beat,index)=>({beat,index})).filter(({beat})=>{
        const hanzi=String(beat.hero ?? "");
        return rule.hanzi.some(term=>hanzi.includes(term)) && !registry.actions.some(other=>
          other.id!==rule.id && other.hanzi.some(term=>hanzi.includes(term)));
      });
      const linkedIndex=matchingBeats.length===1 ? matchingBeats[0].index : null;
      const needsAsset=rule.id==="show-blocked" && (motionVersion===2
        ?context.confidence!=="narration-evidence"
        :!contains(scene.narration,"бассейн")&&!contains(scene.narration,"закрыт"));
      output.push({
        proposedAction:rule.id,
        proposedCueText:match.scriptToken,
        sceneNarrationTokenIndex:match.tokenIndex,
        subjectId:rule.actor ? "traveler" : rule.objectId,
        suggestedBeatIndex:linkedIndex,
        cueOccurrenceNeedsReview:matched.length!==1,
        assetSupported:!needsAsset,
        sourceField:"narration",
        status:"proposal-only-unverified-by-transcript",
        reviewRequired:[
          "Verify Chinese teaching meaning and visual action",
          "Confirm exact spoken Gemini word cue and intended occurrence",
          ...(linkedIndex===null?["Select the correct visualBeat or author a new beat"]:[])
        ]
      });
    }
  }
  return {actionCandidates:output, warnings};
}

function hasContrast(scene, includeLegacyId = false, locale="ru-RU") {
  const sources = [scene.headline, scene.screenCaption, scene.narration];
  if (includeLegacyId) sources.unshift(scene.id);
  return /contrast|сравни|разниц|≠/iu.test(sources.join(" "))||
    (locale==="tg-TJ"&&/муқоиса|фарқ/iu.test(sources.join(" ")))||
    (locale==="uz-UZ"&&/taqqosla|farq/iu.test(sources.join(" ")));
}

function selectLegacyShot(scene, context, index, previous) {
  let shotType=scene.kind==="hook"?"wide":
    hasContrast(scene,true)?"split-contrast":
    scene.kind==="vocabulary"?"closeup":
    context.environmentId==="neutral"?"closeup":
    index%2 ? "medium":"object-focus";
  if(previous && previous.environmentId===context.environmentId && previous.shotType===shotType)
    shotType=shotType==="medium"?"closeup":"medium";
  return shotType;
}

// Professional Motion V2 preview: preserve the existing registry and action
// proposals. Framing is driven by actual scene intent, never an ID/index or
// forced variation. This is not authorization to apply motion or infer cues.
function selectV2Shot(scene, context, actionCandidates,locale) {
  const supported = actionCandidates;
  const hasActor = supported.some(candidate => candidate.subjectId === "traveler");
  const hasObject = supported.some(candidate => candidate.subjectId && candidate.subjectId !== "traveler");
  if (hasContrast(scene,false,locale)) return "split-contrast";
  if (hasActor) return "medium"; // leave room for the authored movement
  if (hasObject) return "object-focus";
  if (scene.kind === "vocabulary") return "closeup";
  // Topic/headline hints alone are not sufficient evidence for a new subject.
  if (context.confidence !== "narration-evidence") return "closeup";
  const hint = registry.contexts.find(item => item.id === context.environmentId)?.shotHint;
  if (hint === "wide" || hint === "medium") return hint;
  // Object-focus needs an actual supported object; never fabricate one.
  return "medium";
}

/**
 * Evidence-linked, read-only P3 adviser. Suggestions are NOT executable
 * semantic metadata, TTS cues or reviewed Chinese teaching facts.
 */
export function suggestSemanticShots(episode, {eligibility="planned", motionVersion=1}={}) {
  if (motionVersion !== 1 && motionVersion !== 2) throw Error("Unsupported semantic shot motion version");
  if(!episode || !Array.isArray(episode.scenes) || !episode.id)
    throw Error("Semantic adviser needs an identified episode with scenes");
  const source=JSON.stringify(episode);
  const protectedState=eligibility!=="planned" && eligibility!=="plan-ready";
  const published=["published","scheduled","owner-approved-for-zernio-publishing","zernio-published"];
  if(protectedState || published.includes(episode.publishingStatus)){
    return {episodeId:episode.id,schemaVersion:1,...(motionVersion===2?{motionVersion:2}:{}),mode:"suggestions-only",eligible:false,
      reason:"Protected or nonplanned episode: never reauthor historical/reviewed content",
      scenes:[],requiresOwnerReview:true};
  }
  const proposals=[];
  let previous=null;
  for(const [index,scene] of episode.scenes.entries()){
    if(scene.kind==="cta") continue;
    const context=bestContext(episode,scene,motionVersion);
    const {actionCandidates,warnings}=suggestedActionCandidates(scene,context,{motionVersion,locale:episode.languageCode});
    // A real spoken cue can still be ambiguous, unbound to a unique authored
    // beat, or unsupported. Keep it visible for review without proposing motion.
    const shotCandidates=motionVersion===2?actionCandidates.filter(c=>c.assetSupported&&!c.cueOccurrenceNeedsReview&&
      c.suggestedBeatIndex!==null&&actionCandidates.filter(other=>other.suggestedBeatIndex===c.suggestedBeatIndex).length===1):actionCandidates;
    if(motionVersion===2&&actionCandidates.some(c=>!c.assetSupported))
      warnings.push("Unsupported asset excluded from proposed shot; review the action candidate manually");
    if(motionVersion===2&&actionCandidates.some(c=>c.assetSupported&&!shotCandidates.includes(c)))
      warnings.push("Ambiguous or unbound action excluded from proposed shot; choose static framing until exact cue review");
    const shotType=motionVersion===2
      ? selectV2Shot(scene,context,shotCandidates,episode.languageCode)
      : selectLegacyShot(scene,context,index,previous);
    const actorNeeded=shotCandidates.some(c=>c.subjectId==="traveler");
    const objectIds=[...new Set(shotCandidates.filter(c=>c.subjectId!=="traveler").map(c=>c.subjectId))];
    const shot={
      environmentId:context.environmentId,
      shotType,
      cameraStyle:actorNeeded?"follow":"static",
      actorIds:actorNeeded?["traveler"]:[],
      objectIds
    };
    if(!visual.environments.includes(shot.environmentId) ||
       !visual.shotTypes.includes(shot.shotType) ||
       !visual.cameraStyles.includes(shot.cameraStyle))
      throw Error("Semantic intent registry out of sync with rendered shot registry");
    const unsupportedConcepts=[];
    if(context.environmentId==="pool" && /плава(ть|ет|ю|ем|л|ла|ют)/iu.test(scene.narration??""))
      unsupportedConcepts.push("Swimming body motion is not implemented by the P2 illustrator");
    if(actionCandidates.length>registry.policy.maxSuggestionsPerScene)
      warnings.push("Too many motion suggestions; review the scenario manually");
    if(!actionCandidates.length && context.confidence!=="narration-evidence")
      warnings.push("No verified narration-level scene action; choose framing manually");
    proposals.push({
      sceneId:scene.id,
      kind:scene.kind,
      proposedShot:shot,
      contextEvidence:context,
      actionCandidates,
      unsupportedConcepts,
      warnings,
      requiresOwnerReview:true
    });
    previous=shot;
  }
  if(JSON.stringify(episode)!==source)
    throw Error("P3 adviser mutated source episode; refusing output");
  return {
    episodeId:episode.id,date:episode.date??null,schemaVersion:registry.schemaVersion,
    ...(motionVersion===2?{motionVersion:2}:{}),
    mode:registry.mode,eligible:true,productionEnabled:false,autoApplied:false,
    requiresOwnerReview:true,
    caveats:[
      "Shot/camera metadata are proposals, not approved production edits",
      "Exact cue word occurrence must be verified against imported Gemini captions",
      "Only supported P2 preview movements may be selected; no invented assets",
      "Do not change central CTA, narration, hooks or published snapshots"
    ],
    scenes:proposals
  };
}
