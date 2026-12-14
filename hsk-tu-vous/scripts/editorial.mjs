/** One target per invocation. 'brief' and 'check' are read-only and use no providers. */
import path from "node:path";
import {fileURLToPath} from "node:url";
import fs from "node:fs/promises";
import {PROJECT_ROOT, safeId, getCalendarItem, getPlannedEpisode, plannedExpertSource,
  validateEpisode, narrationHash, readJson, reviewDir, requireApprovedVoiceProfile} from "./lib.mjs";
import {withLanguage} from "./language-context.mjs";
import {reviewTemplate, verifyReview, destination, digest, validateWriting, skill, skillHash} from "./editorial-policy.mjs";
import {editorialGuidance} from "./editorial-feedback.mjs";
import {readCtaLab, writeCtaLab, getActiveCtaCorrections, currentCtaRuleVersion,
  createCtaExperiment, ctaExperimentMetadata, validateCtaEpisode} from "./cta-lab.mjs";
import {readHookLab,getActiveHookCorrections} from "./hook-lab.mjs";
import {unifiedCommentCtaRule, editorialKeywordRule,seriesPartEndLine} from "./cta-endings.mjs";
import {threadsNoCtaPostText} from "./platform-cta.mjs";
import {readLiveEventTrack, liveEventTrackErrors, liveEventScenes, lessonTextHash} from "./live-event-render.mjs";
import {validateLessonPresentation} from "./lesson-presentation-policy.mjs";
import {assertNotPreviouslyPublished} from "./published-evidence.mjs";
import {requireFreshGitMain} from "./git-freshness.mjs";

import {enabledVideoPlatforms} from "./video-credentials.mjs";
const content = path.join(PROJECT_ROOT,"content");
const native = path.join(content,"editorial");
const optional = async file => {
  try {return await readJson(file);} catch(error) {if(error.code!=="ENOENT") throw error; return null;}
};
async function inputs(id,language,platform) {
  safeId(id);
  const accountId=destination(language,platform);
  const base=id.startsWith("expert-") ? await plannedExpertSource(id)
    : (await getPlannedEpisode((await getCalendarItem(id)).date)).episode;
  const format=base.contentIdentity.type;
  if(!Object.hasOwn(skill.format,format))throw Error("No editorial format for this source");
  if(format==="expert" && language==="tg")throw Error("Tajik Expert route remains paused");
  const config=await readJson(path.join(content,"creative-formats.json"));
  const goal=format==="expert"?config.expertPolicy:config.contentGoals.byContentType[format];
  const [approach,direction,...supportingMetrics]=skill.platform[platform];
  const family=base.hookExperiment?.discoveryFormatId??base.creativeFormatId??format;
  const target={id,language,platform,accountId,format,hypothesisId:family+"-"+approach};
  const feedback=editorialGuidance(target,PROJECT_ROOT);
  const lab=await readCtaLab();
  const rule=unifiedCommentCtaRule(lab,{contentType:format,date:base.date});
  const ctaRoute=["series-part","expert"].includes(format)?"none":platform==="threads"?"post-link":"comment-keyword";
  if(ctaRoute!=="none" && !rule)throw Error("No supported CTA rule for this date");
  if(ctaRoute==="post-link" && !rule.noVideoCtaPlatforms.includes(platform))throw Error("No verified post-link route");
  if(ctaRoute==="comment-keyword" && !rule.commentPlatforms.includes(platform))throw Error("No verified comment route");
  const brief={...target,goal:goal.goal,primaryMetric:goal.primaryMetric??"reach",
    supportingMetrics,direction,formatDirection:skill.format[format],style:skill.language[language],
    sourceHash:base.contentIdentity.sourceHash,topic:base.topic??base.title,skillHash,
    hookCorrections:getActiveHookCorrections(await readHookLab()),
    ctaCorrections:rule?getActiveCtaCorrections(lab,{episodeId:id,formatId:rule.formatId}):[],
    ctaRoute,ctaWorkflow:rule?.commentReplyWorkflow?.[platform]??"none",
    audit:skill.audit,feedback};
  return {base,brief,lab,rule};
}

export const writingBrief=(id,language,platform)=>withLanguage(language,async()=>
  (await inputs(id,language,platform)).brief);

// A narration change invalidates every old word cue. Do not silently use the
// canonical timeline or fabricate timestamps. Live motion is verified separately.
function localizeBeats(episode,variant,track) {
  const lines=[variant.hook,...variant.body];
  if(variant.bridge)lines[lines.length-1]+=" "+variant.bridge;
  for(const [index,s] of episode.scenes.entries()){
    s.narration=lines[index];
    s.durationSec=variant.seconds[index];
    const events=track?.scenes?.[s.id]??[];
    const anchor=(old,n=0)=>variant.cues?.[old]??events[n]?.cue??(s.narration.includes(old)?old:null);
    if(s.promoVisual)s.promoVisual.cueText=anchor(s.promoVisual.cueText)??s.narration;
    if(s.expertShots)for(const [n,shot] of s.expertShots.entries()){
      shot.cueText=anchor(shot.cueText,n)??s.narration.split(/(?<=[.!?？])\s+/u)[n]??"";
    }
    // A native track owns its actions. Replace pre-live-event cue references
    // with its exact spoken cues, never another platform's precompiled timings.
    if(s.motionBeats){
      s.motionBeats=s.motionBeats.flatMap((beat,n)=>{
        const cueText=anchor(beat.cueText,n);
        return cueText?[{...beat,cueText}]:[];
      });
    }
  }
  const story=episode.storytelling;
  if(story){
    const payoff=episode.scenes.slice(0,2).find(s=>/\p{Script=Han}{2}/u.test(s.narration))??episode.scenes[1];
    story.firstPayoff={sceneId:payoff.id,cueText:payoff.narration.match(/\p{Script=Han}{2,}/u)?.[0]??payoff.narration};
    if(story.serialArc){
      for(const field of ["opening","progress","cliffhanger","resolution"]){
        const beat=story.serialArc[field];
        if(beat?.sceneId)beat.cueText=episode.scenes.find(s=>s.id===beat.sceneId).narration;
      }
    }
  }
}

function ending(episode,rule,lab) {
  const {ctaRoute,platform}=episode.editorial;
  if(ctaRoute==="none"){
    if(episode.kind!=="expert" && episode.endingPolicy!=="no-cta")throw Error("Missing serial ending policy");
    return;
  }
  delete episode.ctaExperiment;
  delete episode.cta;
  episode.ctaPlatform=platform;
  if(ctaRoute==="post-link"){
    episode.threadsNoVideoCta=true;
    episode.endingPolicy="no-cta";
    episode.scenes.at(-1).captionStyleId="pill";
    return threadsNoCtaPostText(episode,lab);
  }
  const {copy,sceneTemplate}=editorialKeywordRule(rule);
  episode.cta=copy;
  episode.scenes.push({...structuredClone(sceneTemplate),narration:copy});
}

export function linkCta(episode,lab,rule,acknowledgedCorrectionIds){
  if(episode.kind==="expert")return null;
  let registration=null;
  if(episode.cta){
    const id="cta-native-"+episode.editorial.scriptHash;
    const existing=lab.experiments.find(e=>e.id===id);
    if(!existing){
      registration=createCtaExperiment({episode,lab,id,formatId:rule.formatId,keyword:rule.keyword,
        hypothesis:episode.editorial.retention,changedVariable:"wording",
        comparisonGroupId:"native-"+episode.editorial.platform+"-"+episode.editorial.format,
        acknowledgedCorrectionIds});
      lab.experiments.push(registration);
    }
    episode.ctaExperiment=ctaExperimentMetadata(existing??registration);
  }
  const verdict=validateCtaEpisode(episode,lab);
  if(!verdict.valid)throw Error(verdict.errors.join("; "));
  return registration;
}

export const compileScript=(id,language,platform,submitted)=>withLanguage(language,async()=>{
  const {base,brief,lab,rule}=await inputs(id,language,platform);
  const {format,accountId,feedback,hypothesisId,ctaRoute}=brief;
  const spec=submitted??await readJson(path.join(native,id+"."+language+".json"));
  const episode=structuredClone(base);
  episode.scenes=episode.scenes.filter(s=>s.kind!=="cta");
  const v=validateWriting(spec,brief,episode.scenes);
  const hookId=id+"-"+language+"-"+platform+"-"+digest(v.hook).slice(0,16);
  episode.editorial={id,language,platform,accountId,format,hookId,hypothesisId,ctaRoute,
    hook:v.hook,writer:spec.writer,visual:v.visual,retention:v.retention,bridge:v.bridge};
  const track=await readLiveEventTrack(episode);
  localizeBeats(episode,v,track);
  episode.caption=v.caption;
  if(episode.hookExperiment){
    episode.hookExperiment.id=hookId;
    episode.hookExperiment.hypothesis=v.retention;
  }
  const post=ending(episode,rule,lab)??[
    format==="series-part"?seriesPartEndLine(lab,episode.contentIdentity.series.part):"",
    v.caption,(episode.hashtags??[]).join(" "),episode.cta].filter(Boolean).join("\n\n");
  const {feedback:_, ...binding}=brief;
  episode.editorial.scriptHash=digest({schemaVersion:1,binding,episode,track,post,
    ctaRuleVersion:currentCtaRuleVersion(lab),narrationHash:narrationHash(episode)});
  const registration=linkCta(episode,lab,rule,brief.ctaCorrections.map(c=>c.id));
  const blockers=[];
  if(feedback.blocked)blockers.push(feedback.advice);
  try{validateEpisode(episode);}catch(error){blockers.push(error.message);}
  if(format==="expert"){
    try{await plannedExpertSource(id,true);}catch(error){blockers.push(error.message);}
  }
  if(!track)blockers.push("Native live-event track required for "+id+"."+language+"."+platform);
  else{
    if(format!=="expert"){
      try{validateLessonPresentation(episode,(await readJson(path.join(content,"visual-system.json"))).lessonPresentation);}
      catch(error){blockers.push(error.message);}
    }
    blockers.push(...liveEventTrackErrors(episode,track));
    if(!blockers.length)blockers.push(...(await liveEventScenes(episode,track)).errors);
  }
  const review=reviewTemplate(episode.editorial);
  const record=await optional(path.join(native,"reviews",id+"."+language+"."+platform+".json"));
  let auditVerified=false;
  try{
    auditVerified=verifyReview(episode,record,await readJson(path.join(content,"editorial-reviewers.json")));
  }catch(error){blockers.push(error.message);}
  return {episode,post,lab,registration,brief,review,auditVerified,blockers,lessonTextHash:lessonTextHash(episode)};
});

/** The materialized files are target- and script-scoped. No writes in check/brief. */
export function requireReady(result) {
  if(!result.auditVerified || result.blockers.length)
    throw Error("Rewrite or hold before media: "+result.blockers.join("; "));
  if(!result.episode.editorial)throw Error("Missing native identity");
}

// Even a valid signature cannot authorize replacement of a protected earlier take.
function protectHistory(episode) {
  const {language,format}=episode.editorial;
  if((episode.date>="2026-12-14" && episode.date<="2026-12-20" && (
    language==="tg" ||
    (language==="ru" && ["2026-12-16","2026-12-17"].includes(episode.date)) ||
    (language==="uz" && episode.date==="2026-12-14"))) ||
    (format==="expert" && episode.id==="expert-real-conversation"))
    throw Error("Protected prior take or paused slot: editorial comparison only");
}

export function productionTarget(episode) {
  const {platform,scriptHash}=episode.editorial;
  return platform+"."+scriptHash;
}

export async function assertCurrentEditorial(episode) {
  const {nativeRequired}=await import("./editorial-boundary.mjs");
  const {editorialTarget,activeLanguage}=await import("./language-context.mjs");
  const scope=editorialTarget();
  if(!episode.editorial){
    if(scope || nativeRequired(episode) ||
       (episode.kind==="expert" && await optional(path.join(native,safeId(episode.id)+"."+activeLanguage()+".json"))))
      throw Error("Independent platform script required. Run content:editorial brief, check and prepare first.");
    return;
  }
  if(!scope || productionTarget(episode)!==scope || episode.editorial.language!==activeLanguage())
    throw Error("Refusing to mix editorial timelines");
  const result=await compileScript(episode.id,activeLanguage(),episode.editorial.platform);
  requireReady(result);
  protectHistory(result.episode);
  // Only mutable media, timing and approval fields are excluded. Never accept
  // a body, cue, voice identity, post or experiment copied from a sibling.
  const authored=({captions,captionSource,publishingStatus,audioSrc,audioSha256,voiceLocale,
    sourceAudioDurationMs,audioDurationMs,audioTrimAfterFrames,voiceTextHash,scenes,...rest})=>
    ({...rest,scenes:scenes.map(({startMs,endMs,durationFrames,...scene})=>scene)});
  if(result.registration || digest(authored(episode))!==digest(authored(result.episode)))
    throw Error("Unregistered or altered editorial package. Prepare the new exact version.");
  return result;
}

export const prepareEditorial=(id,language,platform)=>withLanguage(language,async()=>{
  const result=await compileScript(id,language,platform);
  requireReady(result);
  const {episode,lab,registration}=result;
  protectHistory(episode);
  assertNotPreviouslyPublished(id);
  const {assertReviewMediaMutable}=await import("./publication-ledger.mjs");
  const {editorialTarget}=await import("./language-context.mjs");
  if(editorialTarget())throw Error("Prepare from the unscoped workspace");
  const legacy=reviewDir(id);
  assertReviewMediaMutable({root:PROJECT_ROOT,reviewRoot:legacy,id,language});
  const profile=await requireApprovedVoiceProfile(id);
  if(episode.voiceProvider!==profile.provider || episode.voiceProfileId!==profile.profileId)
    throw Error("Existing approved voice profile mismatch");
  const sourceRevision=requireFreshGitMain();
  const scope=productionTarget(episode);
  const folder=path.join(legacy,"editorial",scope);
  await fs.mkdir(folder,{recursive:true});
  const target=path.join(folder,"episode.json");
  const saved=await optional(target);
  if(saved)throw Error("Exact working copy already exists. Resume its matching media; never overwrite it.");
  if(registration)await writeCtaLab(lab);
  const create=(file,obj)=>fs.writeFile(file,JSON.stringify(obj,null,2)+"\n",{flag:"wx"});
  await create(target,episode);
  await create(path.join(folder,"status.json"),{stage:"plan-ready",sourceRevision,
    editorial:episode.editorial,auditVerified:true,publicationAuthorized:false});
  return {stage:"plan-ready",scope,language,episodeId:id,publicationAuthorized:false,
    environment:{HSK_EDITORIAL_TARGET:scope,HSK_CONTENT_LANGUAGE:language}};
});

// Hafta Rejachisi, MCP and the CLI all invoke this same skill. The writing
// agent supplies natural dialogue; it cannot change the approved routing,
// narrator, scene IDs, product facts, or authorize its own take.
export async function editorialPreflight(id,language) {
  const destinations=enabledVideoPlatforms(language);
  if(!destinations.length)throw Error("No enabled editorial destination");
  const targets={};
  for(const platform of destinations){
    try{
      const {brief,base}=await withLanguage(language,()=>inputs(id,language,platform));
      const beats=base.scenes.filter(s=>s.kind!=="cta").map(({id,kind,narration})=>({id,kind,source:narration}));
      const packet={brief,beats};
      const route=targets[platform]={...packet,briefHash:digest(packet),action:"write"};
      try{
        const result=await compileScript(id,language,platform);
        Object.assign(route,{scriptHash:result.episode.editorial.scriptHash,blockers:result.blockers,
          auditVerified:result.auditVerified,action:result.blockers.length?"revise-or-review":"prepare"});
        try{protectHistory(result.episode);}catch(error){route.action="hold";route.blockers.push(error.message);}
      }catch(error){
        if(error.code!=="ENOENT"){route.action="revise";route.blockers=[error.message];}
      }
      if(brief.feedback.blocked)route.action="change-hypothesis";
      if(language==="tg" && base.date>="2026-12-14"&&base.date<="2026-12-20")route.action="hold";
    }catch(error){targets[platform]={action:"blocked",blockers:[error.message]};}
  }
  return {stage:"editorial-preflight",id,language,targets,publicationAuthorized:false,
    nextAgentAction:"Read content/EDITORIAL.md. Write each eligible target independently from its brief and source beats. Submit compose via stdin. Never use a shared take."};
}

export async function composeDraft(id,language,submission){
  const {targets}=await editorialPreflight(id,language);
  const routes=Object.keys(targets);
  if(!submission?.variants||!submission.briefHashes||
     Object.keys(submission.variants).length!==routes.length)
    throw Error("Submit the independent variants for every enabled destination");
  const spec={writer:submission.writer,variants:submission.variants};
  const results={};
  for(const platform of routes){
    const packet=targets[platform];
    if(!packet.briefHash||submission.briefHashes[platform]!==packet.briefHash)
      throw Error("Missing or stale writer brief for "+platform);
    if(["hold","change-hypothesis","blocked"].includes(packet.action))
      throw Error("Editorial hold for "+platform);
    const {episode,post,blockers,review,auditVerified}=await compileScript(id,language,platform,spec);
    protectHistory(episode);
    results[platform]={episode,post,blockers,review,auditVerified};
  }
  return {spec,results,publicationAuthorized:false};
}

if(process.argv[1] && fileURLToPath(import.meta.url)===path.resolve(process.argv[1])){
  const [cmd,id,language,platform,...extra]=process.argv.slice(2);
  if(!id||!language||extra.length||!(["packet","compose"].includes(cmd)?!platform:platform&&["brief","check","prepare"].includes(cmd)))
    throw Error("Usage: node scripts/editorial.mjs packet|compose|brief|check|prepare <id> <language> [platform]");
  let output;
  if(cmd==="packet")output=await editorialPreflight(id,language);
  if(cmd==="compose"){
    let data="";
    process.stdin.setEncoding("utf8");
    for await(const part of process.stdin){
      data+=part;
      if(data.length>1000000)throw Error("Submission too large");
    }
    output=await composeDraft(id,language,JSON.parse(data));
    // Exclusive create: a replacement is a reviewed source diff, never an
    // automated overwrite of another writer's work or an approved script.
    const dest=path.join(native,id+"."+language+".json");
    await fs.writeFile(dest,JSON.stringify(output.spec,null,2)+"\n",{flag:"wx"});
  }
  if(cmd==="brief")output=await writingBrief(id,language,platform);
  if(cmd==="check"){
    const {lab,registration,...result}=await compileScript(id,language,platform);
    output={...result,ctaRegistrationPending:Boolean(registration),publicationAuthorized:false};
    if(result.blockers.length)process.exitCode=2;
  }
  if(cmd==="prepare")output=await prepareEditorial(id,language,platform);
  console.log(JSON.stringify(output,null,2));
}
