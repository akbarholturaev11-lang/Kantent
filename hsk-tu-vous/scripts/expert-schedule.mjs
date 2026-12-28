/** Read-only Expert proposal. Never mutates calendar, queues or provider posts.
 * Uses existing audience time converter supplied by the caller. Main items always win.
 */
import {isDeepStrictEqual as equal} from "node:util";
import {configuredLanguages} from "./language-context.mjs";
const HOUR=3600000,DAY=/^\d{4}-\d{2}-\d{2}$/;
const dateOf=ms=>new Date(ms+8*HOUR).toISOString().slice(0,10);
const iso=ms=>new Date(ms+8*HOUR).toISOString().slice(0,19)+"+08:00";
const ACTIVE=new Set(["scheduled","processing","published"]);
const SLOT_STEP=30*60000;

function occupiedOnAccount(calendar,records,platform,accountId,exceptId){
 const observed=(records??[]).filter(r=>r.platform===platform&&r.accountId===accountId&&ACTIVE.has(r.status)&&r.content?.id!==exceptId);
 const reservations=expertReservations(calendar).filter(r=>r.id!==exceptId&&r.status==="reserved")
  .flatMap(row=>row.reservation.targets.filter(t=>t.accountKey===platform+"/"+accountId&&t.auto).map(t=>t.scheduledFor));
 return [...observed.map(r=>r.scheduledFor??r.publishedAt),...reservations].map(Date.parse).filter(Number.isFinite);
}

/** Same collision protection for every format. Never relocate an earlier booking. */
export function firstBookedTime({calendar,records=[],platform,accountId,contentId,preferred,now=0}){
 if(!timestamp(preferred)||!accountId)throw Error("Expected an exact calendar slot and verified account");
 const existing=records.find(r=>r.content?.id===contentId&&r.platform===platform&&r.accountId===accountId&&ACTIVE.has(r.status));
 if(existing){
  const time=Date.parse(existing.scheduledFor??existing.publishedAt);
  if(!Number.isFinite(time))throw Error("Existing publication has no verified time");
  return iso(time);
 }
 const start=Date.parse(preferred),day=preferred.slice(0,10),occupied=occupiedOnAccount(calendar,records,platform,accountId,contentId);
 for(const offset of [0,...Array.from({length:47},(_,i)=>i+1),...Array.from({length:47},(_,i)=>-i-1)]){
  const ms=start+offset*SLOT_STEP;
  if(dateOf(ms)===day&&ms>now+20*60000&&occupied.every(t=>Math.abs(ms-t)>=SLOT_STEP))return iso(ms);
 }
 throw Error("No free publication slot on the same calendar date");
}

export function planExpertSlots({calendar,policy,autopilot,destinations,languages,dates,ledger=[],schedule,now=Date.now()}){
 if(!calendar.expertQueue)return null;
 if(!policy||policy.additionalVideosPerDay!==1)throw Error("Invalid Expert scheduling policy");
 const first=policy.calendarPriority==="first-booked";
 if(first&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(policy.preferredShanghaiTime??""))throw Error("Invalid preferred Expert time");
 if(!first&&(policy.minimumGapHours!==4||policy.maximumGapHours!==6))throw Error("Invalid legacy Expert timing policy");
 const used=new Map(),reserve=(account,time)=>{const times=used.get(account)??new Set();times.add(time);used.set(account,times);};
 const byDate=new Map(),out=[],pending=calendar.expertQueue.items.filter(row=>row.status==="queued"&&row.date===null);
 const accounted=new Set();
 const reservedDates=new Set();
 for(const row of expertReservations(calendar)){
  if(!row.language||languages.includes(row.language))reservedDates.add(row.date);
  for(const t of row.reservation.targets)reserve(t.accountKey,Date.parse(t.scheduledFor));
 }
 if(new Set(dates).size!==dates.length)throw Error("Duplicate Expert planning date");
 const targetKey=(platform,spec)=>platform+"/"+spec.verifiedAccountId;
 for(const record of ledger){
  if(record.content?.type==="expert"&&["scheduled","processing","published"].includes(record.status))accounted.add(record.content.id);
  if(record.status==="scheduled"||record.status==="processing"||record.status==="published"){
    const ms=Date.parse(record.scheduledFor??record.publishedAt??"");
    if(Number.isFinite(ms)&&record.accountId&&record.platform)reserve(record.platform+"/"+record.accountId,ms);
  }
 }
 for(const date of dates){
  if(!DAY.test(date))throw Error("Invalid calendar date");
  const primary=calendar.items.filter(x=>x.date===date);
  if(!first&&primary.length!==1){byDate.set(date,null);continue;}
  const main=primary[0],targets=[];
  for(const language of languages){
   const timing=autopilot.publishTimes.default[language];
   if(!timing)throw Error("Missing primary audience timing");
   for(const [platform,spec] of Object.entries(destinations[language]?.platforms??{})){
    if(spec.ownerAuthorized!==true||!spec.verifiedAccountId)continue;
    const record=main&&ledger.find(r=>r.content?.id===main.id&&r.content?.language===language&&r.platform===platform&&(!first||ACTIVE.has(r.status)));
    const time=Date.parse(record?.scheduledFor??schedule(date,timing));
    if(!Number.isFinite(time))throw Error("Invalid main publication time");
    const account=targetKey(platform,spec);if(!first)reserve(account,time);
    targets.push({language,platform,account,accountName:spec.account,auto:spec.zernioPublishingAuthorized===true&&spec.expertPrimaryPublicationAuthorized!==false,mainTime:time});
   }
  }
  byDate.set(date,targets);
 }
 // Do not assign a partially published ID again; reconciliation is a separate explicit action.
 let index=0;
 for(const date of dates){
  while(pending[index]&&accounted.has(pending[index].id))index++;
  if(reservedDates.has(date)){out.push({date,stage:"already-reserved",contentId:calendar.expertQueue.items.find(r=>r.date===date)?.id});continue;}
  const row=pending[index],targets=byDate.get(date);
  if(!row)break;
  if(!targets?.length){out.push({date,stage:"primary-slot-missing",contentId:null});continue;}
  const proposals=[],chosen=[];
  for(const t of targets){
   // Prefer 5h before; search the agreed 4–6h interval in 30m increments.
   // Never move an existing primary slot or an already reserved provider post.
   const offsets=[5,4.5,5.5,4,6];
   const preferred=Date.parse(date+"T"+policy.preferredShanghaiTime+":00+08:00");
   const candidates=first?[0,...Array.from({length:47},(_,i)=>i+1),...Array.from({length:47},(_,i)=>-i-1)].map(i=>preferred+i*SLOT_STEP):offsets.map(h=>t.mainTime-h*HOUR);
   const candidate=candidates.find(ms=>dateOf(ms)===date&&ms>now+20*60000&&
     [...(used.get(t.account)??[])].every(other=>Math.abs(ms-other)>=30*60000)&&
     chosen.every(c=>c.account!==t.account||Math.abs(ms-c.time)>=30*60000));
   if(candidate===undefined){proposals.length=0;break;}
   chosen.push({account:t.account,time:candidate});
   proposals.push({language:t.language,platform:t.platform,account:t.accountName,accountKey:t.account,auto:t.auto,scheduledFor:iso(candidate),...(first?{}:{primaryScheduledFor:iso(t.mainTime),gapHours:(t.mainTime-candidate)/HOUR})});
  }
  if(!proposals.length){out.push({date,stage:"schedule-conflict",contentId:null});continue;}
  chosen.forEach(t=>reserve(t.account,t.time));
  out.push({date,contentId:row.id,stage:"proposal-only",targets:proposals});index++;
 }
 return {stage:policy.productionEnabled===true&&policy.publicationEnabled===true?"enabled-proposal-only":"disabled-proposal-only",publicationAuthorized:false,primaryPriority:!first,proposals:out,remainingUnassigned:pending.slice(index).filter(r=>!accounted.has(r.id)).length,
  note:"Planning is read-only, not a reservation or approval. Keep the first confirmed slot on each account and verify live availability and the exact preview before scheduling."};
}

const nonempty=x=>typeof x==="string"&&x.trim().length>0;
const timestamp=x=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(x??"")&&Number.isFinite(Date.parse(x));
export function validateExpertReservation(row,calendar){
 const r=row?.reservation;
 if(row?.status!=="reserved"||!DAY.test(row.date??"")||!r||![1,2].includes(r.schemaVersion)||(r.schemaVersion===1&&!calendar.items.some(p=>p.date===row.date))||(r.schemaVersion===2&&r.priority!=="first-booked")||!Number.isFinite(Date.parse(r.checkedAt))||!nonempty(r.source)||!nonempty(r.ownerWording)||!Array.isArray(r.targets)||!r.targets.length)throw Error("Expert reservation requires a primary date and verified scheduling evidence");
 const keys=new Set(),accountTimes=new Map();
 for(const t of r.targets){
  const key=t.language+"/"+t.platform,delta=(Date.parse(t.primaryScheduledFor)-Date.parse(t.scheduledFor))/HOUR;
  if(keys.has(key)||!configuredLanguages().includes(t.language)||!["instagram","youtube","tiktok","facebook","threads"].includes(t.platform)||(t.platform==="threads"&&t.language!=="ru")||!new RegExp("^"+t.platform+"/[a-f0-9]{24}$").test(t.accountKey??"")||typeof t.auto!=="boolean"||!timestamp(t.scheduledFor)||t.scheduledFor.slice(0,10)!==row.date||(r.schemaVersion===1&&(!timestamp(t.primaryScheduledFor)||t.primaryScheduledFor.slice(0,10)!==row.date||delta<4||delta>6||t.gapHours!==delta))||(r.schemaVersion===2&&(t.primaryScheduledFor!==undefined||t.gapHours!==undefined)))throw Error("Invalid Expert reserved target");
  const times=accountTimes.get(t.accountKey)??[];if(times.some(x=>Math.abs(x-Date.parse(t.scheduledFor))<30*60000))throw Error("Shared Expert account schedule collision");
  times.push(Date.parse(t.scheduledFor));accountTimes.set(t.accountKey,times);keys.add(key);
 }
 return true;
}
export function assertExpertReservedTarget(calendar,id,language,platform,accountId,scheduledFor){
 validateLanguageReservations(calendar);
 const row=reservationFor(calendar,id,language);
 validateExpertReservation(row,calendar);
 const target=row.reservation.targets.find(t=>t.language===language&&t.platform===platform);
 if(!target||!target.auto||target.accountKey!==platform+"/"+accountId||target.scheduledFor!==scheduledFor)throw Error("Expert dispatch differs from the exact reserved account/time");
 return target;
}
/** Create an immutable calendar proposal from an explicitly authorized, fresh provider
 * snapshot. Caller commits the resulting calendar only through the existing reviewed
 * repository route; this function never touches provider posts or source files. */
export function reserveExpertSlot(args,{id,date,evidence,ownerWording}){
 const now=args.now??Date.now(),checked=Date.parse(evidence?.checkedAt);
 if(!nonempty(ownerWording)||!nonempty(evidence?.source)||evidence?.complete!==true||!Number.isFinite(checked)||checked>now||now-checked>30*60000||!Array.isArray(evidence.accountKeys)||!Array.isArray(evidence.records))throw Error("Fresh complete provider/account schedule readback and actual owner reservation decision required");
 const calendar=args.calendar;
 if(calendar.expertQueue.items.some(r=>r.id===id&&r.status!=="queued"||r.date===date)||expertReservations(calendar).some(r=>r.date===date&&r.reservation.targets.some(t=>args.languages.includes(t.language))))throw Error("Expert slot or date already reserved");
 if([...args.ledger??[],...evidence.records].some(r=>r.content?.id===id&&["scheduled","processing","published"].includes(r.status)))throw Error("Expert has an existing provider post; reconcile, never reserve again");
 if(args.policy?.calendarPriority==="first-booked"){
  const row=calendar.expertQueue.items.find(x=>x.id===id);
  if(!row||!DAY.test(date)||!args.dates.includes(date))throw Error("Expert reservation requires an explicit queued ID and date");
  const targets=[],records=[...evidence.records,...args.ledger??[]];
  for(const language of args.languages)for(const [platform,spec] of Object.entries(args.destinations[language]?.platforms??{})){
   if(spec.ownerAuthorized!==true||spec.zernioPublishingAuthorized!==true||spec.expertPrimaryPublicationAuthorized===false||!spec.verifiedAccountId)continue;
   const accountKey=platform+"/"+spec.verifiedAccountId;
   if(!evidence.accountKeys.includes(accountKey))throw Error("Exact Expert slot lacks connected account readback");
   const preferred=date+"T"+args.policy.preferredShanghaiTime+":00+08:00";
   const scheduledFor=firstBookedTime({calendar,records,platform,accountId:spec.verifiedAccountId,contentId:id,preferred,now});
   targets.push({language,platform,account:spec.account,accountKey,auto:true,scheduledFor});
  }
  const copy=structuredClone(calendar),target=copy.expertQueue.items.find(x=>x.id===id);
  Object.assign(target,{date,status:"reserved",reservation:{schemaVersion:2,priority:"first-booked",checkedAt:evidence.checkedAt,source:evidence.source,ownerWording,targets}});
  validateExpertReservation(target,copy);
  return copy;
 }
 const plan=planExpertSlots({...args,ledger:[...evidence.records,...args.ledger??[]],now});
 const proposed=plan.proposals.find(r=>r.date===date&&r.contentId===id&&r.stage==="proposal-only");
 if(!proposed||proposed.targets.some(t=>t.auto&&!evidence.accountKeys.includes(t.accountKey)))throw Error("Exact proposed Expert slot lacks complete authorized account readback");
 const copy=structuredClone(calendar),row=copy.expertQueue.items.find(r=>r.id===id);
 Object.assign(row,{date,status:"reserved",reservation:{schemaVersion:1,checkedAt:evidence.checkedAt,source:evidence.source,ownerWording,targets:proposed.targets}});
 validateExpertReservation(row,copy);
 return copy;
}

// Keep original reservations intact. Additional languages live alongside the
// queue so an old reader can never mistake a new date for the original one.
export function expertReservations(calendar){
 const rows=calendar.expertQueue?.items??[];
 const extra=calendar.expertQueue?.languageReservations??[];
 if(!Array.isArray(extra))throw Error("Invalid Expert language reservations");
 return [...rows.filter(x=>x.status==="reserved"),...extra];
}
export function reservationFor(calendar,id,language){
 const rows=expertReservations(calendar).filter(r=>r.id===id&&r.reservation.targets.some(t=>t.language===language));
 if(rows.length>1)throw Error("Duplicate language booking");
 return rows[0];
}
export function validateLanguageReservations(calendar){
 const rows=calendar.expertQueue?.items??[],extra=calendar.expertQueue?.languageReservations??[];
 const base=rows.filter(x=>x.status==="reserved");
 const all=expertReservations(calendar);
 for(const row of extra){
  const prior=base.find(x=>x.id===row.id);
  if(!prior||!configuredLanguages().includes(row.language)||row.reservation?.schemaVersion!==2||!DAY.test(row.date)||!Number.isFinite(Date.parse(row.date))||dateOf(Date.parse(row.date))!==row.date)
   throw Error("Missing original Expert reservation");
  validateExpertReservation(row,calendar);
  if(row.reservation.targets.some(t=>t.language!==row.language||!t.auto))throw Error("Invalid scoped Expert targets");
  for(const other of all){
   if(other===row)continue;
   for(const t of other.reservation.targets){
    if(t.language===row.language&&(other.id===row.id||other.date===row.date))throw Error("Duplicate Expert language/date");
    if(row.reservation.targets.some(x=>x.accountKey===t.accountKey&&Math.abs(Date.parse(x.scheduledFor)-Date.parse(t.scheduledFor))<SLOT_STEP))
     throw Error("Expert account time collision");
   }
  }
 }
 return true;
}

export function reserveAdditionalLanguage(args,{language,id,date,evidence,ownerWording}){
 const {calendar,policy,autopilot,destinations,ledger=[],now=Date.now()}=args;
 validateLanguageReservations(calendar);
 if(!configuredLanguages().includes(language)||autopilot?.fourthFormat?.prepareLanguages?.[language]?.active!==true||
    policy?.calendarPriority!=="first-booked"||!args.languages.includes(language))throw Error("Inactive Expert language");
 const original=calendar.expertQueue.items.find(r=>r.id===id);
 if(original?.status!=="reserved"||!DAY.test(date)||!args.dates.includes(date)||dateOf(Date.parse(date))!==date)
   throw Error("Expected original reservation and valid new date");
 validateExpertReservation(original,calendar);
 const checked=Date.parse(evidence?.checkedAt);
 if(!nonempty(ownerWording)||!nonempty(evidence?.source)||evidence?.complete!==true||
  !Number.isFinite(checked)||checked>now||now-checked>1800000||!Array.isArray(evidence.records)||!Array.isArray(evidence.accountKeys))
  throw Error("Fresh complete account evidence required");
 const entries=expertReservations(calendar);
 const prior=entries.find(r=>r.id===id&&r.language===language&&r.date===date);
 if(prior){
  const {languageReservations,...base}=calendar.expertQueue;
  const fresh=reserveAdditionalLanguage({...args,calendar:{...calendar,expertQueue:{...base,languageReservations:languageReservations.filter(r=>r!==prior)}}},
    {language,id,date,evidence,ownerWording});
  if(equal(prior,fresh.expertQueue.languageReservations.at(-1)))return structuredClone(calendar);
  throw Error("Already reserved with different evidence");
 }
 if([...ledger,...evidence.records].some(r=>r.content?.type==="expert"&&r.content.language===language&&
  Number.isFinite(Date.parse(r.scheduledFor??r.publishedAt))&&dateOf(Date.parse(r.scheduledFor??r.publishedAt))===date))
   throw Error("Expert day occupied in publication ledger");
 if(entries.some(r=>(r.id===id||r.date===date)&&r.reservation.targets.some(t=>t.language===language)))
   throw Error("Expert language/date already reserved");
 const records=[...ledger,...evidence.records],targets=[];
 if(records.some(r=>r.content?.id===id&&(!r.content.language||r.content.language===language)))
   throw Error("Reconcile existing Expert outcome before reserving");
 for(const [platform,spec] of Object.entries(destinations[language]?.platforms??{})){
  if(spec.ownerAuthorized!==true||spec.zernioPublishingAuthorized!==true||spec.expertPrimaryPublicationAuthorized===false)continue;
  const accountId=spec.verifiedAccountId,accountKey=platform+"/"+accountId;
  if(!evidence.accountKeys.includes(accountKey)||records.some(r=>r.content?.id===id&&r.accountId===accountId&&r.platform===platform))
    throw Error("Missing or occupied connected account");
  if(records.some(r=>r.accountId===accountId&&r.platform===platform&&(!ACTIVE.has(r.status)||!Number.isFinite(Date.parse(r.scheduledFor??r.publishedAt)))))throw Error("Account outcome needs reconciliation");
  const scheduledFor=firstBookedTime({calendar,records,platform,accountId,contentId:id,preferred:date+"T"+policy.preferredShanghaiTime+":00+08:00",now});
  targets.push({language,platform,account:spec.account,accountKey,auto:true,scheduledFor});
 }
 const copy=structuredClone(calendar);
 (copy.expertQueue.languageReservations??=[]).push({id,language,date,status:"reserved",
   reservation:{schemaVersion:2,priority:"first-booked",checkedAt:evidence.checkedAt,source:evidence.source,ownerWording,targets}});
 validateLanguageReservations(copy);
 return copy;
}

// A gap is a candidate, never account availability or a confirmed reservation.
export function languageGaps({calendar,language,dates,autopilot,policy,destinations,ledger=[],now=Date.now()}){
 validateLanguageReservations(calendar);
 if(!autopilot.fourthFormat?.prepareLanguages?.[language]?.active)return [];
 const reserved=expertReservations(calendar);
 const active=Object.entries(destinations[language]?.platforms??{}).filter(([,d])=>
  d.ownerAuthorized===true&&d.zernioPublishingAuthorized===true&&d.expertPrimaryPublicationAuthorized!==false);
 if(!active.length||policy.calendarPriority!=="first-booked")return [];
 const pending=calendar.expertQueue.items.filter(r=>r.status==="reserved"&&!reservationFor(calendar,r.id,language)&&
  !ledger.some(x=>x.content?.id===r.id&&(!x.content.language||x.content.language===language)));
 const slots=[];
 for(const date of new Set(dates)){
  if(!pending.length)break;
  if(!DAY.test(date)||Date.parse(date+"T23:59:59+08:00")<=now+1200000)continue;
  if(reserved.some(r=>r.date===date&&r.reservation.targets.some(t=>t.language===language)))continue;
  if(ledger.some(r=>r.content?.type==="expert"&&r.content.language===language&&
    Number.isFinite(Date.parse(r.scheduledFor??r.publishedAt))&&dateOf(Date.parse(r.scheduledFor??r.publishedAt))===date))continue;
  const id=pending.shift().id;
  const targets=active.map(([platform,spec])=>({
   platform,scheduledFor:firstBookedTime({calendar,records:ledger,platform,accountId:spec.verifiedAccountId,
    contentId:id,preferred:date+"T"+policy.preferredShanghaiTime+":00+08:00",now}),
  }));
  slots.push({id,language,date,targets,stage:"requires-source-media-and-provider-check",publicationAuthorized:false});
 }
 return slots;
}

// Compare against the latest reviewed calendar before accepting any proposal.
// A stale writer must re-plan, even if its JSON would be valid in isolation.
export function checkReservationUpdate(before,after){
 validateLanguageReservations(before);
 validateLanguageReservations(after);
 const next=expertReservations(after);
 for(const row of expertReservations(before)){
  if(!next.some(r=>equal(r,row)))throw Error("Expert reservation lost or changed; refresh the proposal");
 }
 return equal(expertReservations(before),next)?"unchanged":"changed";
}
