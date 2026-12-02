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
    targets.push({language,platform,account,accountName:spec.account,auto:spec.zernioPublishingAuthorized===true,mainTime:time});
   }
  }
  byDate.set(date,targets);
 }
 // Do not assign a partially published ID again; reconciliation is a separate explicit action.
 let index=0;
 for(const date of dates){
  while(pending[index]&&accounted.has(pending[index].id))index++;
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
 return {stage:"disabled-proposal-only",publicationAuthorized:false,primaryPriority:true,proposals:out,remainingUnassigned:pending.slice(index).filter(r=>!accounted.has(r.id)).length,
  note:"Not a calendar reservation or publication approval. Reconcile live account schedules and verify the exact preview before activation. Shared Facebook manual RU remains manual."};
}
