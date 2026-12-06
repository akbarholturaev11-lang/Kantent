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
import { assertCoverBytes } from "./zernio-publication-core.mjs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { addCalendarDays, calendarWeekday, contentTypeOf } from "./content-schedule.mjs";
import { inspectDraftReadiness } from "./self-improvement-check.mjs";
import { assignmentFor, readExperimentsIfPresent } from "./experiments.mjs";
import { readDiscoveryWeek } from "./viral-plan.mjs";
import {planExpertSlots,reserveExpertSlot} from "./expert-schedule.mjs";
import {assertExpertDuplicateSchedule} from "./expert-publication.mjs";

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

export function nextWeekStart(today) {
  let date = addCalendarDays(today, 1);
  while (calendarWeekday(date) !== "MO") date = addCalendarDays(date, 1);
  return date;
}

function sharedPrivateMessageManualOnly(root,item,language,platform){
  if(!["instagram","facebook"].includes(platform)||contentTypeOf(item)!=="lesson")return false;
  const lab=tryJson(path.join(root,"content",...(language==="tg"?["locales","tg"]:[]),"cta-lab.json"));
  return lab?.platformVariants?.instagram?.reviewVariant?.productionEnabled===true;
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
 if(!Array.isArray(records)||config?.language!=="ru"||config.contentType!=="expert")return out;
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
  const languages = readJson(path.join(root, "content", "languages.json")).defaultProductionLanguages ?? ["ru"];
  const ledger = tryJson(path.join(root, "content", "feedback", "publications.json"))?.records ?? [];
  const experiments = readExperimentsIfPresent(root);
  const dates = Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i));
  const days = dates.map((date) => {
    const items = calendar.items.filter((item) => item.date === date);
    if (!items.length) return { date, weekday: calendarWeekday(date), missing: true,
      expected: (calendar.weeklySchedule?.days ?? []).find((day) => day.weekday === calendarWeekday(date)) ?? null };
    return { date, weekday: calendarWeekday(date), items: items.map((item) => {
      const readiness = inspectDraftReadiness(root, item);
      const arm = experiments ? assignmentFor(experiments, item) : null;
      return { id: item.id, type: contentTypeOf(item), series: item.series ?? null, experiment: arm,
        sourceReady: readiness.ready, sourceReason: readiness.reason ?? null,
        languages: Object.fromEntries(languages.map((language) => {
          const targets = Object.entries(destinations[language]?.platforms ?? {}).map(([platform, spec]) => {
            const dir = packageDir(root, item.id, language, platform);
            const scheduled = ledger.find((r) => r.content?.id === item.id && r.content?.language === language && r.platform === platform && r.accountId===spec.verifiedAccountId);
            let coverReady=false,coverBlocker=null;
            try {reviewedCoverIdentity(root,item.id,language,platform);coverReady=true;} catch(error) {coverBlocker=error.message;}
            const sharedManual=sharedPrivateMessageManualOnly(root,item,language,platform);
            const base=packageDir(root,item.id,language,"instagram"),rootStatus=tryJson(path.join(base,"status.json"));
            const sharedReady=rootStatus?.platformPackages?.[platform]?.sharedMediaOwner==="instagram";
            return { platform, account: spec.account, auto: spec.zernioPublishingAuthorized === true && spec.weeklyStandingApproval!==false&&!sharedManual,
              stage: sharedManual?(sharedReady?rootStatus.stage:"shared-preview-required"):(tryJson(path.join(dir,"status.json"))?.stage??null),
              video: sharedManual?(sharedReady&&fs.existsSync(path.join(base,"instagram","video.mp4"))):fs.existsSync(path.join(dir,"video.mp4")),
              scheduledFor: scheduledFor(date, autopilot.publishTimes.default[language]),
              coverReady, coverBlocker, coverSha256:scheduled?.coverSha256??null, coverDelivery:scheduled?.coverDelivery??null,
              zernioPostId: scheduled?.zernioPostId ?? null };
          });
          return [language, { stage: tryJson(path.join(root, "review", item.id, "languages-status.json"))?.variants?.[language]?.stage ?? null, targets }];
        })) };
    }) };
  });
  const discoveryWeek=readDiscoveryWeek({projectRoot:root,calendar,today:addCalendarDays(weekStart,-1),now});
  const expert=calendar.expertQueue?planExpertSlots({calendar,policy:readJson(path.join(root,"content","creative-formats.json")).expertPolicy,autopilot,destinations,languages,dates,ledger,schedule:scheduledFor,now:now.valueOf()}):null;
  return { weekStart, weekEnd: dates[6], days, ...(discoveryWeek?{discoveryWeek}:{}), ...(expert?{expert}:{} ),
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
  const item = calendar.items.find((entry) => entry.date === date);
  if (!item) throw Error(`no calendar item on ${date}`);
  if(sharedPrivateMessageManualOnly(root,item,language,platform))throw Error("Shared private-message rollout requires exact owner approval, not weekly standing approval");
  const dir = packageDir(root, item.id, language, platform);
  const text = fs.readFileSync(path.join(dir, "post.md"), "utf8");
  const footer = /\n\n(?:Тема|Мавзӯъ):/u.exec(text);
  const content = (footer ? text.slice(0, footer.index) : text).trim();
  const episode = readJson(path.join(dir, "episode.json"));
  const settings = platform === "instagram" ? { shareToFeed: true, isAiGenerated: true }
    : platform === "youtube" ? { title: String(episode.title ?? item.topic ?? item.id).slice(0, 100), visibility: "public", madeForKids: false, containsSyntheticMedia: true }
      : platform === "tiktok" ? { tiktokSettings: { privacy_level: "PUBLIC_TO_EVERYONE", allow_comment: true, allow_duet: false, allow_stitch: false,
          content_preview_confirmed: true, express_consent_given: true, video_made_with_ai: true, commercialContentType: "none" } }
        : {};
  const coverIdentity = reviewedCoverIdentity(root,item.id,language,platform);
  return { content, ...settings, ...coverIdentity, scheduledFor: scheduledFor(date, autopilot.publishTimes.default[language]) };
}

/** Whether the owner-approved OpenRouter voice fallback is configured (names only; values are never read out). */
export function voiceFallbackReady(root = ROOT, env = process.env) {
  let file = "";
  try { file = fs.readFileSync(path.join(root, ".env.local"), "utf8"); } catch { /* no local env file */ }
  const has = (name, pattern) => pattern.test(String(env[name] ?? "")) ||
    new RegExp(`^\\s*${name}\\s*=\\s*${pattern.source}`, "m").test(file);
  return { fallbackEnabled: has("HSK_AI_OPENROUTER_FALLBACK_ENABLED", /true/), openRouterKey: has("OPENROUTER_API_KEY", /\S+/) };
}

function printPlan(plan) {
  console.log(`Week ${plan.weekStart} … ${plan.weekEnd}`);
  const fallback = voiceFallbackReady();
  console.log(fallback.fallbackEnabled && fallback.openRouterKey
    ? "Voice: Gemini first, OpenRouter fallback on quota (429) is configured."
    : "WARNING: OpenRouter voice fallback is NOT configured (HSK_AI_OPENROUTER_FALLBACK_ENABLED=true + OPENROUTER_API_KEY) — a Gemini quota stop will wait for the reset.");
  for(const row of plan.expertDuplicates??[])console.log("Expert secondary "+row.platform+" "+row.contentId+" "+row.scheduledFor+" ("+row.delayHours+"h; "+row.stage+")");
  for(const row of plan.expert?.proposals??[])console.log("Expert proposal only (not authorized): "+row.date+" "+(row.contentId??row.stage));
  for(const slot of plan.discoveryWeek?.slots??[])if(slot.contentType==='lesson')console.log('Discovery ('+plan.discoveryWeek.mode+') '+slot.date+': '+slot.action+' '+(slot.discoveryFormatId??''));
  for (const day of plan.days) {
    if (day.missing) { console.log(`${day.date} ${day.weekday}: NO calendar item (expected ${day.expected?.contentType ?? "?"}) — author it first`); continue; }
    for (const item of day.items) {
      console.log(`${day.date} ${day.weekday}: ${item.id} [${item.type}${item.experiment ? ` ${item.experiment.experimentId}/${item.experiment.arm}` : ""}] source ${item.sourceReady ? "ready" : `NOT ready (${item.sourceReason})`}`);
      for (const [language, info] of Object.entries(item.languages))
        console.log(`   ${language} stage=${info.stage ?? "—"}: ` + info.targets.map((t) => `${t.platform}${t.auto ? "" : "(manual)"}${t.zernioPostId ? "✓" : t.video ? (t.coverReady ? "▶" : "[cover-blocked]") : ""}@${t.scheduledFor.slice(11, 16)}`).join(" "));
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
    } else if(command==="expert-duplicates"){
      // Reuse the same deterministic plan after each verified primary receipt,
      // not only on Sunday. No posting or reservation from this command.
      const routes=readJson(path.join(ROOT,"content","publication-destinations.json"));
      const ledger=readJson(path.join(ROOT,"content","feedback","publications.json"));
      console.log(JSON.stringify({publicationAuthorized:false,proposals:expertDuplicateProposals({records:ledger.records,config:routes.expertDuplicateDestinations})},null,2));
    } else if(command==="expert-reservation"){
      const [id,date,evidenceFile]=args;
      if(!id||!date||!evidenceFile)throw Error("expert-reservation <id> <date> <verified-evidence.json>");
      const read=file=>readJson(path.join(ROOT,"content",file));
      const evidence=readJson(path.resolve(evidenceFile));
      const calendar=read("calendar.json");
      const proposed=reserveExpertSlot({calendar,policy:read("creative-formats.json").expertPolicy,autopilot:read("weekly-autopilot.json"),destinations:read("publication-destinations.json").videoDestinations,languages:read("languages.json").defaultProductionLanguages,dates:[date],ledger:tryJson(path.join(ROOT,"content/feedback/publications.json"))?.records??[],schedule:scheduledFor},{id,date,evidence,ownerWording:evidence.ownerWording});
      console.log(JSON.stringify(proposed,null,2)); // proposed canonical update only; no writes or provider calls
    } else if (command === "post-json") {
      const [date, language, platform, out] = args;
      const body = postJson({ date, language, platform });
      fs.writeFileSync(out, JSON.stringify(body, null, 1));
      console.log(`${out}: ${language}/${platform} ${body.scheduledFor}`);
    } else throw Error("usage: plan [--week-start YYYY-MM-DD] [--json] | expert-duplicates | post-json <date> <language> <platform> <out.json>");
  } catch (error) { console.error(`AUTOPILOT: ${error.message}`); process.exitCode = 1; }
}
