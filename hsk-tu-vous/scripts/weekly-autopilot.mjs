import {assertActive} from "./ai-operations.mjs";
import {assertPublicationRunning} from "./publication-control.mjs";
import {professionalCoverage} from "./professional-coverage.mjs";
/**
 * Weekly autopilot helper (owner rule 2026-11-17; policy content/weekly-autopilot.json,
 * runbook content/WORKFLOW.md#weekly-autopilot). Deterministic parts only; the
 * Hafta Rejachisi agent (scheduled task hsk-hafta-rejachisi) does the creative work, QA and fixes.
 *
 *   node scripts/weekly-autopilot.mjs plan [--week-start YYYY-MM-DD] [--json]
 *        next Monday..Sunday: content, experiment arm, source readiness, review stage,
 *        publish targets and default times, what is already scheduled
 *   node scripts/weekly-autopilot.mjs post-json <date> <language> <platform> <out.json>
 *        the exact post JSON (caption from the package's post.md, settings, time)
 *        for scripts/codex-local-video-publish.mjs under the standing approval
 */
import fs from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import { assertCoverBytes } from "./zernio-publication-core.mjs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { addCalendarDays, calendarWeekday, contentTypeOf } from "./content-schedule.mjs";
import { inspectDraftReadiness } from "./self-improvement-check.mjs";
import { assignmentFor, readExperimentsIfPresent } from "./experiments.mjs";
import { readDiscoveryWeek } from "./viral-plan.mjs";
import {checkReservationUpdate,planExpertSlots,reserveExpertSlot,reserveAdditionalLanguage,firstBookedTime,languageGaps} from "./expert-schedule.mjs";
import {assertExpertDuplicateSchedule} from "./expert-publication.mjs";
import {inspectExpertWeeklyReadiness,splitExpertLanguages} from "./today-formats.mjs";
import {seriesPartWithoutCta} from "./cta-endings.mjs";
import {sharedPrivateMessageProductionEnabled} from "./platform-cta.mjs";
import {liveEventActive} from "./live-event-plan.mjs";
import {isWhisperSttAvailable, shouldUseWhisperStt} from "./whisper-stt.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const tryJson = (file) => { try { return readJson(file); } catch { return null; } };

/** UTC offset in minutes of a time zone at an instant. */
function offsetMinutes(timeZone, instant) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(instant).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - instant.getTime()) / 60000);
}

/** "<date> <localTime> in <zone>" as an ISO string in the calendar zone (Asia/Shanghai, +08:00). */
export function scheduledFor(date, { localTime, timezone }, calendarZone = "Asia/Shanghai") {
  const [h, m] = localTime.split(":").map(Number);
  const guess = new Date(`${date}T${localTime}:00Z`);
  const utc = new Date(Date.UTC(...date.split("-").map((v, i) => (i === 1 ? +v - 1 : +v)), h, m) - offsetMinutes(timezone, guess) * 60000);
  const off = offsetMinutes(calendarZone, utc);
  const local = new Date(utc.getTime() + off * 60000);
  const pad = (n) => String(n).padStart(2, "0");
  const sign = off >= 0 ? "+" : "-";
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:00` +
    `${sign}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}

function formatAgnosticTime({ calendar, ledger, item, date, autopilot, language, platform, accountId }) {
 const preferred=scheduledFor(date,autopilot.publishTimes.default[language]);
 return accountId?firstBookedTime({calendar,records:ledger,platform,accountId,contentId:item.id,preferred}):preferred;
}

export function nextWeekStart(today) {
  let date = addCalendarDays(today, 1);
  while (calendarWeekday(date) !== "MO") date = addCalendarDays(date, 1);
  return date;
}

function usesSharedPrivateMessage(root,item,language,platform){
  if(!["instagram","facebook"].includes(platform)||contentTypeOf(item)!=="lesson")return false;
  const languagesConfig=tryJson(path.join(root,"content","languages.json"))??readJson(path.join(ROOT,"content","languages.json"));
  const spec=languagesConfig.languages?.[language];
  if(!spec)throw Error("Invalid weekly lesson locale");
  // A missing or unreadable canonical CTA lab is a blocker, never permission
  // to fall back to the historical profile-link package.
  const lab=readJson(path.join(root,spec.contentRoot,"cta-lab.json"));
  if(!lab?.platformVariants?.instagram||!lab?.platformVariants?.facebook)
    throw Error("Missing canonical weekly CTA variants");
  return sharedPrivateMessageProductionEnabled(lab,{languageCode:spec.languageCode,date:item.date,contentIdentity:{type:contentTypeOf(item)}});
}
function standingApprovalEnabled(policy){
  return policy?.enabled===true&&policy.approval?.standingOwnerApproval===true;

}
/** Resolve the existing shared export registry, not a second media system.
 * Only the canonical common MP4 is eligible. Local dispatch independently
 * revalidates the full review and exact archived approval. */
function sharedWeeklyPackage(root,id,language,platform){
  const base=packageDir(root,id,language,"instagram"),status=readJson(path.join(base,"status.json"));
  const packages=status.platformPackages,ig=packages?.instagram,fb=packages?.facebook;
  const sha=f=>createHash("sha256").update(fs.readFileSync(f)).digest("hex");
  const media=path.join(base,"instagram");
  const video=path.join(media,"video.mp4"),captions=path.join(media,"captions.srt"),cover=path.join(media,"cover.jpg");
  if(status.sharedPrivateMessageProduction!==true||
     !["rendered-pending-owner-approval","owner-approved-for-zernio-publishing","zernio-publication-partial","zernio-scheduled","zernio-published","zernio-publication-processing"].includes(status.stage)||
     !ig||!fb||ig.sharedMediaOwner!=="instagram"||fb.sharedMediaOwner!=="instagram"||
     ig.ctaExperimentId===fb.ctaExperimentId||
     !["videoSha256","coverSha256","captionsSha256"].every(k=>/^[a-f0-9]{64}$/.test(ig[k]??"")&&ig[k]===fb[k])||
     sha(video)!==ig.videoSha256||sha(captions)!==ig.captionsSha256||sha(cover)!==ig.coverSha256)
    throw Error("Current common Instagram/Facebook preview is required; never fall back to the old profile-link video");
  for(const p of ["instagram","facebook"]){
    const row=packages[p],folder=path.join(base,p);
    const post=path.join(folder,"post.md"),episode=path.join(folder,p==="instagram"?"production-episode.json":"episode.json");
    const route=readJson(path.join(root,"content","publication-destinations.json")).videoDestinations?.[language]?.platforms?.[p];
    if(row.platform!==p||row.accountId!==route?.verifiedAccountId||
       row.baseContentHash!==status.contentHash||sha(post)!==row.postSha256)
      throw Error("Shared destination preview or exact account changed: "+p);
    const value=readJson(episode);
    if(value.id!==id||value.contentIdentity?.language!==language||value.ctaPlatform!==p||
       value.ctaSharedPrivateMessage!==true||value.ctaReviewOnly===true||value.ctaExperiment?.id!==row.ctaExperimentId)
      throw Error("Shared destination episode metadata changed: "+p);
  }
  const folder=path.join(base,platform);
  return {folder,episode:path.join(folder,platform==="instagram"?"production-episode.json":"episode.json"),post:path.join(folder,"post.md")};
}
/** Package folder of a language/platform: review/<id>[/<lang>] for lessons,
 * review/promos/<id>/<lang> for advertisements (promo-production.mjs layout). */
export function packageDir(root, id, language, platform) {
  const platformPart = platform === "instagram" ? [] : [platform];
  const promo = path.join(root, "review", "promos", id);
  if (fs.existsSync(promo)) return path.join(promo, language, ...platformPart);
  return path.join(root, "review", id, ...(language === "ru" ? [] : [language]), ...platformPart);
}

// The registered package hash, not a newly calculated hash alone, is the review identity.
export function reviewedCoverIdentity(root,id,language,platform) {
  const base=packageDir(root,id,language,"instagram");
  const dir=packageDir(root,id,language,platform);
  const status=readJson(path.join(base,"status.json"));
  const registered=status.platformPackages?.[platform];
  if(registered?.platform!==platform || !/^[a-f0-9]{64}$/.test(registered.coverSha256??""))
    throw Error("Missing registered review cover for "+language+"/"+platform);
  const cover=fs.readFileSync(registered.sharedMediaOwner==="instagram"?path.join(base,"instagram","cover.jpg"):path.join(dir,"cover.jpg"));
  return assertCoverBytes(cover,{coverSha256:registered.coverSha256,coverBytes:cover.length});
}
/** Read-only delayed duplicate proposals in the existing weekly plan.
 * Existing owner approval/dispatch gates still apply; no new scheduler. */
export function expertDuplicateProposals({records,config,now=Date.now()}){
 const out=[];
 if(!Array.isArray(records)||config?.language!=="ru"||config.contentType!=="expert"||config.scheduleMode==="independent")return out;
 for(const primary of records){
   const spec=config.platforms?.[primary.platform];
   if(!spec||primary.content?.type!=="expert"||primary.content.language!=="ru"||primary.status!=="published"||
      primary.accountId===spec.verifiedAccountId||!Number.isFinite(Date.parse(primary.publishedAt)))continue;
   const anchor=Date.parse(primary.publishedAt);
   const preferred=anchor+30*3600000;
   const time=Math.max(preferred,Math.ceil((now+21*60000)/60000)*60000);
   if(time>anchor+36*3600000)continue;
   const scheduledFor=new Date(time+8*3600000).toISOString().slice(0,19)+"+08:00";
   try{
     const evidence=assertExpertDuplicateSchedule({episodeId:primary.content.id,language:"ru",platform:primary.platform,
       accountId:spec.verifiedAccountId,contentVersionId:primary.contentVersionId,contentHash:primary.contentHash,
       videoSha256:primary.videoSha256,scheduledFor,mode:"scheduled",records,now});
     out.push({contentId:primary.content.id,contentVersionId:primary.contentVersionId,videoSha256:primary.videoSha256,
       language:"ru",platform:primary.platform,account:spec.account,accountId:spec.verifiedAccountId,...evidence,
       stage:spec.zernioPublishingAuthorized===true?"exact-preview-required":"credential-verification-blocked",publicationAuthorized:false});
   }catch{/* No verified or already-accounted source: never manufacture a proposal. */}
 }
 return out;
}

export function weekPlan({ root = ROOT, weekStart, now=new Date() }) {
  const calendar = readJson(path.join(root, "content", "calendar.json"));
  const autopilot = readJson(path.join(root, "content", "weekly-autopilot.json"));
  const routeConfig = readJson(path.join(root, "content", "publication-destinations.json"));
  const destinations = routeConfig.videoDestinations;
  const languagesConfig = readJson(path.join(root, "content", "languages.json"));
  const configuredWeekly = Array.isArray(autopilot.run?.languages) && autopilot.run.languages.length
    ? autopilot.run.languages
    : (languagesConfig.defaultProductionLanguages ?? ["ru"]);
  const languages = configuredWeekly.filter((language) => Boolean(languagesConfig.languages?.[language]));
  const registry=readJson(path.join(root,"content","feedback","publications.json"));
  if(registry.schemaVersion!==1||!Array.isArray(registry.records))throw Error("Invalid weekly publication ledger; reconcile before planning");
  const ledger=registry.records;
  const experiments = readExperimentsIfPresent(root);
  const visualSystem = tryJson(path.join(root, "content", "visual-system.json"));
  const livePolicy = visualSystem?.liveEventMotion?.enabled ? visualSystem.liveEventMotion : null;
  const ruCtaLab = tryJson(path.join(root, "content", "cta-lab.json"));
  const whisperAvailable = isWhisperSttAvailable();
  const dates = Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i));
  const days = dates.map((date) => {
    const items = calendar.items.filter((item) => item.date === date);
    if (!items.length) return { date, weekday: calendarWeekday(date), missing: true,
      expected: (calendar.weeklySchedule?.days ?? []).find((day) => day.weekday === calendarWeekday(date)) ?? null };
    return { date, weekday: calendarWeekday(date), items: items.map((item) => {
      const readiness = inspectDraftReadiness(root, item);
      const arm = experiments ? assignmentFor(experiments, item) : null;
      const liveActive = Boolean(livePolicy && liveEventActive({ ...item, kind: contentTypeOf(item) }, livePolicy));
      const noCta = Boolean(ruCtaLab && seriesPartWithoutCta(ruCtaLab, { contentType: contentTypeOf(item), date }));
      return { id: item.id, type: contentTypeOf(item), series: item.series ?? null, experiment: arm,
        liveEventActive: liveActive, ...(noCta ? { noCta: true } : {}),
        sourceReady: readiness.ready, sourceReason: readiness.reason ?? null,
        languages: Object.fromEntries(languages.map((language) => {
          const liveTrack = liveActive ? tryJson(path.join(root, "content", "live-events", `${item.id}.${language}.json`)) : null;
          const targets = Object.entries(destinations[language]?.platforms ?? {}).map(([platform, spec]) => {
            const dir = packageDir(root, item.id, language, platform);
            const scheduled = ledger.find((r) => r.content?.id === item.id && r.content?.language === language && r.platform === platform && r.accountId===spec.verifiedAccountId);
            let coverReady=false,coverBlocker=null;
            try {reviewedCoverIdentity(root,item.id,language,platform);coverReady=true;} catch(error) {coverBlocker=error.message;}
            const sharedActive=usesSharedPrivateMessage(root,item,language,platform);
            const base=packageDir(root,item.id,language,"instagram"),rootStatus=tryJson(path.join(base,"status.json"));
            const sharedReady=rootStatus?.platformPackages?.[platform]?.sharedMediaOwner==="instagram";
            return { platform, account: spec.account, auto: standingApprovalEnabled(autopilot)&&spec.ownerAuthorized===true&&spec.zernioPublishingAuthorized === true && spec.weeklyStandingApproval!==false,
              ...(sharedActive?{requiresSharedExactApprovalArchive:true}:{}),
              stage: sharedActive?(sharedReady?rootStatus.stage:"shared-preview-required"):(tryJson(path.join(dir,"status.json"))?.stage??null),
              video: sharedActive?(sharedReady&&fs.existsSync(path.join(base,"instagram","video.mp4"))):fs.existsSync(path.join(dir,"video.mp4")),
              scheduledFor: formatAgnosticTime({calendar,ledger,item,date,autopilot,language,platform,accountId:spec.verifiedAccountId}),
              coverReady, coverBlocker, coverSha256:scheduled?.coverSha256??null, coverDelivery:scheduled?.coverDelivery??null,
              zernioPostId: scheduled?.zernioPostId ?? null };
          });
          const langCode = languagesConfig.languages?.[language]?.languageCode;
          return [language, {
            stage: tryJson(path.join(root, "review", item.id, "languages-status.json"))?.variants?.[language]?.stage ?? null,
            stt: shouldUseWhisperStt({ locale: langCode }) ? "whisper" : "gemini",
            ...(liveActive ? { liveEvents: { active: true, trackAuthored: Boolean(liveTrack), coverAuthored: Boolean(liveTrack?.cover?.title) } } : {}),
            targets,
          }];
        })) };
    }) };
  });
  const discoveryWeek=readDiscoveryWeek({projectRoot:root,calendar,today:addCalendarDays(weekStart,-1),now});
  const activeExpertLanguages=splitExpertLanguages(root,languages).active;
  const expert=calendar.expertQueue&&activeExpertLanguages.length?planExpertSlots({calendar,policy:readJson(path.join(root,"content","creative-formats.json")).expertPolicy,autopilot,destinations,languages:activeExpertLanguages,dates,ledger,schedule:scheduledFor,now:now.valueOf()}):null;
  const fourthFormat=calendar.expertQueue?inspectExpertWeeklyReadiness({root,calendar,autopilot}):null;
  const additionalExpert=calendar.expertQueue?activeExpertLanguages.flatMap(language=>languageGaps({
    calendar,language,dates,autopilot,policy:readJson(path.join(root,"content","creative-formats.json")).expertPolicy,
    destinations,ledger,now:now.valueOf(),
  })):[];
  const sttSummary = Object.fromEntries(languages.map((language) => [
    language,
    shouldUseWhisperStt({ locale: languagesConfig.languages?.[language]?.languageCode }) ? "whisper" : "gemini",
  ]));
  return { weekStart, additionalExpert, weekEnd: dates[6], independentLanguages: true, stt: { ru: whisperAvailable ? "whisper" : "gemini", tg: whisperAvailable ? "whisper" : "gemini", ...sttSummary }, days, ...(discoveryWeek?{discoveryWeek}:{}), ...(expert?{expert}:{} ), ...(fourthFormat?{fourthFormat}:{} ),
    professionalCoverage:professionalCoverage({config:routeConfig.expertDuplicateDestinations,records:ledger,start:weekStart,now:now.valueOf()}),
    expertDuplicates:expertDuplicateProposals({records:ledger,config:routeConfig.expertDuplicateDestinations,now:now.valueOf()}) };
}

/** The exact post JSON for the local Zernio publisher (caption = post.md up to its metadata footer). */
export function postJson({ root = ROOT, date, language, platform }) {
  // Canonical route flags are authoritative; no hardcoded new-account denial.
  const destinations=readJson(path.join(root,"content","publication-destinations.json")).videoDestinations;
  const spec=destinations?.[language]?.platforms?.[platform];
  if(!spec?.ownerAuthorized||spec.zernioPublishingAuthorized!==true||spec.weeklyStandingApproval===false)
    throw Error("Destination is not covered by weekly standing approval; exact owner preview required");
  const calendar = readJson(path.join(root, "content", "calendar.json"));
  const autopilot = readJson(path.join(root, "content", "weekly-autopilot.json"));
  if(!standingApprovalEnabled(autopilot))throw Error("Existing weekly standing approval is disabled");
  const item = calendar.items.find((entry) => entry.date === date);
  if (!item) throw Error(`no calendar item on ${date}`);
  const shared=usesSharedPrivateMessage(root,item,language,platform);
  const dir = packageDir(root, item.id, language, platform);
  const files=shared?sharedWeeklyPackage(root,item.id,language,platform):{post:path.join(dir,"post.md"),episode:path.join(dir,"episode.json")};
  const text = fs.readFileSync(files.post, "utf8");
  const footer = /\n\n(?:Тема|Мавзӯъ|Mavzu):/u.exec(text);
  const content = (footer ? text.slice(0, footer.index) : text).trim();
  const episode = readJson(files.episode);
  const settings = platform === "instagram" ? { shareToFeed: true, isAiGenerated: true }
    : platform === "youtube" ? { title: String(episode.title ?? item.topic ?? item.id).slice(0, 100), visibility: "public", madeForKids: false, containsSyntheticMedia: true }
      : platform === "tiktok" ? { tiktokSettings: { privacy_level: "PUBLIC_TO_EVERYONE", allow_comment: true, allow_duet: false, allow_stitch: false,
          content_preview_confirmed: true, express_consent_given: true, video_made_with_ai: true, commercialContentType: "none" } }
        : {};
  const coverIdentity = reviewedCoverIdentity(root,item.id,language,platform);
  const ledger=tryJson(path.join(root,"content","feedback","publications.json"))?.records??[];
  return { content, ...settings, ...coverIdentity, scheduledFor: formatAgnosticTime({calendar,ledger,item,date,autopilot,language,platform,accountId:spec.verifiedAccountId}) };
}

/** Build the exact two-target intent for the EXISTING content:approve
 * command. Read-only. The weekly agent invokes approval only after every
 * standing QA gate has actually passed, never merely from this proposal. */
export function sharedWeeklyApprovalIntent({root=ROOT,date,language,now=Date.now()}){
  const autopilot=readJson(path.join(root,"content","weekly-autopilot.json"));
  if(!standingApprovalEnabled(autopilot))
    throw Error("Existing weekly standing approval is disabled");
  const calendar=readJson(path.join(root,"content","calendar.json"));
  const item=calendar.items.find(x=>x.date===date);
  if(!item||!usesSharedPrivateMessage(root,item,language,"instagram"))
    throw Error("No active shared lesson on this calendar date");
  const routes=readJson(path.join(root,"content","publication-destinations.json")).videoDestinations?.[language]?.platforms;
  const platforms=["instagram","facebook"].map(platform=>{
    const post=postJson({root,date,language,platform}),route=routes[platform];
    if(Date.parse(post.scheduledFor)<=now+20*60000)throw Error("Weekly shared exact preview requires 20+ minutes before dispatch");
    return {platform,accountId:route.verifiedAccountId,accountName:route.account,caption:post.content,scheduledFor:post.scheduledFor,
      ...(platform==="instagram"?{instagramSettings:{shareToFeed:post.shareToFeed,isAiGenerated:post.isAiGenerated}}:{})};
  });
  return {episodeId:item.id,language,publicationIntent:{mode:"scheduled",timezone:"Asia/Shanghai",platforms},publicationAuthorized:false,
    nextAction:"After actual weekly QA and exact account readback, record this intent with existing content:approve; then use existing post-json and local publisher. This proposal does not approve or post."};
}

/** Whether the owner-approved OpenRouter voice fallback is configured (names only; values are never read out). */
export function voiceFallbackReady(root = ROOT, env = process.env) {
  let file = "";
  try { file = fs.readFileSync(path.join(root, ".env.local"), "utf8"); } catch { /* no local env file */ }
  const has = (name, pattern) => pattern.test(String(env[name] ?? "")) ||
    new RegExp(`^\\s*${name}\\s*=\\s*${pattern.source}`, "m").test(file);
  return { fallbackEnabled: has("HSK_AI_OPENROUTER_FALLBACK_ENABLED", /true/), openRouterKey: has("OPENROUTER_API_KEY", /\S+/) };
}

// Deliberately narrow: a passing path check is NOT semantic authorization or CI proof.
// The owner must approve scope expansion; protected production paths fail closed.
const repairSources = new Set([
  "hsk-tu-vous/scripts/render-sfx-step.mjs",
  "hsk-tu-vous/scripts/cue-frame-review.mjs",
  "hsk-tu-vous/scripts/voice-checkpoint.mjs",
]);
const repairEvidence = new Set([
  "hsk-tu-vous/docs/audits/WORK_CONTEXT.md",
  "hsk-tu-vous/docs/audits/CURRENT_TASKS.md",
]);
export function validateRepairDiff(entries) {
  const errors = [];
  if (!Array.isArray(entries) || !entries.length) return ["No repair diff"];
  const files = new Map();
  for (const {status, file} of entries) {
    if (files.has(file)) errors.push("Duplicate path: " + file);
    files.set(file, status);
    const isTest = file.endsWith(".test.mjs") && repairSources.has(file.replace(/\.test\.mjs$/, ".mjs"));
    const allowed = (status === "M" && (repairSources.has(file) || repairEvidence.has(file))) ||
      (isTest && (status === "A" || status === "M"));
    if (!allowed) errors.push("Owner approval required: " + status + " " + file);
  }
  const sources = [...repairSources].filter(file => files.has(file));
  if (!sources.length) errors.push("No authorized technical source repair");
  for (const source of sources) {
    const test = source.replace(/\.mjs$/, ".test.mjs");
    if (!["A","M"].includes(files.get(test))) errors.push("Missing targeted regression: " + test);
  }
  if (files.get("hsk-tu-vous/docs/audits/WORK_CONTEXT.md") !== "M") errors.push("Missing shared experience evidence update");
  return errors;
}

export function checkRepairBranch(root = ROOT) {
  const git = (...args) => execFileSync("git", ["-C", root, ...args], {encoding:"utf8", stdio:["ignore","pipe","pipe"]});
  const branch = git("branch", "--show-current").trim();
  if (!branch || branch === "main") throw Error("Use a separate repair branch");
  if (git("status", "--porcelain", "--untracked-files=all").trim()) throw Error("Repair candidate must be clean and committed");
  git("fetch", "origin", "refs/heads/main:refs/remotes/origin/main");
  try { git("merge-base", "--is-ancestor", "origin/main", "HEAD"); }
  catch { throw Error("Repair branch does not contain current origin/main"); }
  const fields = git("diff", "--no-relative", "--no-renames", "--name-status", "-z", "origin/main...HEAD").split("\0");
  if (fields.pop() !== "" || fields.length % 2 !== 0) throw Error("Unexpected git diff format");
  const entries = [];
  for (let i=0;i<fields.length;i+=2) entries.push({status:fields[i],file:fields[i+1]});
  const errors = validateRepairDiff(entries);
  if (errors.length) throw Error(errors.join("\n"));
  return {head:git("rev-parse","HEAD").trim(),base:git("rev-parse","origin/main").trim(),entries};
}

function printPlan(plan) {
  console.log(`Week ${plan.weekStart} … ${plan.weekEnd} (RU/TG independent)`);
  console.log(`STT: RU=${plan.stt?.ru ?? "gemini"}, TG=${plan.stt?.tg ?? "gemini"}`);
  const fallback = voiceFallbackReady();
  console.log(fallback.fallbackEnabled && fallback.openRouterKey
    ? "Voice: Gemini first (TG / uncached CTA), OpenRouter fallback on quota (429) is configured."
    : "WARNING: OpenRouter voice fallback is NOT configured (HSK_AI_OPENROUTER_FALLBACK_ENABLED=true + OPENROUTER_API_KEY) — a Gemini quota stop will wait for the reset.");
  const coverage=plan.professionalCoverage;
  if(coverage){console.log(`Professional RU Shanghai: ${coverage.covered}/${coverage.required} verified bookings`);for(const gap of coverage.gaps)console.log(`WARNING: Professional gap ${gap.scheduledFor} ${gap.slot} ${gap.platform}: ${gap.reason}; resolve before buffer expires`);}
  for(const row of plan.expertDuplicates??[])console.log("Expert secondary "+row.platform+" "+row.contentId+" "+row.scheduledFor+" ("+row.delayHours+"h; "+row.stage+")");
  for(const row of plan.expert?.proposals??[])console.log("Expert proposal only (not authorized): "+row.date+" "+(row.contentId??row.stage));
  if(plan.fourthFormat){const f=plan.fourthFormat;console.log(`Fourth format (expert, ${f.approvalMode}): ${f.nextItemId??"none"} | RU ${f.ru.voiceStatus}/${f.ru.reviewStage??"unprepared"} live=${f.ru.liveEventAuthored?"✓":"missing"} cover=${f.ru.coverAuthored?"✓":"missing"} | TJ ${f.tg.paused?"paused":f.tg.voiceStatus}`);}
  for(const slot of plan.discoveryWeek?.slots??[])if(slot.contentType==='lesson')console.log('Discovery ('+plan.discoveryWeek.mode+') '+slot.date+': '+slot.action+' '+(slot.discoveryFormatId??''));
  for (const day of plan.days) {
    if (day.missing) { console.log(`${day.date} ${day.weekday}: NO calendar item (expected ${day.expected?.contentType ?? "?"}) — author it first`); continue; }
    for (const item of day.items) {
      console.log(`${day.date} ${day.weekday}: ${item.id} [${item.type}${item.liveEventActive ? " live-event" : ""}${item.noCta ? " no-cta" : ""}${item.experiment ? ` ${item.experiment.experimentId}/${item.experiment.arm}` : ""}] source ${item.sourceReady ? "ready" : `NOT ready (${item.sourceReason})`}`);
      for (const [language, info] of Object.entries(item.languages)) {
        const liveLabel = info.liveEvents?.active ? (info.liveEvents.trackAuthored && info.liveEvents.coverAuthored ? " live+cover✓" : " live/cover-MISSING") : "";
        console.log(`   ${language} stage=${info.stage ?? "—"}${liveLabel}: ` + info.targets.map((t) => `${t.platform}${t.auto ? "" : "(manual)"}${t.zernioPostId ? "✓" : t.video ? (t.coverReady ? "▶" : "[cover-blocked]") : ""}@${t.scheduledFor.slice(11, 16)}`).join(" "));
      }
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [command, ...args] = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  try {
    if (command === "plan") {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());
      const plan = weekPlan({ weekStart: opt("--week-start") ?? nextWeekStart(today) });
      if (args.includes("--json")) console.log(JSON.stringify(plan, null, 2)); else printPlan(plan);
    } else if(command==="professional-coverage"){
      const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai"}).format(new Date());
      const start=opt("--start")??new Date(Date.parse(today+"T00:00:00Z")+86400000).toISOString().slice(0,10);
      const routes=readJson(path.join(ROOT,"content","publication-destinations.json"));
      const ledger=readJson(path.join(ROOT,"content","feedback","publications.json"));
      const result=professionalCoverage({config:routes.expertDuplicateDestinations,records:ledger.records,start});
      console.log(JSON.stringify(result,null,2));
      if(result.gaps.length)process.exitCode=1;
    } else if (command === "repair-check") {
      const result = checkRepairBranch();
      console.log(JSON.stringify(result,null,2));
      console.log("Path scope only; full diff review and mandatory CI on exact PR HEAD still required.");
    } else if(command==="expert-duplicates"){
      // Reuse the same deterministic plan after each verified primary receipt,
      // not only on Sunday. No posting or reservation from this command.
      const routes=readJson(path.join(ROOT,"content","publication-destinations.json"));
      const ledger=readJson(path.join(ROOT,"content","feedback","publications.json"));
      console.log(JSON.stringify({publicationAuthorized:false,proposals:expertDuplicateProposals({records:ledger.records,config:routes.expertDuplicateDestinations})},null,2));
    } else if(command==="expert-reservation"){
      const [id,date,evidenceFile,language]=args;
      if(!id||!date||!evidenceFile)throw Error("expert-reservation <id> <date> <verified-evidence.json> [additional-language]");
      const read=file=>readJson(path.join(ROOT,"content",file));
      const evidence=readJson(path.resolve(evidenceFile));
      const calendar=read("calendar.json");
      const policy=read("creative-formats.json").expertPolicy;
      const supported=language?[language]:read("languages.json").defaultProductionLanguages;
      const languages=policy.calendarPriority==="first-booked"?splitExpertLanguages(ROOT,supported).active:supported;
      if(!languages.length)throw Error("No active Expert language");
      assertPublicationRunning(ROOT);
      for(const lang of languages)assertActive(ROOT,lang);
      const reserve=language?reserveAdditionalLanguage:reserveExpertSlot;
      const proposed=reserve({calendar,policy,autopilot:read("weekly-autopilot.json"),destinations:read("publication-destinations.json").videoDestinations,languages,dates:[date],ledger:read("feedback/publications.json").records,schedule:scheduledFor},{language,id,date,evidence,ownerWording:evidence.ownerWording});
      checkReservationUpdate(read("calendar.json"),proposed);
      console.log(JSON.stringify(proposed,null,2)); // proposed canonical update only; no writes or provider calls
    } else if(command==="shared-approval-intent"){
      const [date,language]=args;
      console.log(JSON.stringify(sharedWeeklyApprovalIntent({date,language}),null,2));
    } else if (command === "post-json") {
      const [date, language, platform, out] = args;
      const body = postJson({ date, language, platform });
      fs.writeFileSync(out, JSON.stringify(body, null, 1));
      console.log(`${out}: ${language}/${platform} ${body.scheduledFor}`);
    } else throw Error("usage: plan [--week-start YYYY-MM-DD] [--json] | professional-coverage [--start YYYY-MM-DD] | repair-check | expert-duplicates | expert-reservation <id> <date> <verified-evidence.json> [additional-language] | shared-approval-intent <date> <language> | post-json <date> <language> <platform> <out.json>");
  } catch (error) { console.error(`AUTOPILOT: ${error.message}`); process.exitCode = 1; }
}
