// Offline consumer of authenticated Support R2 aggregate reports, not a sender.
const day=86400000;
const metrics=["observed_events","exact_candidates","previously_answered","review_or_blocked","verified_public","verified_dm","unresolved_actions"];
const unknowns=["totalProviderInbound","uniquePeople","manualReplies","responseLatency","individualClicks","reminderOutcomes","signups","firstLessons","proPurchases"];
const topics=new Set(["unknown","download","install","pricing","product","positive","education-review","price-objection","technical-issue","private-payment-account","payments","subscriptions","accounts","android","pwa","telegram","general"]);
const platforms=new Set(["instagram","facebook","tiktok","threads","youtube"]);
const languages=new Set(["ru","tg","uz"]);
const count=n=>Number.isSafeInteger(n)&&n>=0;
const exactKeys=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const iso=s=>typeof s==="string"&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString()===s;
export function validateSocialFeedback(report,{authenticated=false,expectedEnd,days=1,now=Date.now()}={}){
 if(authenticated!==true||![1,7].includes(days)||!iso(expectedEnd)||!Number.isSafeInteger(now))throw Error("authenticated expected report window required");
 if(!exactKeys(report,["schemaVersion","source","window","coverage","counts","groups","ai","unknown","generatedAt"])||report.schemaVersion!==1||report.source!=="support-d1-observed-inbox"||report.coverage!=="observed-only-not-provider-complete")throw Error("invalid report provenance/schema");
 const w=report.window,end=Date.parse(expectedEnd);
 if(!exactKeys(w,["start","endExclusive","basis"])||w.basis!=="local-received-cohort-UTC"||w.endExclusive!==expectedEnd||end%day!==0||!iso(w.start)||Date.parse(w.start)!==end-days*day||!iso(report.generatedAt)||Date.parse(report.generatedAt)<end||Date.parse(report.generatedAt)>now||now-Date.parse(report.generatedAt)>48*3600000)throw Error("invalid or stale report window");
 if(!exactKeys(report.counts,metrics)||!metrics.every(k=>count(report.counts[k]))||!exactKeys(report.ai,["reservedCalls","reservedNeurons"])||!Object.values(report.ai).every(count)||!exactKeys(report.unknown,unknowns)||!unknowns.every(k=>report.unknown[k]===null))throw Error("invalid aggregate metrics");
 if(!Array.isArray(report.groups)||report.groups.length>5*3*2*topics.size)throw Error("invalid groups");
 const seen=new Set(),sums=Object.fromEntries(metrics.map(k=>[k,0]));
 for(const r of report.groups){
  if(!exactKeys(r,["platform","language","channel","topic",...metrics])||!platforms.has(r.platform)||!languages.has(r.language)||!["comment","dm"].includes(r.channel)||!topics.has(r.topic)||!metrics.every(k=>count(r[k]))||r.observed_events===0||["exact_candidates","previously_answered","review_or_blocked","verified_public","verified_dm"].some(k=>r[k]>r.observed_events)||r.unresolved_actions>2*r.observed_events)throw Error("invalid aggregate row");
  const key=[r.platform,r.language,r.channel,r.topic].join("/");
  if(seen.has(key))throw Error("duplicate aggregate row");
  seen.add(key);
  for(const k of metrics){sums[k]+=r[k];if(!count(sums[k]))throw Error("aggregate overflow");}
 }
 if(metrics.some(k=>sums[k]!==report.counts[k]))throw Error("aggregate totals mismatch");
 return report;
}
const ideas={
 download:"Explain the verified download process.",install:"Explain installation on the supported device.",pricing:"Explain current verified subscription options.",product:"Explain what HSK AI does.",
 "education-review":"Identify a specific learner question from separately approved evidence; verify Mandarin examples before drafting.",
 "price-objection":"Explain the subscription value and verified free/trial options without inventing savings.",
 "technical-issue":"Show a verified troubleshooting step; confirm the actual issue before choosing a tutorial.",
 "private-payment-account":"Explain safe general account/payment support steps, not individual cases.",
 payments:"Explain the verified payment flow.",subscriptions:"Explain subscription and trial differences.",accounts:"Explain verified sign-in/account steps.",android:"Show the verified Android installation process.",pwa:"Show the verified iPhone/PWA installation process.",telegram:"Explain the current official Telegram access path.",general:"Clarify the actual repeated question with approved evidence before drafting."
};
// Three observed candidate events per locale/topic is a provisional signal, not three unique people or a performance claim.
export function proposeWeeklyContent(report,options={}){
 const r=validateSocialFeedback(report,{...options,days:7});
 const counts=new Map();
 for(const g of r.groups){
  if(!Object.hasOwn(ideas,g.topic))continue;
  const key=g.language+"/"+g.topic;
  const v=counts.get(key)??{language:g.language,topic:g.topic,observedCandidateEvents:0,platforms:new Set()};
  v.observedCandidateEvents+=g.exact_candidates;if(g.exact_candidates>0)v.platforms.add(g.platform);counts.set(key,v);
 }
 return [...counts.values()].filter(v=>v.observedCandidateEvents>=3).sort((a,b)=>b.observedCandidateEvents-a.observedCandidateEvents||a.language.localeCompare(b.language)||a.topic.localeCompare(b.topic)).slice(0,5).map(v=>({language:v.language,topic:v.topic,observedCandidateEvents:v.observedCandidateEvents,platforms:[...v.platforms].sort(),proposal:ideas[v.topic],window:r.window,coverage:r.coverage,decision:"proposal-only-owner-review",sourceObject:"private-social-feedback/v1/weekly/"+new Date(Date.parse(r.window.endExclusive)-day).toISOString().slice(0,10)+".json"}));
}
