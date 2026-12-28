import path from "node:path";
import {checkpointReadback} from "./ai-background.mjs";
import {productResult} from "./ai-outcomes.mjs";
import {weeklyEvidence} from "./ai-weekly.mjs";
import {usage} from "./ai-usage.mjs";
import {fileURLToPath,pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {parseOwnerCommand} from "./ai-command-intent.mjs";
import {commandIntent,current,setPause,claim,checkpoint,reconcileWeek} from "./ai-operations.mjs";
import {readJson} from "./publication-control.mjs";
import {weekPlan,nextWeekStart} from "./weekly-autopilot.mjs";
import {dateInTimezone} from "./self-improvement-check.mjs";
import {analyzeObservations,loadObservations} from "./feedback-analyzer.mjs";
import {inspectStudioCapabilities} from "./studio/mcp-bridge.mjs";

const ROOT=fileURLToPath(new URL("../",import.meta.url));
const content=(root,name)=>readJson(path.join(root,"content",name+".json"));
export function nextWeek(root,now){
  return nextWeekStart(dateInTimezone(now,content(root,"calendar").timezone));
}

export async function control(root,input,options={}){
  return executeControl(root,commandIntent(input),options);
}
// Private child only: startup proof is supplied solely by the verified job
// supervisor, not from public MCP tool arguments. No claim of a direct quote.
export async function controlAuthorizedAgent(root,input){
  const job=process.env.KANTENT_DELEGATED_CONTROL_JOB_DIGEST;
  const expected=process.env.KANTENT_DELEGATED_CONTROL_COMMAND_DIGEST;
  if(!/^[a-f0-9]{64}$/.test(job??"")||!/^[a-f0-9]{64}$/.test(expected??"")||
     input?.source!=="authorized-owner-agent"||input.jobDigest!==job||
     typeof input.command!=="string"||
     createHash("sha256").update(JSON.stringify([job,input.command])).digest("hex")!==expected)
    throw Error("Verified private owner-agent control required");
  const now=new Date();
  return {...await executeControl(root,parseOwnerCommand(input.command),{now}),observedAt:now.toISOString()};
}
async function executeControl(root,intent,{now=new Date(),plan=weekPlan}={}){

  if(["pause","resume"].includes(intent.action))return setPause(root,intent);
  const state=current(root);
  if(intent.action==="status")return {...intent,paused:state.paused,
    usage:usage(root,intent.language,now),checked:Object.values(state.jobs).filter(j=>j.status==="done").length,spend:null,
    studio:inspectStudioCapabilities(root,{now}).stages};
  if(intent.action==="analytics"){
    const metrics=analyzeObservations(loadObservations(path.join(root,"content/feedback/observations")),
      content(root,"hook-lab").policy,{asOf:now});
    const posts=metrics.posts.filter(p=>intent.language==="all"||p.language===intent.language);
    const report=weeklyEvidence(root,metrics,content(root,"hook-lab").policy,now,intent.language);
    return {...intent,lines:report.lines,next:report.next,windows:report.windows,observations:metrics.observationCount,posts:posts.length,
      mapped:posts.filter(p=>p.sourceHash).length,decision:metrics.decision,
      products:report.products};
  }
  if(intent.action!=="week")return {...intent,...(intent.language==="all"?productResult(root,intent.project,now):
    {outcome:null,reason:"no-language-bound-aggregate"})};
  const weekStart=nextWeek(root,now);
  const week=plan({root,now,weekStart});
  const slots=[];
  for(const day of week.days){
    if(!day.items?.length){slots.push({date:day.date,stage:"source-required"});continue;}
    for(const item of day.items)for(const [language,info] of Object.entries(item.languages)){
      if(intent.language!=="all"&&language!==intent.language)continue;
      const v={...info,targets:info.targets.filter(t=>t.auto)};
      const lease=await claim(root,{id:[weekStart,item.id],language,input:[day.date,item.sourceReady,v]});
      let result=lease.result;
      if(lease.status==="claimed"){
        await checkpoint(root,lease,"sources");
        const booked=v.targets.filter(t=>t.zernioPostId).length;
        const stage=!item.sourceReady?"source-required":!v.targets.length?"no-routes":
          booked===v.targets.length?"receipt-check":booked?"reconcile-partial":
          v.targets.every(t=>t.video&&t.coverReady)?"qa-required":"prepare-required";
        result=await checkpoint(root,lease,"inventory",{stage,booked,total:v.targets.length});
      }
      slots.push({date:day.date,id:item.id,language,...(result??{stage:lease.status})});
    }
  }
  const counts={};
  for(const item of slots)counts[item.stage]=(counts[item.stage]??0)+1;
  return {...intent,weekStart,counts,professionalGaps:week.professionalCoverage?.gaps?.length,
    next:slots.filter(x=>!["paused","receipt-check"].includes(x.stage)).slice(0,3),
    additionalExpert:week.additionalExpert?.filter(x=>!state.paused.includes(x.language)&&(intent.language==="all"||x.language===intent.language))
      .map(({id,language,date,stage})=>({id,language,date,stage}))??[],
    expertGate:week.fourthFormat?.dispatchGate??null,mode:"inventory",remotePostsChanged:false};
}

if(import.meta.url===pathToFileURL(process.argv[1]??"").href){
  const [cmd,arg,start]=process.argv.slice(2);
  if(cmd==="feedback-check"){
    const result=await checkpointReadback(ROOT,{source:"local-feedback",snapshot:readJson(arg),
      registry:content(ROOT,"feedback/publications"),start:start??nextWeek(ROOT,new Date())});
    if(result.notify)console.log(JSON.stringify(result));
    else if(result.status!=="unchanged"&&result.status!=="checked")process.exitCode=2;
  }else if(cmd==="readback"){
    const data=readJson(arg);
    const report=reconcileWeek(content(ROOT,"feedback/publications"),data,start??nextWeek(ROOT,new Date()));
    const {rows,exceptions,...summary}=report;
    const count=arr=>arr.reduce((map,r)=>({...map,[r.status]:(map[r.status]??0)+1}),{});
    console.log(JSON.stringify({...summary,states:count(rows),older:count(exceptions)}));
  }else if(cmd==="owner"){
    console.log(JSON.stringify(await control(ROOT,{source:"owner",command:arg})));
  }else throw Error("Expected owner <command> or readback <snapshot> [week-start]");
}
