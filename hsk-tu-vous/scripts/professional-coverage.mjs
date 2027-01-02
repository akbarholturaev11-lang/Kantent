/** Read-only continuity check for the independent Professional RU calendar.
 * A reservation alone is not provider-confirmed coverage. Never dispatch here. */
import {slotsFor} from "./studio/professional-program.mjs";
const targets = {instagram:"6b145c28edc5856a8dab2afe",tiktok:"6b145e03f40382cce6b48cc2"};
const sha = /^[a-f0-9]{64}$/;
const validTime = value => typeof value==="string" && Number.isFinite(Date.parse(value));
const dateAt = value => new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai"}).format(value);
const addDays = (date,n) => new Date(Date.parse(date+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
export function professionalCoverage({config,records,start,now=Date.now()}) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start??"")||!validTime(start+"T00:00:00Z")||addDays(start,0)!==start)throw Error("Professional coverage requires a valid Shanghai start date");
  // A restored primary-only workspace need not contain an independent Expert
  // route. Report its absence explicitly; do not crash the whole weekly plan
  // or invent a preferred time/account for it.
  if(!config)return {start,end:addDays(start,6),required:0,covered:0,gaps:[],rows:[],
    status:"not-configured",reason:"canonical-route-required",publicationAuthorized:false,
    evidence:"No independent Professional route is present in this workspace"};
  const rows=[];
  for(let i=0;i<7;i++)for(const slot of slotsFor(config,addDays(start,i)))for(const [platform,accountId] of Object.entries(targets)) {
    const date=addDays(start,i),scheduledFor=date+"T"+slot.time+":00+08:00",time=Date.parse(scheduledFor),spec=config?.platforms?.[platform];
    const dual=Object.hasOwn(slot,"episodeId");
    const exactDay=r=>(!dual||String(r.episodeId??r.content?.id).startsWith("expert-serial-")===(slot.slot==="serial"))&&r.platform===platform&&r.accountId===accountId&&validTime(r.scheduledFor)&&dateAt(new Date(r.scheduledFor))===date;
    const reservations=(config?.reservations??[]).filter(exactDay);
    const receipts=(records??[]).filter(exactDay);
    let reason=null;
    const res=reservations[0],receipt=receipts[0];
    if(config?.scheduleMode!=="independent"||config.language!=="ru"||config.contentType!=="expert"||
      spec?.account!=="@kh.akbarjonn"||spec.verifiedAccountId!==accountId||spec.ownerAuthorized!==true||spec.zernioPublishingAuthorized!==true)
      reason="canonical-route-blocked";
    else if(dual&&!slot.scriptReady) reason="script-required";
    else if(dual&&!reservations.length&&receipts.length) reason="reconcile-unreserved-receipt";
    else if(reservations.length!==1) reason=reservations.length?"duplicate-reservations":"missing-reservation";
    else if(dual&&res.episodeId!==slot.episodeId) reason="wrong-program-episode";
    else if(Date.parse(res.scheduledFor)!==time) reason=dual?"wrong-reservation-time":"reservation-not-18-shanghai";
    else if(receipts.length!==1) reason=receipts.length?"duplicate-receipts":"missing-provider-receipt";
    else if(Date.parse(receipt.scheduledFor)!==time) reason=dual?"wrong-receipt-time":"receipt-not-18-shanghai";
    else if(!["scheduled","published"].includes(receipt.status)) reason="provider-status-"+(receipt.status??"unknown");
    else if(time<=now&&receipt.status!=="published") reason="elapsed-slot-needs-live-reconciliation";
    else if(receipt.content?.id!==res.episodeId||receipt.content.type!=="expert"||receipt.content.language!=="ru"||
      !sha.test(res.videoSha256??"")||receipt.videoSha256!==res.videoSha256||receipt.approvedVideoSha256!==res.videoSha256||
      receipt.contentHash!==res.contentHash||receipt.contentVersionId!==res.contentVersionId||receipt.endingPolicy!=="no-cta"||
      !receipt.zernioPostId||!validTime(receipt.approvedAt)||!validTime(receipt.verifiedAt)||Date.parse(receipt.verifiedAt)>now||
      receipt.source?.provider!=="Zernio") reason="unverified-or-mismatched-receipt";
    rows.push({date,platform,accountId,scheduledFor,slot:slot.slot,...(dual?{proposedId:slot.episodeId,title:slot.title,scriptReady:slot.scriptReady}:{}),status:reason?"gap":"booked",reason,...(!reason?{episodeId:res.episodeId,zernioPostId:receipt.zernioPostId}:{})});
  }
  return {start,end:addDays(start,6),required:rows.length,covered:rows.filter(r=>r.status==="booked").length,
    gaps:rows.filter(r=>r.status==="gap"),rows,publicationAuthorized:false,
    evidence:"persisted canonical reservation and provider receipt; current provider status must be checked separately"};
}
