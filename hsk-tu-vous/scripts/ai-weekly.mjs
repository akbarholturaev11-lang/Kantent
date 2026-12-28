import {evidence} from "./studio/learning.mjs";
import {optionalJson} from "./publication-control.mjs";
import path from "node:path";
import {productResult} from "./ai-outcomes.mjs";
import {usage} from "./ai-usage.mjs";
import {proposeWeeklyContent} from "./social-inbox-feedback.mjs";
import {readSupportFeedback} from "./ai-support-readback.mjs";

// Keep each window, format, platform and locale separate. Coverage is not lift.
export function coverage(posts){
  const rows=new Map(),windows={};
  for(const p of posts){
    windows[p.window]=(windows[p.window]??0)+1;
    const {contentType:format,language,platform,window,goalPrimaryMetric:metric}=p;
    const key=JSON.stringify([format,platform,language,window,metric]);
    const group=rows.get(key)??{format,platform,language,window,metric,total:0,known:0,unmapped:0,missing:0,invalidDenominator:0,unreported:0};
    group.total++;
    if(!p.sourceHash||!metric)group.unmapped++;
    else if(Number.isFinite(p[metric]))group.known++;
    else{
      group.missing++;
      if(metric.endsWith("Per1000Views")&&!(p.views>0))group.invalidDenominator++;
      else group.unreported++;
    }
    rows.set(key,group);
  }
  return {windows,byRoute:[...rows.values()].sort((a,b)=>b.missing-a.missing||b.total-a.total)};
}

export function candidateForExpert(posts,policy){
  const one=posts.filter(p=>p.contentType==="expert"&&p.sourceHash&&p.accountUsername&&p.durationBand&&p.contentId)
    .sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt))[0];
  if(!one)return null;
  return {format:"expert",topic:one.contentId,platform:one.platform,account:one.accountUsername,
    language:one.language,durationBand:one.durationBand,variable:"practical-example-in-first-frame",
    primary:one.goalPrimaryMetric,signal:policy.earlySignalWindow,decision:policy.primaryDecisionWindow,
    minPerArm:policy.minimumPostsPerFormat,minViews:policy.minimumViewsPerPost,
    stop:["missing-exact-window","different-cohort","assignment-conflict","quality-regression"],
    stage:"proposal-only",changesCalendar:false};
}

export function weeklyEvidence(root,analysis,policy,now,language="all",support=null){
  support??=readSupportFeedback(root,now);
  const posts=analysis.posts.filter(p=>language==="all"||language===p.language);
  const {windows,byRoute}=coverage(posts);
  const missing=byRoute.find(r=>r.missing);
  let idea=null;
  if(support){
    const candidates=proposeWeeklyContent(support.report,support.validation);
    idea=candidates.find(x=>language==="all"||language===x.language)??null;
  }
  const products=["shop","hsk-ai"].map(p=>language==="all"?productResult(root,p,now):
    {product:p,outcome:null,reason:"no-language-bound-aggregate"});
  const next=missing?{action:"verify-provider-field",metric:missing.metric,platform:missing.platform,
    language:missing.language,format:missing.format,missing:missing.missing,total:missing.total}:
    {action:"collect-matched-windows",window:policy.primaryDecisionWindow};
  const mapped=posts.filter(p=>p.sourceHash).length;
  const [shop,hsk]=products.map(p=>p.outcome);
  const lines=[
    "Manba "+mapped+"/"+posts.length+" · "+(windows[policy.primaryDecisionWindow]??0)+" ta aniq "+policy.primaryDecisionWindow+" oyna.",
    "Dars "+(hsk?.firstLesson??"—")+" · D7 "+(hsk?.d7??"—")+" · Pro "+(hsk?.firstPro??"—")+" · SHOP marjasi "+
      (shop?.marginMinor==null?"—":(shop.marginMinor/100).toFixed(2)+" TJS"),
    missing?missing.platform+" "+missing.language+" · "+missing.metric+" uchun "+missing.missing+"/"+missing.total+" qiymat yetishmaydi. Avval shu manbani tekshirish.":
      "Qaror uchun teng "+policy.primaryDecisionWindow+" guruhlarni tekshirish.",
  ];
  const receipts=optionalJson(path.join(root,"content/feedback/publications.json"))?.records??[];
  const editorial=evidence(posts,receipts,products);
  return {lines,windows,byRoute,products,editorial,usage:usage(root,language,now),next,idea,
    supportStatus:support?"validated":"unavailable",discovery:{enabled:policy.discoveryPilot?.enabled===true,
      mode:policy.discoveryPilot?.mode??null,countsAsFixedWindow:false},
    candidate:candidateForExpert(posts,policy),decision:"no-automatic-winner",calendarChanged:false};
}
