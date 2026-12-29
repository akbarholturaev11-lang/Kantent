/** Internal fixed historical reference render. No public tool, shell, TTS,
 * provider, publication, or arbitrary project/episode input. The supervisor
 * authenticates and verifies the approved manifest before calling this. */
import fs from "node:fs/promises";
import {constants} from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawn} from "node:child_process";
import {inspectReference} from "./reference-qametrics.mjs";

const SOURCE_REVISION="7a594c92e4e16d5ad056b58297da35a607328e49";
const ARCHIVE_REVISION="ec6afce3cc5255449b31fd53db58bdc82e830613";
const PROJECT_ROOT="/opt/kantent/reference/hsk-tu-vous";
const RELEASE_ROOT=path.dirname(PROJECT_ROOT);
const DEPENDENCIES=path.join(PROJECT_ROOT,"node_modules");
const CHROME="/app/hsk-tu-vous/node_modules/.remotion/chrome-headless-shell/linux64/chrome-headless-shell-linux64/chrome-headless-shell";
const CHROME_SHA="47e823e3a14b431ffa8dc88f97db6a854cd92e04800c01fc765c16a18d393d72";
const EPISODE="shenme-vs-zenme-taxi-20261209";
const REVIEW_BASE="review/"+EPISODE+"/instagram";
const INPUT_PATHS=Object.freeze({
  "authored.json":"content/episodes/"+EPISODE+".json",
  "production-episode.json":REVIEW_BASE+"/production-episode.json",
  "cue-timeline.json":REVIEW_BASE+"/cue-timeline.json",
  "captions.srt":REVIEW_BASE+"/captions.srt",
  "voice.mp3":"public/generated/"+EPISODE+"/instagram/voice.mp3",
  "video.mp4":REVIEW_BASE+"/video.mp4"
});
const INPUT_LIMITS=Object.freeze({"authored.json":1024*1024,"production-episode.json":1024*1024,"cue-timeline.json":2*1024*1024,"captions.srt":256*1024,"voice.mp3":4*1024*1024,"video.mp4":32*1024*1024});
const NAMES=Object.keys(INPUT_PATHS);
const HEX=/^[a-f0-9]{64}$/u;
const VARIANTS=new Set(["historical-off","historical-on"]);
const FIXED_ROOT=new Set(["package.json","package-lock.json","remotion.config.ts","tsconfig.json","eslint.config.mjs"]);
const REQUIRED_ASSETS=[
  "package.json","package-lock.json","remotion.config.ts","src/index.ts","src/EpisodeComposition.tsx","src/live-event/LiveEventTrack.tsx","src/live-event/CloudTypographyGate.tsx","src/live-event/theme.tsx","src/live-event/Stages.tsx","src/live-event/Scenes.tsx",
  "scripts/render-platform-videos.mjs","scripts/cloud-typography.mjs","scripts/cloud-typography-workspace.mjs","scripts/live-event-render.mjs","scripts/live-event-plan.mjs","scripts/cue-timeline.mjs","scripts/platform-exports.mjs",
  "content/visual-system.json","content/live-event-scenes.json","content/languages.json","content/publication-destinations.json","content/cta-lab.json","content/characters/hsk-ai-characters.json","content/live-events/"+EPISODE+".ru.json",INPUT_PATHS["authored.json"],"public/branding/hsk-ai-logo-1024.png","public/sfx/live/manifest.json"
];
const die=msg=>{throw Error("Historical reference: "+msg);};
const assert=(v,msg)=>{if(!v)die(msg);};
const sha=bytes=>crypto.createHash("sha256").update(bytes).digest("hex");
const abort=signal=>{if(signal?.aborted)die("aborted");};
const parseJson=raw=>{try{return JSON.parse(raw.toString("utf8"));}catch{die("invalid JSON document");}};
const canonical=p=>typeof p==="string"&&path.isAbsolute(p)&&path.normalize(p)===p&&!p.endsWith(path.sep)&&!p.includes("\0");
const under=(root,file)=>file.startsWith(root+path.sep);
const absent=async p=>{try{await fs.lstat(p);die("destination already exists");}catch(e){if(e.code!=="ENOENT")throw e;}};
async function realDirectory(p,priv=false){
  assert(canonical(p),"noncanonical directory");
  const s=await fs.lstat(p);
  assert(s.isDirectory()&&!s.isSymbolicLink()&&await fs.realpath(p)===p,"directory symlink or alias");
  if(priv)assert((s.mode&0o077)===0,"job directory is not private");
  return s;
}
async function regularFile(p,maxBytes){
  assert(canonical(p),"noncanonical file");
  const s=await fs.lstat(p);
  assert(s.isFile()&&!s.isSymbolicLink()&&await fs.realpath(p)===p&&s.nlink===1&&s.size>=0&&s.size<=maxBytes,"not an exclusive bounded regular file");
  return s;
}
async function fileDigest(file,maxBytes,signal){
  abort(signal);
  const before=await regularFile(file,maxBytes);
  const h=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const st=await h.stat();
    assert(st.ino===before.ino&&st.dev===before.dev&&st.size===before.size,"input identity changed");
    const hash=crypto.createHash("sha256");let bytes=0;
    for await(const chunk of h.createReadStream({autoClose:false})){abort(signal);hash.update(chunk);bytes+=chunk.length;assert(bytes<=maxBytes,"file exceeded declared bound");}
    const after=await h.stat();
    assert(bytes===st.size&&after.size===st.size&&after.ino===st.ino&&after.mtimeMs===st.mtimeMs,"input changed during read");
    return {bytes,sha256:hash.digest("hex")};
  }finally{await h.close();}
}
async function readJson(file,max){
  await regularFile(file,max);
  const raw=await fs.readFile(file);
  assert(raw.length<=max,"JSON exceeds bound");
  return {raw,value:parseJson(raw)};
}
export function parseApprovedManifest(raw){
  const x=parseJson(raw);
  assert(x&&x.schemaVersion===1&&x.state==="complete-private-reference-pack"&&x.sourceRevision===SOURCE_REVISION&&Array.isArray(x.files)&&x.files.length===NAMES.length,"unexpected historical approved manifest");
  assert(typeof x.sourceTreeClean==="boolean"&&x.verifiedEveryPart===true&&x.verifiedWholeMedia===true,"manifest lacks verified historical provenance");
  const result={};
  for(const f of x.files){
    assert(f&&NAMES.includes(f.name)&&!Object.hasOwn(result,f.name)&&f.relativePath===INPUT_PATHS[f.name],"unexpected reference manifest file");
    assert(Number.isSafeInteger(f.bytes)&&f.bytes>0&&f.bytes<=INPUT_LIMITS[f.name]&&HEX.test(f.sha256),"invalid approved file size or hash");
    result[f.name]={bytes:f.bytes,sha256:f.sha256};
  }
  assert(NAMES.every(n=>Object.hasOwn(result,n)),"reference manifest incomplete");
  return result;
}
function allowedRelative(p){
  if(typeof p!=="string"||p.length>320||!/^[-A-Za-z0-9._@+\/]+$/u.test(p)||p.startsWith("/")||path.posix.normalize(p)!==p)return false;
  const parts=p.split("/");
  if(parts.some(c=>!c||c==="."||c===".."||c.startsWith(".")||c==="node_modules"||/^(?:secrets?|credentials?|tokens?|passwords?)\.(?:json|txt|pem|key)$/iu.test(c)))return false;
  if(FIXED_ROOT.has(p))return true;
  if(!["src","scripts","content","public"].includes(parts[0])||parts.length<2)return false;
  return !(parts[0]==="public"&&["generated","review"].includes(parts[1]))&&parts[0]!=="review";
}
export function parseAssetManifest(raw){
  const x=parseJson(raw);
  assert(x&&x.version===1&&Array.isArray(x.files)&&x.files.length>0&&x.files.length<=2500,"invalid immutable asset manifest");
  const names=new Set(),files=[];let total=0;
  for(const f of x.files){
    assert(f&&allowedRelative(f.path)&&!names.has(f.path),"unexpected or duplicate immutable asset path");
    assert(Number.isSafeInteger(f.bytes)&&f.bytes>=0&&f.bytes<=64*1024*1024&&HEX.test(f.sha256),"invalid immutable asset size or digest");
    names.add(f.path);files.push({path:f.path,bytes:f.bytes,sha256:f.sha256});total+=f.bytes;
    assert(total<=512*1024*1024,"immutable source asset pack too large");
  }
  assert(REQUIRED_ASSETS.every(p=>names.has(p)),"required historical source or asset missing");
  // A file cannot be the ancestor of another file.
  for(const p of names)for(let q=path.posix.dirname(p);q!==".";q=path.posix.dirname(q))assert(!names.has(q),"asset parent file collision");
  return files;
}
export function parseReleaseDescriptor(raw,assetsRaw){
  const x=parseJson(raw);
  assert(x&&x.version===1&&x.sourceRevision===SOURCE_REVISION&&x.archiveRevision===ARCHIVE_REVISION&&x.assetsManifestSha256===sha(assetsRaw)&&Array.isArray(x.runtimeFiles)&&x.runtimeFiles.length<=10000,"unexpected immutable release descriptor");
  const runtime=new Map();
  for(const f of x.runtimeFiles){
    assert(f&&canonical(f.path)&&!runtime.has(f.path)&&Number.isSafeInteger(f.bytes)&&f.bytes>0&&HEX.test(f.sha256),"invalid runtime fingerprint");
    runtime.set(f.path,{bytes:f.bytes,sha256:f.sha256});
  }
  for(const p of [CHROME,"/usr/bin/ffmpeg","/usr/bin/ffprobe",process.execPath])assert(runtime.has(p),"required runtime executable fingerprint missing");
  assert(runtime.get(CHROME).sha256===CHROME_SHA,"unexpected pinned Chrome fingerprint");
  return runtime;
}
const equalDigest=(a,b)=>a.bytes===b.bytes&&a.sha256===b.sha256;

async function copyVerified(from,to,expected,signal){
  abort(signal);
  const before=await fileDigest(from,expected.bytes,signal);
  assert(equalDigest(before,expected),"input/content hash mismatch");
  await fs.mkdir(path.dirname(to),{recursive:true,mode:0o700});
  await fs.copyFile(from,to,constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE);
  const actual=await fileDigest(to,expected.bytes,signal);
  assert(equalDigest(actual,expected),"copied file hash mismatch");
}
export async function verifyLiveSfx(sandbox,files,signal){
  const {value}=await readJson(path.join(sandbox,"public/sfx/live/manifest.json"),1024*1024);
  // Compare with the signed archive, never the size of another project's SFX set.
  const directory="public/sfx/live/";
  const names=files.filter(f=>f.path.startsWith(directory)&&f.path!==directory+"manifest.json")
    .map(f=>f.path.slice(directory.length));
  assert(names.length>0 && value.files && !Array.isArray(value.files) &&
    Object.keys(value.files).length===names.length && names.every(n=>Object.hasOwn(value.files,n)),
    "unexpected original SFX manifest");
  const assetMap=new Map(files.map(f=>[f.path,f]));
  for(const [name,digest] of Object.entries(value.files)){
    assert(/^[A-Za-z0-9_.-]+$/u.test(name)&&HEX.test(digest),"bad SFX manifest file");
    const rel="public/sfx/live/"+name,entry=assetMap.get(rel);
    assert(entry?.sha256===digest,"original SFX hash manifest mismatch");
    const result=await fileDigest(path.join(sandbox,rel),entry.bytes,signal);
    assert(equalDigest(result,entry),"original SFX verified file mismatch");
  }
}
/** Bounded no-shell process runner. Kill only this job's own process group on
 * abort or excess output. Child logs remain in memory, not public/preview QA. */
function runProcess(binary,args,{cwd,env,signal,maxBytes=1024*1024}){
  assert([process.execPath,"/usr/bin/ffmpeg","/usr/bin/ffprobe",CHROME].includes(binary),"unsupported executable");
  assert(Array.isArray(args)&&args.every(a=>typeof a==="string"&&!a.includes("\0")),"invalid argv");
  abort(signal);
  return new Promise((resolve,reject)=>{
    const child=spawn(binary,args,{cwd,env,detached:true,stdio:["ignore","pipe","pipe"]});
    const buffers={stdout:[],stderr:[]};let bytes=0,failure=null,timer=null,settled=false;
    const kill=()=>{
      if(!child.pid)return;
      try{process.kill(-child.pid,"SIGTERM");}catch{}
      timer??=setTimeout(()=>{try{process.kill(-child.pid,"SIGKILL");}catch{}},1500);
      timer.unref?.();
    };
    const onAbort=()=>{failure??=Error("Historical reference: aborted");kill();};
    signal.addEventListener("abort",onAbort,{once:true});
    if(signal.aborted)onAbort();
    const take=(which,chunk)=>{
      bytes+=chunk.length;
      if(bytes>maxBytes){failure??=Error("Historical reference: subprocess output exceeded bound");kill();return;}
      if(!failure)buffers[which].push(chunk);
    };
    child.stdout.on("data",v=>take("stdout",v));child.stderr.on("data",v=>take("stderr",v));
    child.once("error",()=>{failure??=Error("Historical reference: subprocess start failed");});
    child.once("close",code=>{
      if(settled)return;settled=true;
      signal.removeEventListener("abort",onAbort);
      if(timer){clearTimeout(timer);if(failure&&child.pid)try{process.kill(-child.pid,"SIGKILL");}catch{}}
      if(failure||code!==0){
        if(child.pid)try{process.kill(-child.pid,"SIGKILL");}catch{}
        reject(failure??Error("Historical reference: subprocess failed ("+(code??"signal")+")"));
      }
      else resolve({stdout:Buffer.concat(buffers.stdout),stderr:Buffer.concat(buffers.stderr).toString("utf8")});
    });
  });
}

/* This source is fixed, written exclusively into each attempt's private source
 * sandbox; the outer worker launches it with an environment allowlist and its
 * own process group. No arbitrary input script or executable accepted. */
const CHILD_SOURCE=`import fs from "node:fs/promises";
import path from "node:path";
import {spawn} from "node:child_process";
import {renderSharedPlatformVideos} from "./scripts/render-platform-videos.mjs";
import {sharedRenderRanges} from "./scripts/platform-exports.mjs";
import {assertCueTimelineMatches} from "./scripts/cue-timeline.mjs";
const root=process.cwd(),variant=process.argv[2],attempt=process.argv[3];
if(!["historical-off","historical-on"].includes(variant)||!/^[a-f0-9]{32}$/.test(attempt))throw Error("invalid fixed reference arm");
const id="shenme-vs-zenme-taxi-20261209",source=path.join(root,"review",id,"instagram");
const episode=JSON.parse(await fs.readFile(path.join(source,"production-episode.json"),"utf8")),cueTimeline=JSON.parse(await fs.readFile(path.join(source,"cue-timeline.json"),"utf8"));
if(episode.id!==id||episode.languageCode!=="ru-RU"||episode.audioSrc!=="generated/"+id+"/instagram/voice.mp3")throw Error("invalid historical reference episode");
assertCueTimelineMatches(episode,cueTimeline,30);
const ranges=sharedRenderRanges(episode);
if(ranges.totalFrames!==878||JSON.stringify(ranges.body)!=="[0,719]"||JSON.stringify(ranges.ending)!=="[720,877]")throw Error("invalid historical reference frame ranges");
const directory=path.join(root,"review",".cloud-typography-v1",attempt);
const execute=args=>new Promise((resolve,reject)=>{
  if(!Array.isArray(args)||!args.every(a=>typeof a==="string"))return reject(Error("invalid renderer argv"));
  const tool=args[0];
  if(!["ffmpeg","ffprobe","render"].includes(tool))return reject(Error("unsupported renderer subprocess"));
  const binary=tool==="render"?path.join(root,"node_modules",".bin","remotion"):"/usr/bin/"+tool;
  const argv=tool==="render"?args:args.slice(1);
  const child=spawn(binary,argv,{cwd:root,stdio:["ignore","pipe","pipe"]});
  let bytes=0,exceeded=false;const chunks=[];
  const receive=(data,keep)=>{bytes+=data.length;if(bytes>2*1024*1024){exceeded=true;child.kill("SIGTERM");return;}if(keep)chunks.push(data);};
  child.stdout.on("data",d=>receive(d,true));child.stderr.on("data",d=>receive(d,false));
  child.on("error",()=>reject(Error("renderer subprocess start failed")));
  child.on("close",code=>exceeded||code!==0?reject(Error("renderer subprocess failed")):resolve(Buffer.concat(chunks).toString("utf8")));
});
await renderSharedPlatformVideos({episodes:{instagram:episode},outputs:{instagram:path.join(directory,"artifacts","instagram.mp4")},workDir:path.join(directory,"work"),cueTimeline,isolatedTypographyReview:true,typographyProfile:variant==="historical-on"?"cloud-ofl-review-v1":undefined,renderOptions:["--concurrency=2","--log=error"],execute,log:()=>{}});
`;
// Narrow pinned Remotion loopback binding: prevents private asset service from
// binding publicly; no OS/network/security override and no package edits.
const LOOPBACK_SOURCE=`const p=require(process.cwd()+"/node_modules/@remotion/renderer/dist/port-config.js");
p.getPortConfig=()=>({host:"127.0.0.1",hostsToTry:["127.0.0.1"]});\n`;

export async function renderReference({projectRoot,inputDir,outputDir,variant,signal}){
  assert(projectRoot===PROJECT_ROOT,"only the immutable historical release is supported");
  assert(VARIANTS.has(variant),"unsupported historical variant");
  assert(signal instanceof AbortSignal,"supervisor AbortSignal required");
  abort(signal);
  assert(process.versions.node==="22.24.0","unexpected Node runtime");
  await realDirectory(projectRoot);const inputIdentity=await realDirectory(inputDir,true),outputIdentity=await realDirectory(outputDir,true);
  const jobRoot=path.dirname(outputDir);
  assert(path.dirname(inputDir)===jobRoot&&inputDir!==outputDir&&jobRoot!==projectRoot&&!under(projectRoot,jobRoot)&&!under(jobRoot,projectRoot),"per-job input/output must be distinct private siblings");
  const jobIdentity=await realDirectory(jobRoot,true);
  const checkDirectories=async()=>{for(const [p,s] of [[jobRoot,jobIdentity],[inputDir,inputIdentity],[outputDir,outputIdentity]]){const v=await realDirectory(p,true);assert(v.dev===s.dev&&v.ino===s.ino,"per-job directory identity changed");}};
  assert((await fs.readdir(outputDir)).length===0,"output directory is not empty");
  const previewPath=path.join(outputDir,"preview.mp4"),qaPath=path.join(outputDir,"qa.json");
  await absent(previewPath);await absent(qaPath);
  const {raw:manifestRaw,value:manifest}=await readJson(path.join(inputDir,"manifest.json"),2*1024*1024);
  assert(HEX.test(manifest.approvalManifestSha256)&&(manifest.sourceTreeClean===true||HEX.test(manifest.dirtySourceSha256)),"historical manifest lacks approval or dirty-source provenance");
  const expected=parseApprovedManifest(manifestRaw),inputSha256={};
  for(const name of NAMES){
    const digest=await fileDigest(path.join(inputDir,name),INPUT_LIMITS[name],signal);
    assert(equalDigest(digest,expected[name]),"verified private input differs from approved manifest");
    inputSha256[name]=digest.sha256;
  }
  const {raw:releaseRaw}=await readJson(path.join(RELEASE_ROOT,"release.json"),2*1024*1024);
  const {raw:assetsRaw}=await readJson(path.join(RELEASE_ROOT,"assets.json"),2*1024*1024);
  const runtime=parseReleaseDescriptor(releaseRaw,assetsRaw),assets=parseAssetManifest(assetsRaw);
  for(const binary of [CHROME,"/usr/bin/ffmpeg","/usr/bin/ffprobe",process.execPath]){
    const e=runtime.get(binary);assert(equalDigest(await fileDigest(binary,e.bytes,signal),e),"runtime executable fingerprint mismatch");
  }
  await realDirectory(DEPENDENCIES);
  for(const [module,version] of [["remotion","4.0.529"],["@fontsource-variable/inter","6.0.1"],["@fontsource-variable/noto-sans-sc","6.0.0"]]){
    const x=JSON.parse(await fs.readFile(path.join(DEPENDENCIES,module,"package.json"),"utf8"));
    assert(x.version===version,"historical dependency version mismatch");
  }
  await checkDirectories();
  const sandbox=await fs.mkdtemp(path.join(jobRoot,"reference-sandbox-"));await fs.chmod(sandbox,0o700);
  await realDirectory(sandbox,true);
  for(const entry of assets){abort(signal);await copyVerified(path.join(projectRoot,entry.path),path.join(sandbox,entry.path),entry,signal);}
  await verifyLiveSfx(sandbox,assets,signal);
  await fs.symlink(DEPENDENCIES,path.join(sandbox,"node_modules"),"dir");
  // Original authored source must already match the immutable historical copy.
  // Copy only exact private props/cues/captions and the authorized voice; never
  // copy the original approved MP4 into a normal package or write over it.
  assert(equalDigest(await fileDigest(path.join(sandbox,INPUT_PATHS["authored.json"]),INPUT_LIMITS["authored.json"],signal),expected["authored.json"]),"authored input differs from historical source");
  for(const name of ["production-episode.json","cue-timeline.json","captions.srt","voice.mp3"])
    await copyVerified(path.join(inputDir,name),path.join(sandbox,INPUT_PATHS[name]),expected[name],signal);
  for(const d of ["home","tmp","cache","metrics"])await fs.mkdir(path.join(sandbox,d),{mode:0o700});
  const preload=path.join(sandbox,".reference-loopback.cjs"),childFile=path.join(sandbox,".reference-render-child.mjs");
  await fs.writeFile(preload,LOOPBACK_SOURCE,{flag:"wx",mode:0o600});await fs.writeFile(childFile,CHILD_SOURCE,{flag:"wx",mode:0o600});
  const env={PATH:"/usr/local/bin:/usr/bin:/bin",HOME:path.join(sandbox,"home"),TMPDIR:path.join(sandbox,"tmp"),XDG_CACHE_HOME:path.join(sandbox,"cache"),LANG:"C.UTF-8",LC_ALL:"C",NO_PROXY:"127.0.0.1,localhost",no_proxy:"127.0.0.1,localhost",HSK_REMOTION_BROWSER_EXECUTABLE:CHROME,NODE_OPTIONS:"--require="+preload};
  const run=(binary,args,options={})=>runProcess(binary,args,{cwd:options.cwd??sandbox,env,signal,maxBytes:options.maxBytes??1024*1024});
  const version=async binary=>(await run(binary,["-version"],{maxBytes:65536})).stdout.toString("utf8").split("\n")[0];
  const ffmpegVersion=await version("/usr/bin/ffmpeg"),ffprobeVersion=await version("/usr/bin/ffprobe");
  assert(/\b7\.1\.6\b/u.test(ffmpegVersion)&&/\b7\.1\.6\b/u.test(ffprobeVersion),"FFmpeg/FFprobe version mismatch");
  const id=crypto.randomBytes(16).toString("hex"),start=performance.now();
  await run(process.execPath,[childFile,variant,id],{maxBytes:2*1024*1024});
  const renderWallSeconds=Number(((performance.now()-start)/1000).toFixed(3));
  abort(signal);
  const rendered=path.join(sandbox,"review",".cloud-typography-v1",id,"artifacts","instagram.mp4");
  const renderedDigest=await fileDigest(rendered,64*1024*1024,signal);
  const qaStarted=performance.now();
  const measured=await inspectReference({original:path.join(inputDir,"video.mp4"),preview:rendered,workDir:path.join(sandbox,"metrics"),run});
  const qaWallSeconds=Number(((performance.now()-qaStarted)/1000).toFixed(3));
  // Recheck both files after decoding: no mutable input or stale preview.
  assert(equalDigest(await fileDigest(path.join(inputDir,"video.mp4"),INPUT_LIMITS["video.mp4"],signal),expected["video.mp4"]),"approved reference changed during comparison");
  assert(equalDigest(await fileDigest(rendered,64*1024*1024,signal),renderedDigest),"rendered preview changed during comparison");
  abort(signal);
  await checkDirectories();await absent(previewPath);await absent(qaPath);
  await fs.copyFile(rendered,previewPath,constants.COPYFILE_EXCL);
  const preview=await fileDigest(previewPath,64*1024*1024,signal);
  assert(equalDigest(preview,renderedDigest),"private review output copy mismatch");
  const metrics={frames:measured.preview.decodedFrames,width:measured.preview.width,height:measured.preview.height,fps:30,durationSeconds:measured.preview.videoDuration,referenceFrames:measured.reference.decodedFrames,ssim:measured.visual.averageSSIM,
    ...(typeof measured.visual.averagePSNR==="number"?{psnrDb:measured.visual.averagePSNR}:{}),audioCorrelation:measured.audio.waveform.zeroLagPearson,lufs:measured.audio.preview.integratedLUFS,lra:measured.audio.preview.loudnessRangeLU,peakDb:measured.audio.preview.truePeakDbfs,renderSeconds:renderWallSeconds,ctaJoinFrame:720};
  const qa={schemaVersion:1,operation:"historical-reference-render",variant,sourceRevision:SOURCE_REVISION,archiveRevision:ARCHIVE_REVISION,sourceTreeClean:manifest.sourceTreeClean,...(HEX.test(manifest.dirtySourceSha256)?{dirtySourceSha256:manifest.dirtySourceSha256}:{}),referenceManifestSha256:sha(manifestRaw),approvalManifestSha256:manifest.approvalManifestSha256,releaseDescriptorSha256:sha(releaseRaw),assetsManifestSha256:sha(assetsRaw),inputSha256,previewSha256:preview.sha256,previewBytes:preview.bytes,metrics,
    runtime:{node:process.versions.node,remotion:"4.0.529",chrome:"149.0.7790.0",chromeSha256:CHROME_SHA,ffmpegVersion,ffprobeVersion},renderWallSeconds,qaWallSeconds,...measured};
  const encoded=JSON.stringify(qa,null,2)+"\n";
  assert(Buffer.byteLength(encoded)<=256*1024,"QA envelope exceeds supervisor limit");
  abort(signal);await fs.writeFile(qaPath,encoded,{flag:"wx",mode:0o600});
  return {previewPath,qaPath};
}
