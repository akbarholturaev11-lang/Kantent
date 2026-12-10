// Bounded read-only diagnostic. Never send, persist, mark read, or expose customer content.
import {pathToFileURL} from "node:url";
import {routes,resolveKey,probe} from "./social-inbox-probe.mjs";
import {readCommentedPosts,readPostComments,publicReplyStatus,readConversations,readMessages,latestInbound} from "./social-inbox-reader.mjs";
import {classify} from "./social-inbox-intent.mjs";

const limits=Object.freeze({requests:18,posts:3,conversations:3,pages:2,items:30});
const outcomes=["download","install","pricing","product","positive","education-review","review","skip"];
const blank=()=>Object.fromEntries(outcomes.map(x=>[x,0]));
const emptyChannel=()=>({coverage:"not-checked",scanned:0,answered:0,unknown:0,skipped:0,intents:blank()});
const allowedStatus=new Set(["sample-ok","partial","missing-key","conflicting-keys","account-unverified","transport-or-json-error","coverage-unverified","unverified-schema","account-mismatch","http-401","http-403","http-404","http-429","rate-limited","request-budget","not-supported"]);
const safeStatus=x=>allowedStatus.has(x)?x:"unverified";
const meta=new Set(["instagram","facebook"]);
const timestamp=x=>typeof x==="string"?Date.parse(x):NaN;
function addIntent(channel,text,lang){
  const intent=classify(text,lang);
  channel.intents[outcomes.includes(intent)?intent:"review"]++;
}
function boundedFetch(fetcher,limit){
  let n=0,rateLimited=false;
  const f=async(url,options)=>{
    if(rateLimited||n>=limit)return {ok:false,status:rateLimited?429:499};
    if(options?.method!=="GET"||options?.redirect!=="error")throw Error("read-only");
    n++;
    const result=await fetcher(url,options);
    if(result.status===429)rateLimited=true;
    return result;
  };
  return {fetcher:f,used:()=>n,limited:()=>rateLimited,exhausted:()=>n>=limit};
}
function label(route){
  // Only canonical owned account metadata; no provider-returned usernames or arbitrary strings.
  return {language:route.language,platform:route.platform,account:route.account,group:route.credentialGroup};
}
export async function scanRoute(route,{env=process.env,fetcher=fetch,now=Date.now()}={}){
  const result={...label(route),status:"not-checked",comments:emptyChannel(),dm:emptyChannel(),requests:0};
  const auth=resolveKey(route.credentialGroup,env);
  if(auth.status!=="ready"){result.status=safeStatus(auth.status);return result;}
  const b=boundedFetch(fetcher,limits.requests);
  const opts={fetcher:b.fetcher,maxPages:limits.pages};
  const since=new Date(now-7*86400000).toISOString();
  try{
    const health=await probe(route,env,b.fetcher);
    result.status=safeStatus(health.status);
    if(!["sample-ok","partial"].includes(health.status))return result;
    if(health.comments?.status==="sample-ok"&&!b.limited()){
      const posts=await readCommentedPosts(route,auth.key,{...opts,since});
      result.comments.coverage=posts.status==="complete"?"bounded-sample":"incomplete";
      if(posts.status==="complete"){
        for(const post of posts.items.slice(0,limits.posts)){
          if(b.limited()||b.exhausted())break;
          const thread=await readPostComments(route,post.id,auth.key,opts);
          if(thread.status!=="complete"){result.comments.unknown++;continue;}
          for(const c of thread.items.slice(0,limits.items)){
            if(b.limited()||b.exhausted())break;
            result.comments.scanned++;
            const t=timestamp(c.createdAt);
            if(!Number.isFinite(t)||t>now||t<now-7*86400000){result.comments.skipped++;continue;}
            const s=await publicReplyStatus(route,post.id,c,auth.key,opts);
            if(s==="answered")result.comments.answered++;
            else if(s==="skip")result.comments.skipped++;
            else if(s==="candidate"&&typeof c.text==="string")addIntent(result.comments,c.text,route.language);
            else result.comments.unknown++;
          }
        }
      }
    }else result.comments.coverage="incomplete";
    // Meta only: TikTok GET messages can change unread state. Do not read TikTok history.
    if(!meta.has(route.platform))result.dm.coverage="not-supported-or-unverified";
    else if(health.dm?.status==="sample-ok"&&!b.limited()&&!b.exhausted()){
      const list=await readConversations(route,auth.key,{...opts,updatedSince:since});
      result.dm.coverage=list.status==="complete"?"bounded-sample":"incomplete";
      if(list.status==="complete")for(const conversation of list.items.slice(0,limits.conversations)){
        if(b.limited()||b.exhausted())break;
        const history=await readMessages(route,conversation.id,auth.key,opts);
        result.dm.scanned++;
        if(history.status!=="complete"){result.dm.unknown++;continue;}
        const last=latestInbound(history.items);
        if(last.status==="answered")result.dm.answered++;
        else if(last.status==="candidate"){
          const t=timestamp(last.message.createdAt);
          if(!Number.isFinite(t)||t>now||now-t>=24*3600000)result.dm.skipped++;
          else addIntent(result.dm,last.message.message,route.language);
        }else result.dm.unknown++;
      }
    }else result.dm.coverage="incomplete";
  }catch{result.status="unverified";}
  finally{
    result.requests=b.used();
    if(b.limited())result.status="rate-limited";
    else if(b.exhausted())result.status="request-budget";
  }
  return result;
}
export async function dryRun({env=process.env,fetcher=fetch,now=Date.now(),accountRoutes=routes()}={}){
  const result=[],limited=new Set();
  for(const route of accountRoutes){
    if(limited.has(route.credentialGroup)){
      result.push({...label(route),status:"rate-limited",comments:emptyChannel(),dm:emptyChannel(),requests:0});continue;
    }
    const row=await scanRoute(route,{env,fetcher,now});result.push(row);
    if(row.status==="rate-limited")limited.add(route.credentialGroup);
  }
  return {schemaVersion:1,mode:"bounded-read-only-diagnostic",generatedAt:new Date(now).toISOString(),sent:0,coverage:"sample-not-backlog",limits:{...limits},accounts:result};
}
export function formatFeedback(report){
  // Output fixed vocabulary/counts only. Never echo raw provider results or draft text.
  const summary={sampled:0,unverified:0,rateLimited:0,requests:0,commentIntents:0,dmIntents:0,review:0};
  for(const a of report.accounts){
    if(a.comments.coverage==="bounded-sample"||a.dm.coverage==="bounded-sample")summary.sampled++;
    if(a.status!=="sample-ok"||a.comments.coverage!=="bounded-sample"||["incomplete","not-checked"].includes(a.dm.coverage))summary.unverified++;
    if(a.status==="rate-limited")summary.rateLimited++;
    summary.requests+=a.requests;
    for(const [channel,key] of [[a.comments,"commentIntents"],[a.dm,"dmIntents"]]){
      summary[key]+=Object.values(channel.intents).reduce((n,x)=>n+x,0);
      summary.review+=channel.intents.review+channel.intents["education-review"]+channel.unknown;
    }
  }
  return {mode:report.mode,coverage:report.coverage,sent:0,...summary};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const report=await dryRun();
    // The repository is public: only aggregate summary leaves process, not per-account inbox counts.
    console.log(JSON.stringify(formatFeedback(report),null,2));
    if(report.accounts.some(a=>a.status!=="sample-ok"||a.comments.coverage!=="bounded-sample"||["incomplete","not-checked"].includes(a.dm.coverage)))process.exitCode=1;
  }catch{console.error("Social inbox diagnostic failed safely");process.exitCode=1;}
}
