/** Owner-choice frame handoff. Local files only; never calls an image API. */
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {framePrompt,validateArtManifest} from "./generate-lesson-art.mjs";
import {reviewLessonArt} from "./review-lesson-art.mjs";
import {addCalendarDays,calendarWeekday} from "./content-schedule.mjs";
import {configuredLanguages} from "./language-context.mjs";
import {liveEventActive,liveEventPolicy} from "./live-event-plan.mjs";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const read=async file=>JSON.parse(await fs.readFile(file,"utf8"));
const maybe=async file=>{try{return await read(file)}catch(error){if(error.code==="ENOENT")return null;throw error}};
const idCheck=id=>{if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id??""))throw Error("Invalid content or asset ID.");return id};
const readManifest=async(root,id)=>validateArtManifest(await read(path.join(root,"content","lesson-art",idCheck(id)+".json")));

/** Keep every passing image; visual-pending is inspection, not regeneration. */
export function handoffRows(manifest,review,rejections=[]) {
 const byName=new Map(review.frames.map(f=>[f.name,f]));
 const rows=[];
 for(const asset of manifest.assets){
  const f=byName.get(asset.name);
  if(!f)throw Error("Missing review result for "+asset.name);
  if(!f.failures.length&&f.visual)continue;
  const matches=rejections.filter(r=>r.episodeId===manifest.episodeId&&r.name===asset.name);
  if(matches.length>1)throw Error("Duplicate rejected frame entry.");
  const reject=matches[0];
  if(reject&&(!f.sha256||reject.sha256!==f.sha256||typeof reject.reason!=="string"||!reject.reason.trim()||typeof reject.correctedPrompt!=="string"||reject.correctedPrompt.trim().length<30))throw Error("Rejection must bind exact rejected frame hash, reason and corrected prompt.");
  // A missing provenance/visual confirmation alone is not proof a new image is needed.
  const failed=f.failures.filter(x=>!/^no provenance record|^provenance SHA-256|^prompt changed since/.test(x));
  const state=!f.sha256?"missing":reject||failed.length?"rejected":"inspect-existing";
  rows.push({asset,state,reason:[...f.failures,...(reject?[reject.reason]:[]),...(!f.visual?["visual confirmation pending"]:[])].join("; "),correctedPrompt:reject?.correctedPrompt??null});
 }
 return rows;
}

async function protectedContent(root,id){
 const ledger=await maybe(path.join(root,"content","feedback","publications.json"));
 if(ledger&&(!Array.isArray(ledger.records)))throw Error("Invalid publication ledger.");
 if(ledger?.records.some(r=>r.content?.id===id))return true;
 const old=await maybe(path.join(root,"content","published-posts.json"));
 if(old&&(!Array.isArray(old.records)))throw Error("Invalid published-posts registry.");
 if(old?.records.some(r=>r.episodeId===id))return true;
 const reviewPaths=configuredLanguages().flatMap(l=>[
   path.join(root,"review",id,...(l==="ru"?[]:[l])),
   path.join(root,"review","promos",id,l),
 ]);
 for(const base of reviewPaths){
  if(await maybe(path.join(base,"approval.json")))return true;
  if(await maybe(path.join(base,"publications.json")))return true;
  const status=await maybe(path.join(base,"status.json"));
  if(/owner-approved|^zernio-|^published/.test(status?.stage??""))return true;
 }
 return false;
}

/** Build one file from the canonical manifests. This does not authorize spending. */
export async function buildHandoff({ids,out,rejections=[],root=ROOT}){
 const visualSystem=await maybe(path.join(root,"content","visual-system.json"));
 const calendar=await maybe(path.join(root,"content","calendar.json"));
 const livePolicy=visualSystem?.liveEventMotion?liveEventPolicy(visualSystem):null;
 const lines=["# HSK AI frame handoff","","Owner choice: supply the listed images, or explicitly approve paid OpenRouter for this batch. Silence is not approval.","Only text-free backgrounds. No invented product screenshots or characters. Existing references must be supplied for continuity.",""];
 let requested=0,inspection=0,blockers=0;
 for(const id of [...new Set(ids)]){
  idCheck(id);lines.push("## "+id,"");
  if(await protectedContent(root,id)){lines.push("Protected approval/publication history — do not regenerate or replace shared frames.","");continue;}
  const item=calendar?.items?.find(x=>x.id===id);
  const tailDate=id.match(/(\d{4})(\d{2})(\d{2})$/)?.slice(1).join("-")??null;
  const date=item?.date??tailDate;
  if(livePolicy&&date&&liveEventActive({date},livePolicy)){
   lines.push("Live-event motion active from "+livePolicy.effectiveFromDate+" — author content/live-events/"+id+".<lang>.json (with cover); no generated lesson-art frames required.","");
   continue;
  }
  let manifest;
  try{manifest=await readManifest(root,id)}catch(error){if(error.code!=="ENOENT")throw error;lines.push("No art manifest yet: continue the existing production sequence for this item; do not request or invent a frame before its plan is ready.","");blockers++;continue;}
  if(manifest.episodeId!==id)throw Error("Manifest identity mismatch.");
  if(root!==ROOT)throw Error("Real QA must use the current project checkout.");
  const review=await reviewLessonArt(id);
  const rows=handoffRows(manifest,review,rejections);
  if(!rows.length){lines.push("All existing frames passed — no image requested.","");continue;}
  for(const row of rows){
   const {asset,state,reason,correctedPrompt}=row;
   const file="public/lesson-art/"+id+"/"+asset.name+".jpg";
   if(state==="inspect-existing"){inspection++;lines.push("### "+id+"/"+asset.name+" — inspect existing",file,reason,"No regeneration requested until the agent has actually inspected it.","");continue;}
   requested++;
   const {prompt}=await framePrompt(manifest,asset);
   lines.push("### "+id+"/"+asset.name+" — "+state,"Target: "+file,"Aspect ratio: "+asset.aspectRatio,"References: "+(asset.references??[]).map(n=>"public/lesson-art/"+id+"/"+n+".jpg").join(", "),reason,"","Exact canonical prompt:","",prompt,"");
   if(correctedPrompt)lines.push("Correction for rejected frame (in addition to all canonical constraints):",correctedPrompt,"");
  }
 }
 lines.splice(2,0,"Requested images: "+requested+"; existing images awaiting inspection: "+inspection+"; unresolved manifest checks: "+blockers,"");
 await fs.mkdir(path.dirname(out),{recursive:true});
 await fs.writeFile(out,lines.join("\n")+"\n");
 return {out,requested,inspection,blockers};
}

/** Import a staged owner image, never replace accepted or protected shared art. */
export async function importOwnerFrame({id,name,source,root=ROOT}){
 idCheck(id);idCheck(name);
 if(await protectedContent(root,id))throw Error("Protected approved/published content: do not replace shared art.");
 const manifest=await readManifest(root,id);
 if(manifest.episodeId!==id)throw Error("Manifest identity mismatch.");
 const asset=manifest.assets.find(a=>a.name===name);
 if(!asset)throw Error("Unknown frame ID for this content.");
 const dir=path.join(root,"public","lesson-art",id);
 const target=path.join(dir,name+".jpg"),provFile=path.join(dir,"provenance.json");
 const provenance=await maybe(provFile)??{episodeId:id,assets:{}};
 if(provenance.episodeId!==id||!provenance.assets||typeof provenance.assets!=="object")throw Error("Invalid frame provenance.");
 const current=await fs.readFile(target).catch(e=>{if(e.code==="ENOENT")return null;throw e});
 const old=provenance.assets[name];
 const report=await maybe(path.join(root,"review",id,"lesson-art-review.json"));
 if(current&&(old?.visual?.sha256===sha(current)||report?.frames?.some(f=>f.name===name&&f.visual?.sha256===sha(current))))throw Error("Accepted frame cannot be replaced.");
 if(path.resolve(source)===path.resolve(target))throw Error("Supply an independent staged input file.");
 const input=await fs.readFile(source);
 if(!input.length||input.length>30*1024*1024)throw Error("Invalid input image size.");
 if(!((input[0]===255&&input[1]===216)||input.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||(input.toString("ascii",0,4)==="RIFF"&&input.toString("ascii",8,12)==="WEBP")))throw Error("Supply JPEG, PNG or WebP image bytes.");
 const {prompt}=await framePrompt(manifest,asset);
 const tmp=await fs.mkdtemp(path.join(path.dirname(path.resolve(source)),".hsk-import-"));
 try{
  const jpg=path.join(tmp,"frame.jpg");
  const inputFile=path.join(tmp,"input-image");await fs.writeFile(inputFile,input);
  execFileSync("ffmpeg",["-v","error","-nostdin","-i",inputFile,"-frames:v","1","-q:v","2",jpg],{stdio:["ignore","ignore","pipe"],timeout:60000});
  const [w,h]=execFileSync("ffprobe",["-v","error","-select_streams","v:0","-show_entries","stream=width,height","-of","csv=p=0",jpg],{timeout:30000}).toString().trim().split(",").map(Number);
  const [aw,ah]=asset.aspectRatio.split(":").map(Number);
  if(!w||!h||Math.abs(w/h-aw/ah)>0.03||Math.max(w,h)<(asset.aspectRatio==="1:1"?512:1500))throw Error("Image does not meet the frame aspect ratio/resolution.");
  const gray=execFileSync("ffmpeg",["-v","error","-nostdin","-i",jpg,"-vf","scale=32:32,format=gray","-f","rawvideo","-"],{timeout:30000});
  const mean=gray.reduce((a,b)=>a+b,0)/gray.length;
  if(Math.sqrt(gray.reduce((a,b)=>a+(b-mean)**2,0)/gray.length)<8)throw Error("Blank or near-flat image.");
  const bytes=await fs.readFile(jpg);
  // Recheck immediately before writing. Preserve rejected bytes separately.
  if(await protectedContent(root,id))throw Error("Content became protected during import.");
  const latest=await fs.readFile(target).catch(e=>{if(e.code==="ENOENT")return null;throw e});
  if((latest?sha(latest):null)!==(current?sha(current):null))throw Error("Frame changed during import.");
  await fs.mkdir(dir,{recursive:true});
  if(current){
   const rejected=path.join(root,"review",id,"rejected-owner-frames");
   await fs.mkdir(rejected,{recursive:true});
   await fs.writeFile(path.join(rejected,name+"-"+sha(current)+".jpg"),current);
  }
  // This is a source binding, not a claim that the owner used a specific model or exact prompt.
  provenance.assets[name]={file:name+".jpg",provider:"owner-supplied",promptSha256:sha(prompt),references:asset.references??[],characters:[],sha256:sha(bytes),rawSha256:sha(input),recordedAt:new Date().toISOString()};
  await fs.writeFile(target,bytes);
  await fs.writeFile(provFile,JSON.stringify(provenance,null,2)+"\n");
  return {id,name,sha256:sha(bytes),state:"visual-review-required"};
 }finally{await fs.rm(tmp,{recursive:true,force:true});}
}

async function main(){
 const [mode,...args]=process.argv.slice(2);
 if(mode==="import"){
  if(args.length!==3)throw Error("Usage: import <id> <asset> <staged-image>");
  console.log(await importOwnerFrame({id:args[0],name:args[1],source:args[2]}));return;
 }
 const opt=args.indexOf("--rejections");let rejections=[];
 if(opt>=0){if(opt!==args.length-2)throw Error("--rejections must be followed by one JSON file");rejections=await read(args[opt+1]);args.splice(opt,2);if(!Array.isArray(rejections))throw Error("Rejections must be an array.");}
 let ids,out;
 if(mode==="week"){
  const start=args[0];if(args.length!==1||calendarWeekday(start)!=="MO")throw Error("Supply a Monday date.");
  const dates=Array.from({length:7},(_,i)=>addCalendarDays(start,i));
  const cal=await read(path.join(ROOT,"content","calendar.json"));
  ids=cal.items.filter(x=>dates.includes(x.date)).map(x=>x.id);
  if(!ids.length)throw Error("No calendar items for this week.");
  out=path.join(ROOT,"review","autopilot",start,"frame-prompts.md");
 }else if(mode==="episodes"&&args.length){ids=args;out=path.join(ROOT,"review","frame-handoff","frame-prompts.md");}
 else throw Error("Usage: week <Monday> [--rejections <file.json>] | episodes <id> ... [--rejections <file.json>] | import <id> <asset> <staged-image>");
 console.log(await buildHandoff({ids,out,rejections}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
