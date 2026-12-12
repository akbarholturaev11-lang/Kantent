// Pure follow-up planner; no tracking creation, provider calls, storage or sending.
export const REMINDER_POLICY=Object.freeze({delayMs:3*60*60*1000,maxWindowMs:24*60*60*1000,safetyMarginMs:15*60*1000,evidenceMaxAgeMs:5*60*1000});
const copy={ru:"Нужна помощь с установкой приложения?",tg:"Барои боргирии барнома ёрдам лозим?",uz:"Ilovani yuklab olishda yordam kerakmi?"};
const date=x=>typeof x==="string"?Date.parse(x):NaN;
const stop=reason=>({action:"skip",reason});
export function reminderDraft({now,platform,language,initial,tracking,conversation,enabled=false}={}){
  if(enabled!==true||!["instagram","facebook"].includes(platform)||!Object.hasOwn(copy,language)||!Number.isFinite(now))return stop("disabled-or-unsupported");
  const sent=date(initial?.sentAt), inbound=date(conversation?.lastUserMessageAt);
  if(initial?.verifiedSent!==true||initial?.uniqueLinkVerified!==true||!Number.isFinite(sent)||sent>now||
     typeof initial?.messageId!=="string"||!initial.messageId.trim())return stop("initial-send-unverified");
  if(now-sent<REMINDER_POLICY.delayMs)return stop("not-due");
  // Comment-only recipients must never receive another automatic DM.
  if(conversation?.verified!==true||conversation?.reminderConsent!==true||conversation?.optedOut!==false||
     conversation?.freshHistory!==true||conversation?.sameRecipient!==true||conversation?.reminderAlreadyAttempted!==false||
     conversation?.noNewerInboundSinceLink!==true||conversation?.noNewerOutboundSinceLink!==true||
     !Number.isFinite(inbound)||inbound>sent||inbound>now||now-inbound>=REMINDER_POLICY.maxWindowMs-REMINDER_POLICY.safetyMarginMs)
    return stop("conversation-ineligible");
  // Positive click evidence suppresses even if the observation is stale.
  if(tracking?.status==="clicked")return stop("clicked");
  const checked=date(tracking?.checkedAt);
  if(tracking?.verified!==true||tracking?.complete!==true||tracking?.sameDelivery!==true||tracking?.status!=="not-clicked"||
     !Number.isFinite(checked)||checked<sent+REMINDER_POLICY.delayMs||checked>now||now-checked>REMINDER_POLICY.evidenceMaxAgeMs)
    return stop("tracking-unverified");
  // Original delivery ID is the immutable dedupe event. Do not expose it in logs.
  return {action:"reminder-draft",eventId:initial.messageId,message:copy[language]};
}
