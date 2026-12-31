import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditPlanningBuffer, isDraftReady, dateInTimezone } from './self-improvement-check.mjs';
import { proposeSeries } from './series-plan.mjs';
import {editorialPlan} from './studio/editorial.mjs';
import { readDiscoveryWeek } from './viral-plan.mjs';
import { planScenarioWeek } from './studio/scenario.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const names = ['SU','MO','TU','WE','TH','FR','SA'];
const pattern = /^\d{4}-\d{2}-\d{2}$/;
function utcDate(s) {
  if(!pattern.test(s)) throw Error('Expected YYYY-MM-DD date');
  const d=new Date(s+'T12:00:00Z');
  if(Number.isNaN(+d)||d.toISOString().slice(0,10)!==s) throw Error('Invalid calendar date '+s);
  return d;
}
function followingDay(s) {
  const d=utcDate(s); d.setUTCDate(d.getUTCDate()+1); return d.toISOString().slice(0,10);
}
export function proposeBuffer(calendar, {today, episodeIsReady=()=>true}={}) {
  if(!Array.isArray(calendar?.planningWeekdays)||new Set(calendar.planningWeekdays).size!==calendar.planningWeekdays.length||
     calendar.planningWeekdays.length!==calendar.cadencePerWeek ||
     calendar.planningWeekdays.some(d=>!names.includes(d))) throw Error('Invalid calendar planningWeekdays or cadencePerWeek');
  const audit=auditPlanningBuffer(calendar,{today,episodeIsReady});
  if(audit.weeklyCoverage) {
    const repair=audit.missing.filter(item=>item.existing&&!item.blocked).map(item=>({
      type:'repair-existing-plan',date:item.date,id:item.id,contentType:item.contentType,reason:item.reason}));
    const propose=audit.missing.filter(item=>!item.existing&&!item.blocked).map(item=>({
      type:'author-new-script',date:item.date,contentType:item.contentType,...(item.series?{series:item.series}:{}),
      requiresVerifiedLearningFacts:item.contentType!=='advertisement',requiresProductEvidence:item.contentType==='advertisement',
      requiresDefaultProductionLanguages:true,ctaSource:'selected-language-cta-lab',status:'planned'}));
    return {date:today,timeZone:calendar.timezone,weeklySchedule:calendar.weeklySchedule,buffer:audit,repair,propose,
      blocked:audit.missing.filter(item=>item.blocked),writeDestination:'main',mustWriteToFeatureBranch:false,
      publishedMediaChangeAllowed:false,proposalsAreScripts:false,publicationAuthorized:false,
      note:'Author complete source-checked drafts and independent language-specific scripts for each typed slot before calendar registration. Register both serial parts together; never create placeholders or claim social scheduling.'};
  }
  const repair=audit.missing.map(x=>({type:'repair-existing-plan',date:x.date,id:x.id,reason:x.reason,
    ...(x.languages ? { languages: x.languages } : {})}));

  const count=Math.max(0,audit.shortfallToTarget-repair.length);
  const occupied=new Set(calendar.items.map(x=>x.date));
  const allDates=[today,...calendar.items.map(x=>x.date).filter(x=>pattern.test(x))].sort();
  let cursor=allDates.at(-1);
  const propose=[];
  for(let checked=0;propose.length<count && checked<366;checked++){
    cursor=followingDay(cursor);
    if(calendar.planningWeekdays.includes(names[utcDate(cursor).getUTCDay()]) && !occupied.has(cursor)){
      propose.push({type:'author-new-script',date:cursor,requiresVerifiedLearningFacts:true,requiresHookExperiment:true,ctaSource:'content/cta-lab.json',status:'planned'});
    }
  }
  if(propose.length!==count)throw Error('Failed to propose enough calendar dates within one year');
  return {date:today,timeZone:calendar.timezone,buffer:audit,repair,propose,
    writeDestination:'main',mustWriteToFeatureBranch:false,publishedMediaChangeAllowed:false,proposalsAreScripts:false,
    note:'Date suggestions only. Author full, verified, CTA-free source JSON before registering a new calendar item.'};
}
export function reservePlan(calendar,{projectRoot=root,today,now=new Date(),episodeIsReady=()=>true}={}) {
  const plan=proposeBuffer(calendar,{today,episodeIsReady});
  const discoveryWeek=readDiscoveryWeek({projectRoot,calendar,today,now});
  if(fs.existsSync(path.join(projectRoot,'content/studio/briefs.json'))){
    const {proposals,holds}=editorialPlan(projectRoot,now);
    plan.calendarProposals=proposals.map(p=>p.campaign);
    plan.campaignHolds=holds;
    plan.independentWriting=proposals.filter(p=>p.adaptation.action==="propose-trial").map(p=>({
      type:p.type,language:p.language,platform:p.route.platform,accountId:p.route.accountId,account:p.source?.account??null,
      opening:p.changed?p.script[0]:null,evidence:p.source?.postId??null,window:p.source?.window??null,
      adaptation:p.adaptation,trial:p.trial,proposalOnly:true
    }));
  }
  const scenarioWeek=planScenarioWeek({root:projectRoot,today,now});
  return {...plan,...(discoveryWeek?{discoveryWeek}:{}),...(scenarioWeek?{scenarioWeek}:{})};
}
export function runCli(args=process.argv.slice(2),dir=root) {
  let requested=null,json=false,seriesId=null,startDate=null,totalParts=null;
  for(let i=0;i<args.length;i++) {
    if(args[i]==='--date')requested=args[++i];
    else if(args[i]==='--json')json=true;
    else if(args[i]==='--series-id')seriesId=args[++i];
    else if(args[i]==='--start-date')startDate=args[++i];
    else if(args[i]==='--parts')totalParts=Number(args[++i]);
    else throw Error('Unknown option '+args[i]);
  }
  const calendar=JSON.parse(fs.readFileSync(path.join(dir,'content/calendar.json'),'utf8'));
  const today=requested||dateInTimezone(new Date(),calendar.timezone);
  const seriesRequested=args.some(arg=>['--series-id','--start-date','--parts'].includes(arg));
  const result=seriesRequested ? proposeSeries(calendar,{seriesId,startDate,totalParts,today}) :
    reservePlan(calendar,{projectRoot:dir,today,episodeIsReady:item=>isDraftReady(dir,item)});
  if(json)console.log(JSON.stringify(result,null,2));
  else if(seriesRequested)console.log('Series '+result.seriesId+': '+result.propose.map(x=>x.date).join(', ')+' (proposal only)');
  else {
    console.log('Buffer='+result.buffer.readyFutureEpisodes+', repairs='+result.repair.length+', future dates to author='+result.propose.map(x=>x.date).join(', '));
    for(const slot of result.discoveryWeek?.slots??[])if(slot.contentType==='lesson')console.log('Discovery ('+result.discoveryWeek.mode+') '+slot.date+': '+slot.action+' '+(slot.discoveryFormatId??''));
  }
  return 0; // returning a proposed plan is not an assertion that drafts have been created
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try{process.exitCode=runCli();}catch(e){console.error('Scenario buffer plan failed: '+e.message);process.exitCode=1;}
}
