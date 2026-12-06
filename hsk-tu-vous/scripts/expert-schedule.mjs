/** Read-only Expert proposal. Never mutates calendar, queues or provider posts.
 * Uses existing audience time converter supplied by the caller. Main items always win.
 */
const HOUR=3600000,DAY=/^\d{4}-\d{2}-\d{2}$/;
const dateOf=ms=>new Date(ms+8*HOUR).toISOString().slice(0,10);
const iso=ms=>new Date(ms+8*HOUR).toISOString().slice(0,19)+"+08:00";
export function planExpertSlots({calendar,policy,autopilot,destinations,languages,dates,ledger=[],schedule,now=Date.now()}){
 if(!calendar.expertQueue)return null;
 if(!policy||policy.additionalVideosPerDay!==1||policy.minimumGapHours!==4||policy.maximumGapHours!==6)throw Error("Invalid Expert scheduling policy");
 const used=new Map(),reserve=(account,time)=>{const times=used.get(account)??new Set();times.add(time);used.set(account,times);};
 const byDate=new Map(),out=[],pending=calendar.expertQueue.items.filter(row=>row.status==="queued"&&row.date===null);
 const accounted=new Set();
 const reservedDates=new Set();
 for(const row of calendar.expertQueue.items.filter(r=>r.status==="reserved")){
  reservedDates.add(row.date);for(const t of row.reservation.targets)reserve(t.accountKey,Date.parse(t.scheduledFor));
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
  if(primary.length!==1){byDate.set(date,null);continue;}
  const main=primary[0],targets=[];
  for(const language of languages){
   const timing=autopilot.publishTimes.default[language];
   if(!timing)throw Error("Missing primary audience timing");
   for(const [platform,spec] of Object.entries(destinations[language]?.platforms??{})){
    if(spec.ownerAuthorized!==true||!spec.verifiedAccountId)continue;
    const record=ledger.find(r=>r.content?.id===main.id&&r.content?.language===language&&r.platform===platform);
    const time=Date.parse(record?.scheduledFor??schedule(date,timing));
    if(!Number.isFinite(time))throw Error("Invalid main publication time");
    const account=targetKey(platform,spec);reserve(account,time);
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
   const candidate=offsets.map(h=>t.mainTime-h*HOUR).find(ms=>dateOf(ms)===date&&ms>now+20*60000&&
     [...(used.get(t.account)??[])].every(other=>Math.abs(ms-other)>=30*60000)&&
     chosen.every(c=>c.account!==t.account||Math.abs(ms-c.time)>=30*60000));
   if(candidate===undefined){proposals.length=0;break;}
   chosen.push({account:t.account,time:candidate});
   proposals.push({language:t.language,platform:t.platform,account:t.accountName,accountKey:t.account,auto:t.auto,primaryScheduledFor:iso(t.mainTime),scheduledFor:iso(candidate),gapHours:(t.mainTime-candidate)/HOUR});
  }
  if(!proposals.length){out.push({date,stage:"schedule-conflict",contentId:null});continue;}
  chosen.forEach(t=>reserve(t.account,t.time));
  out.push({date,contentId:row.id,stage:"proposal-only",targets:proposals});index++;
 }
 return {stage:policy.productionEnabled===true&&policy.publicationEnabled===true?"enabled-proposal-only":"disabled-proposal-only",publicationAuthorized:false,primaryPriority:true,proposals:out,remainingUnassigned:pending.slice(index).filter(r=>!accounted.has(r.id)).length,
  note:"Planning is read-only, not a calendar reservation or publication approval. Reconcile live account schedules and verify the exact preview. RU Facebook and Threads are not new primary Expert reservations."};
}

const nonempty=x=>typeof x==="string"&&x.trim().length>0;
const timestamp=x=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(x??"")&&Number.isFinite(Date.parse(x));
export function validateExpertReservation(row,calendar){
 const r=row?.reservation;
 if(row?.status!=="reserved"||!DAY.test(row.date??"")||!calendar.items.some(p=>p.date===row.date)||!r||r.schemaVersion!==1||!Number.isFinite(Date.parse(r.checkedAt))||!nonempty(r.source)||!nonempty(r.ownerWording)||!Array.isArray(r.targets)||!r.targets.length)throw Error("Expert reservation requires a primary date and verified scheduling evidence");
 const keys=new Set(),accountTimes=new Map();
 for(const t of r.targets){
  const key=t.language+"/"+t.platform,delta=(Date.parse(t.primaryScheduledFor)-Date.parse(t.scheduledFor))/HOUR;
  if(keys.has(key)||!["ru","tg"].includes(t.language)||!["instagram","youtube","tiktok","facebook","threads"].includes(t.platform)||(t.platform==="threads"&&(t.language!=="ru"||t.auto))||!new RegExp("^"+t.platform+"/[a-f0-9]{24}$").test(t.accountKey??"")||typeof t.auto!=="boolean"||!timestamp(t.scheduledFor)||!timestamp(t.primaryScheduledFor)||t.scheduledFor.slice(0,10)!==row.date||t.primaryScheduledFor.slice(0,10)!==row.date||delta<4||delta>6||t.gapHours!==delta||(t.language==="ru"&&t.platform==="facebook"&&t.auto))throw Error("Invalid Expert reserved target");
  const times=accountTimes.get(t.accountKey)??[];if(times.some(x=>Math.abs(x-Date.parse(t.scheduledFor))<30*60000))throw Error("Shared Expert account schedule collision");
  times.push(Date.parse(t.scheduledFor));accountTimes.set(t.accountKey,times);keys.add(key);
 }
 return true;
}
export function assertExpertReservedTarget(calendar,id,language,platform,accountId,scheduledFor){
 const row=calendar.expertQueue?.items?.find(x=>x.id===id);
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
 if(calendar.expertQueue.items.some(r=>r.id===id&&r.status!=="queued"||r.date===date))throw Error("Expert slot or date already reserved");
 if([...args.ledger??[],...evidence.records].some(r=>r.content?.id===id&&["scheduled","processing","published"].includes(r.status)))throw Error("Expert has an existing provider post; reconcile, never reserve again");
 const plan=planExpertSlots({...args,ledger:[...evidence.records,...args.ledger??[]],now});
 const proposed=plan.proposals.find(r=>r.date===date&&r.contentId===id&&r.stage==="proposal-only");
 if(!proposed||proposed.targets.some(t=>t.auto&&!evidence.accountKeys.includes(t.accountKey)))throw Error("Exact proposed Expert slot lacks complete authorized account readback");
 const copy=structuredClone(calendar),row=copy.expertQueue.items.find(r=>r.id===id);
 Object.assign(row,{date,status:"reserved",reservation:{schemaVersion:1,checkedAt:evidence.checkedAt,source:evidence.source,ownerWording,targets:proposed.targets}});
 validateExpertReservation(row,copy);
 return copy;
}
