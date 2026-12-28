import fs from "node:fs/promises";
import path from "node:path";
import {expertVoiceProfilePath} from "./expert-voice.mjs";
import {validateExpertReservation,reservationFor,validateLanguageReservations} from "./expert-schedule.mjs";
import {assertExpertSource,assertExpertEditorialReady} from "./expert-source.mjs";
import {sourceHash} from "./content-attribution.mjs";
import {assertUnpostedComparison} from "./publication-ledger.mjs";
import {configuredLanguages, readLanguages} from "./language-context.mjs";

const ID = /^expert-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const VOICE_QUESTION = "Expert видеолари учун қайси AI овозини ишлатамиз? Овоз номи ёки намунасини юборинг.";
export function validateExpertFoundation(calendar, policy, source) {
  const errors = [];
  if (!calendar?.expertQueue && !policy) return errors; // legacy fixtures
  const queue = calendar?.expertQueue;
  if (!queue || queue.schemaVersion !== 1 || queue.sourceFile !== "expert-videos-20261202.json" || !Array.isArray(queue.items)) return ["Invalid expertQueue"];
  if (!policy || policy.schemaVersion !== 1 || policy.contentType !== "expert" || typeof policy.productionEnabled !== "boolean" || typeof policy.voiceReviewEnabled !== "boolean" || typeof policy.renderReviewEnabled !== "boolean" || typeof policy.publicationEnabled !== "boolean" || policy.closing !== "no-cta" || policy.voiceSelection !== "ask-owner-at-first-production" || policy.voiceCloning !== false || policy.newExperiment !== false || policy.autoReplenish !== false || policy.additionalVideosPerDay !== 1 || (policy.calendarPriority === "first-booked" ? !/^([01]\d|2[0-3]):[0-5]\d$/.test(policy.preferredShanghaiTime ?? "") : (policy.primaryQueuePriority !== true || policy.minimumGapHours !== 4 || policy.maximumGapHours !== 6)) || policy.hookTargetSec !== 3 || JSON.stringify(policy.durationTargetSec) !== "[45,55]" || JSON.stringify(policy.brandMentionOrders) !== "[8,10]") errors.push("Expert configuration must preserve the approved editorial policy and staged activation gates");
  if(policy){
    const enabled=["voiceReviewEnabled","renderReviewEnabled","productionEnabled","publicationEnabled"].filter(k=>policy[k]===true);
    if(enabled.length){
      const proof=policy.activation;
      if(proof?.approvedBy!=="owner"||!proof.ownerWording?.trim()||!Number.isFinite(Date.parse(proof.approvedAt))||!/^[a-f0-9]{40}$/.test(proof.qaCommit??""))errors.push("Expert activation requires owner decision and reviewed QA commit");
      if((policy.renderReviewEnabled&&!policy.voiceReviewEnabled)||(policy.productionEnabled&&!policy.renderReviewEnabled)||(policy.publicationEnabled&&!policy.productionEnabled))errors.push("Expert gates must activate in dependency order");
      // Owner 2026-12-06: enable the normal preparation/publication route in
      // the draft before merge QA; keep exact voice, reservation and per-post
      // preview approval mandatory at the existing runtime gates. Do not
      // invent blanket first-preview hashes to make the configuration valid.
      const perPublication=proof?.firstPreviewPolicy==="exact-per-publication"&&typeof proof?.firstPreviewQaPending==="boolean";
      if(policy.productionEnabled&&!perPublication&&(!readLanguages().defaultProductionLanguages.every(l=>/^[a-f0-9]{64}$/.test(proof?.firstPreviewHashes?.[l]??""))||!proof?.firstPreviewOwnerWording?.trim()))errors.push("Expert production requires both first preview hashes and owner approval, or an explicit owner-approved exact-per-publication rollout");
    }
  }
  if (source?.schemaVersion !== 1 || !Array.isArray(source.items) || source.items.length < 10 || queue.items.length !== source.items.length) return [...errors, "Expert queue must include the ten original briefs and match every source item; no maximum size"];
  try{validateLanguageReservations(calendar);}catch(e){errors.push(e.message);}
  const used = new Set((calendar.items ?? []).map(x => x.id)),reservedDates=new Set(),planDays=new Set();
  for (const [i, row] of queue.items.entries()) {
    const brief = source.items[i];
    if (!ID.test(row?.id ?? "") || used.has(row.id) || row.order !== i + 1 || !["queued","reserved"].includes(row.status) || (row.status==="queued"&&(row.date!==null||row.reservation)) || brief?.id !== row.id || brief.order !== row.order) errors.push("Invalid/duplicate or prematurely scheduled expert row " + (i + 1));
    used.add(row?.id);
    if(row?.status==="reserved")try{if(reservedDates.has(row.date))throw Error("Duplicate Expert date");validateExpertReservation(row,calendar);reservedDates.add(row.date);}catch(error){errors.push(error.message);}
    const brand = [8,10].includes(i+1);
    if (brief?.closingMode !== (brand ? "natural-brand-mention" : "practical-conclusion-only")) errors.push("Invalid expert ending " + (i+1));
    if (brief?.sourceUz?.day !== undefined || brief?.editorialStatus === "topic-plan") {
      const plan=brief.sourceUz??{};
      if (i<10 || !Number.isSafeInteger(plan.day) || plan.day<1 || planDays.has(plan.day) || !["topic","hook","format","finalPhrase"].every(k=>typeof plan[k]==="string"&&plan[k].trim()) || plan.hook?.trim().split(/\s+/).length>10 || typeof plan.star!=="boolean") errors.push("Invalid exact Expert topic plan "+(i+1));
      planDays.add(plan.day);
    }
    if (brief?.editorialStatus === "topic-plan") {
      if(i<10 || brief.ru || brief.tg || brief.uz) errors.push("Unexpanded Expert plan must not masquerade as localized source "+(i+1));
      continue;
    }
    for (const locale of ["ru","tg"]) {
      const draft = brief?.[locale];
      if (!draft?.hook?.trim() || !draft?.body?.trim() || Boolean(draft.brandClosing?.trim()) !== brand || Object.hasOwn(draft ?? {}, "cta")) errors.push("Incomplete expert draft " + (i+1) + "/" + locale);
    }
  }
  return errors;
}


export function validateExpertVoiceChoice(profile, language) {
  const locale = readLanguages().languages[language]?.languageCode;
  if (!locale || profile?.schemaVersion !== 1 || profile.scope !== "expert" || profile.locale !== locale)
    return ["Invalid expert voice locale/scope: "+language];
  if (!["unselected","reference-received","selected-unverified","pending-owner-approval","approved"].includes(profile.status))
    return ["Expert voice cannot be approved by this foundation: "+language];
  if (!["pending-owner-approval","approved"].includes(profile.status) && (Object.hasOwn(profile,"approval") || Object.hasOwn(profile,"approvedAt") || Object.hasOwn(profile,"sampleAudio")))
    return ["No fabricated expert voice approval or production audio: "+language];
  if (profile.status === "unselected" && ["reference","voiceName","provider","ttsModel"].some(k=>Object.hasOwn(profile,k)))
    return ["Unselected expert profile contains a candidate: "+language];
  if (profile.status === "reference-received" && (!profile.reference?.trim() || !profile.ownerDecision?.trim()))
    return ["Expert reference requires an actual owner decision: "+language];
  if (profile.status === "selected-unverified" && ![profile.voiceName,profile.provider,profile.ttsModel,profile.ownerDecision].every(x=>typeof x==="string"&&x.trim()))
    return ["Expert candidate requires exact provider/model/voice and owner decision: "+language];
  if (["pending-owner-approval","approved"].includes(profile.status) && (!/^[a-f0-9]{64}$/.test(profile.configHash??"") || typeof profile.profileId!=="string" || profile.capabilityEvidence?.configHash!==profile.configHash || (profile.status==="approved" && (profile.approval?.approvedBy!=="owner" || profile.approval?.configHash!==profile.configHash || !/^[a-f0-9]{64}$/.test(profile.approval?.audioSha256??"") || !/^[a-f0-9]{64}$/.test(profile.approval?.captionsSha256??""))))) return ["Expert profile needs exact bound authorization evidence: "+language];
  return [];
}

export function expertVoicePreflight(profiles, languages) {
  const errors=languages.flatMap(l=>validateExpertVoiceChoice(profiles?.[l],l));
  if(errors.length) throw Error(errors.join("; "));
  const unselected=languages.filter(l=>profiles[l].status==="unselected");
  const references=languages.filter(l=>profiles[l].status==="reference-received");
  if(unselected.length) return {stage:"expert-voice-selection-required",missingLanguages:unselected,question:VOICE_QUESTION,nextAgentAction:"Ask the owner at video preparation for the missing language(s). Save their actual answer in the corresponding expert voice profile. A reference is not cloning authorization. Do not call TTS."};
  if(references.length) return {stage:"expert-voice-identification-required",missingLanguages:references,nextAgentAction:"Reuse the saved owner reference; identify the exact AI voice/provider/model. Ask only for a specific missing identity detail if it cannot be identified. No cloning or TTS."};
  if(languages.every(l=>profiles[l].status==="approved"))return {stage:"expert-voice-approved",nextAgentAction:"Reuse approved profiles; prepare the exact review if production is enabled. Reservation and exact publication approval remain mandatory."};
  if(languages.some(l=>profiles[l].status==="pending-owner-approval"))return {stage:"expert-audition-required",nextAgentAction:"Read existing exact sample with get_expert_voice_sample first. If missing, restore the kept take or complete only the explicitly authorized sample using the existing voice pipeline after the review gate is enabled. Never ask for the saved selection again."};
  return {stage:"expert-voice-capability-check-required",nextAgentAction:"Use the saved candidates; verify exact model, locale, transport and pronunciation support before a designated owner-approved audition. Do not ask for voice selection again."};
}

export function expertPreflight(calendar, policy, source, selector, languages, profiles, {records=[],now=new Date()}={}) {
  const errors = validateExpertFoundation(calendar, policy, source);
  if (errors.length) throw Error(errors.join("; "));
  if (!calendar.expertQueue) throw Error("Expert queue is not configured");
  if (!Array.isArray(languages) || !languages.length || languages.some(l => !configuredLanguages().includes(l))) throw Error("Invalid expert languages");
  const rows = calendar.expertQueue.items.map(row=>{
    if(languages.length!==1||!calendar.expertQueue.languageReservations?.length)return row;
    const scoped=reservationFor(calendar,row.id,languages[0]);
    if(scoped)return {...row,date:scoped.date,reservation:scoped.reservation};
    return row.status==="reserved"?{...row,date:null,status:"unassigned"}:row;
  });
  const automatic=selector==="today"||selector==="expert";
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai"}).format(now);
  const protectedIds=new Set(records.filter(r=>r.content?.type==="expert"&&(!r.content.language||languages.includes(r.content.language))&&["scheduled","processing","published","pending"].includes(r.status)).map(r=>r.content.id));
  const eligible=rows.filter(r=>!protectedIds.has(r.id)&&(!r.date||r.date>=today));
  const row=automatic?(eligible.filter(r=>r.status==="reserved").sort((a,b)=>a.date.localeCompare(b.date))[0]??eligible.find(r=>r.status==="queued")):DATE.test(selector)?rows.find(r=>r.date===selector):rows.find(r=>r.id===selector);
  if(row&&records.some(r=>r.content?.type==="expert"&&r.content.id===row.id&&languages.includes(r.content.language)&&["scheduled","processing","published","pending"].includes(r.status)))return {stage:"expert-publication-reconciliation-required",contentId:row.id,date:row.date,publishing:"nothing was published",nextAgentAction:"Read verified existing receipts; no new media or post for a protected language. Use explicit single-language selection only for an unposted locale."};
  if (!row) return {stage:"expert-slot-unassigned",selector,publishing:"nothing was published",nextAgentAction:"No expert video is registered for this selection. Do not select or replace a primary video."};
  const brief=source.items.find(b=>b.id===row.id);
  if(brief?.editorialStatus==="topic-plan")return {stage:"expert-authoring-required",contentId:row.id,date:row.date,languages,sourceUz:brief.sourceUz,independentPrimaryQueue:true,productionEnabled:policy.productionEnabled,publicationEnabled:policy.publicationEnabled,publishing:"nothing was published",nextAgentAction:"Expand this exact topic into verified RU/TJ briefs and normal localized episode sources with shared frame manifest before media preparation. Preserve original Uzbek plan metadata; verify actual facts and do not invent customer outcomes. The Expert no-CTA rule and presentation remain in force unless separately migrated."};
  return {...expertVoicePreflight(profiles,languages),contentId:row.id,date:row.date,languages,
    independentPrimaryQueue:true,
    productionEnabled:policy.productionEnabled,publicationEnabled:policy.publicationEnabled,publishing:"nothing was published"};
}

export async function readExpertPreflight(projectRoot, selector, languages,{now=new Date()}={}) {
  const read = async file => JSON.parse(await fs.readFile(path.join(projectRoot,"content",file),"utf8"));
  const calendar = await read("calendar.json");
  const formats = await read("creative-formats.json");
  if (!calendar.expertQueue || calendar.expertQueue.sourceFile !== "expert-videos-20261202.json") throw Error("Invalid expert source path");
  const config=await read("languages.json");
  const profiles=Object.fromEntries(await Promise.all(languages.map(async l=>[l,JSON.parse(await fs.readFile(expertVoiceProfilePath({voiceProfilePath:path.join(projectRoot,config.languages[l].contentRoot,"voice-profile.json")}),"utf8"))])));
  const records=await readExpertPublicationRecords(projectRoot);
  return expertPreflight(calendar, formats.expertPolicy, await read(calendar.expertQueue.sourceFile), selector, languages, profiles,{records,now});
}
export const isExpertRequest = value => value === "expert" || ID.test(value ?? "");

export async function readExpertPublicationRecords(projectRoot){
 const registry=JSON.parse(await fs.readFile(path.join(projectRoot,"content","feedback","publications.json"),"utf8"));
 if(registry.schemaVersion!==1||!Array.isArray(registry.records))throw Error("Invalid publication ledger; Expert preparation must fail closed");
 return registry.records;
}
export async function assertExpertMediaUnposted(projectRoot,id,language){
 if(!ID.test(id??""))return;
 const records=await readExpertPublicationRecords(projectRoot);
 if(records.some(r=>r.content?.type==="expert"&&r.content.id===id&&r.content.language===language&&["scheduled","processing","published","pending"].includes(r.status)))throw Error("Expert media has an existing provider receipt. Reconcile; never regenerate or rerender.");
}

/** Read-only M3 authoring preflight on the actual media-owning checkout.
 * Existing local copies (even an unfinished draft), art, voice, or a reserved
 * sample protect both locales because TJ binds the canonical RU source hash.
 * Never equate a clean CI/remote checkout with the owner's local media state.
 * No draft seeding, file mutation, TTS, or publication authorization. */
export async function inspectExpertEditorialEligibility(projectRoot,selector){
 const read=async file=>JSON.parse(await fs.readFile(path.join(projectRoot,file),"utf8"));
 const calendar=await read("content/calendar.json");
 const policy=(await read("content/creative-formats.json")).expertPolicy;
 if(calendar.expertQueue?.sourceFile!=="expert-videos-20261202.json")throw Error("Invalid Expert source path");
 const source=await read("content/"+calendar.expertQueue.sourceFile);
 const errors=validateExpertFoundation(calendar,policy,source);
 if(errors.length)throw Error(errors.join("; "));
 const originals=calendar.expertQueue.items.slice(0,10);
 const rows=selector==="expert"?originals:originals.filter(row=>row.id===selector);
 if(!rows.length)throw Error("Editorial expansion check requires expert or exact original-ten Expert ID");
 const languages=readLanguages(projectRoot);
 const expertLocales=Object.keys(languages.languages);
 const defaultLocales=new Set(languages.defaultProductionLanguages);
 const localeRoots=Object.fromEntries(expertLocales.map(language=>{
   const relative=languages.languages[language]?.contentRoot;
   const content=path.resolve(projectRoot,"content"),target=path.resolve(projectRoot,relative??"");
   if(language==="ru"?target!==content:!target.startsWith(path.join(content,"locales")+path.sep))
     throw Error("Invalid Expert locale content root");
   return [language,path.relative(projectRoot,target)];
 }));
 const profiles={};
 for(const language of expertLocales){
   try{
     profiles[language]=await read(path.join(localeRoots[language],"expert-voice-profile.json"));
   }catch(error){
     if(error.code==="ENOENT"&&!defaultLocales.has(language))continue;
     throw error;
   }
   const errors=validateExpertVoiceChoice(profiles[language],language);
   if(errors.length)throw Error(errors.join("; "));
 }
 const results=[];
 for(const row of rows){
   const id=row.id,reasons=[];
   const brief=source.items.find(b=>b.id===id);
   if(row.status!=="queued"||row.date!==null||row.reservation)reasons.push("Existing Expert reservation");
   const ru=await read(path.join(localeRoots.ru,"episodes",id+".json"));
   const localizedSources=[["ru",ru]];
   for(const language of expertLocales){
     if(language==="ru")continue;
     try{localizedSources.push([language,await read(path.join(localeRoots[language],"episodes",id+".json"))]);}
     catch(error){if(error.code!=="ENOENT"||defaultLocales.has(language))throw error;}
   }
   for(const [language,episode] of localizedSources){
     assertExpertSource(episode,row,brief,language,ru);
     assertExpertEditorialReady(episode);
     if(episode.publishingStatus!=="draft"||episode.audioSrc||episode.audioSha256||episode.voiceTextHash||episode.captions?.length)
       reasons.push(language+": protected source media/status");
     if(profiles[language]?.sampleEpisodeId===id)reasons.push(language+": designated Expert voice sample");
     const reviewRoot=path.join(projectRoot,"review",id,...(language==="ru"?[]:[language]));
     try{assertUnpostedComparison({root:projectRoot,reviewRoot,id,language});}
     catch(error){reasons.push(language+": "+error.message);}
   }
   const protectedPaths=["review/"+id,"public/generated/"+id,"public/lesson-art/"+id,
     "review/sound-design-tests/"+id,"review/motion-kit-tests/"+id,
     ...expertLocales.filter(l=>l!=="ru").map(l=>"public/generated/"+l+"/"+id)];
   for(const relative of protectedPaths){
     try{await fs.lstat(path.join(projectRoot,relative));reasons.push("Existing local artifact path: "+relative);}
     catch(error){if(error.code!=="ENOENT")throw error;}
   }
   const comparisonDir=path.join(projectRoot,"review",".professional-motion-v2");
   try{if((await fs.readdir(comparisonDir)).some(name=>expertLocales.some(l=>name.startsWith(id+"-"+l+"-"))))
     reasons.push("Existing isolated motion comparison");}
   catch(error){if(error.code!=="ENOENT")throw error;}
   const manifest=await read("content/lesson-art/"+id+".json");
   const paths=episode=>episode.scenes.flatMap(scene=>scene.expertShots.map(shot=>shot.assetPath));
   const authored=paths(ru),expected=manifest.assets?.map(asset=>"lesson-art/"+id+"/"+asset.name+".jpg")??[];
   if(manifest.episodeId!==id||localizedSources.some(([,ep])=>JSON.stringify(authored)!==JSON.stringify(paths(ep)))||
      new Set(authored).size!==authored.length||expected.length!==authored.length||
      authored.some(asset=>!expected.includes(asset)))throw Error("Expert shared art manifest mismatch: "+id);
   results.push({id,status:reasons.length?"blocked":"no-local-protection-found",reasons,
     sourceHashes:{...Object.fromEntries(localizedSources.map(([language,ep])=>[language,sourceHash(ep)])),manifest:sourceHash(manifest),brief:sourceHash(brief)}});
 }
 return {mode:"READ_ONLY_EDITORIAL_PREFLIGHT",scope:"Only the actual checked-out filesystem; an empty CI/cloud checkout is NOT the owner's media state",
   requiresMediaOwningCheckout:true,requiresFreshCheckImmediatelyBeforeEditing:true,
   requiresIndependentEditorialReviewAfterAnyEdit:true,results,
   modified:false,productionAuthorized:false,publishingAuthorized:false};
}
