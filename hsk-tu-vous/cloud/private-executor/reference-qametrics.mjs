/** Fixed historical reference QA. Pure parsers plus explicitly supplied,
 * bounded subprocess runner. No network, provider, publication, or visual GO. */
import fs from "node:fs/promises";
import path from "node:path";

export const REFERENCE_FRAMES=878,REFERENCE_FPS=30,CTA_FRAME=720;
const SOFT_VIDEO={averageSSIM:.90,minSSIM:.80}; // technical sanity, not a visual quality approval
const SELECTED=[0,60,106,180,265,338,360,410,540,590,719,720,800,805,877];
const finite=(x,label)=>{const n=Number(x);if(!Number.isFinite(n))throw Error("Invalid QA numeric field: "+label);return n;};
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
const round=x=>Number(x.toFixed(9));
const assert=(condition,message)=>{if(!condition)throw Error("Reference QA: "+message);};
const close=(a,b,tolerance)=>Math.abs(a-b)<=tolerance;

export function parseProbe(meta,frames){
  const video=meta?.streams?.find(x=>x.codec_type==="video"), audio=meta?.streams?.find(x=>x.codec_type==="audio");
  assert(video&&audio,"video and audio streams absent");
  assert(video.codec_name==="h264"&&video.pix_fmt==="yuv420p"&&video.color_space==="bt709"&&video.width===1080&&video.height===1920&&video.r_frame_rate==="30/1","unexpected video stream");
  assert(audio.codec_name==="aac"&&Number(audio.sample_rate)===48000&&audio.channels===2,"unexpected audio stream");
  const pts=frames?.frames?.map(f=>finite(f.best_effort_timestamp_time,"decoded video PTS"));
  assert(pts?.length===REFERENCE_FRAMES,"decoded frame count mismatch");
  let maxPtsIntervalError=0,maxPtsError=0;
  for(let i=0;i<pts.length;i++){
    maxPtsError=Math.max(maxPtsError,Math.abs(pts[i]-i/REFERENCE_FPS));
    if(i)maxPtsIntervalError=Math.max(maxPtsIntervalError,Math.abs(pts[i]-pts[i-1]-1/REFERENCE_FPS));
  }
  assert(maxPtsError<=1e-5&&maxPtsIntervalError<=1e-5,"unexpected PTS/CFR");
  const videoDuration=finite(video.duration,"video duration"),audioDuration=finite(audio.duration,"audio duration");
  assert(close(videoDuration,REFERENCE_FRAMES/REFERENCE_FPS,1/REFERENCE_FPS)&&close(audioDuration,videoDuration,.1),"stream duration mismatch");
  return {pts,summary:{decodedFrames:pts.length,width:video.width,height:video.height,codec:video.codec_name,pixelFormat:video.pix_fmt,colorSpace:video.color_space,fps:video.r_frame_rate,videoDuration,audioDuration,audioCodec:audio.codec_name,audioRate:Number(audio.sample_rate),audioChannels:audio.channels,firstPts:pts[0],lastPts:pts.at(-1),maxPtsError:round(maxPtsError),maxPtsIntervalError:round(maxPtsIntervalError)}};
}
function metricRows(text,key){
  const rows=text.trim().split(/\r?\n/u).filter(Boolean);
  assert(rows.length===REFERENCE_FRAMES,key+" frame metrics incomplete");
  return rows.map((line,i)=>{
    const frame=Number(/\bn:(\d+)/u.exec(line)?.[1]);
    const raw=new RegExp("\\b"+key+":(inf|[-+]?\\d+(?:\\.\\d+)?(?:e[-+]?\\d+)?)","iu").exec(line)?.[1];
    assert(frame===i+1&&raw!==undefined,"bad "+key+" metric row");
    return raw.toLowerCase()==="inf"?Infinity:finite(raw,key);
  });
}
const jsonMetric=x=>Number.isFinite(x)?round(x):"inf";
export function parseVisualMetrics(ssimText,psnrText,ssimLog,psnrLog){
  const ssim=metricRows(ssimText,"All"),psnr=metricRows(psnrText,"psnr_avg");
  assert(ssim.every(x=>Number.isFinite(x)&&x>=0&&x<=1),"invalid SSIM");
  assert(psnr.every(x=>x>=0),"invalid PSNR");
  const allMatch=[...ssimLog.matchAll(/\bAll:([\d.]+)\s*\(/gu)].at(-1);
  const psnrMatch=[...psnrLog.matchAll(/\baverage:(inf|[\d.]+)/giu)].at(-1);
  assert(allMatch&&psnrMatch,"missing aggregate FFmpeg comparison");
  const averageSSIM=finite(allMatch[1],"aggregate SSIM"),averagePSNR=psnrMatch[1].toLowerCase()==="inf"?Infinity:finite(psnrMatch[1],"aggregate PSNR");
  assert(close(averageSSIM,mean(ssim),.001),"inconsistent aggregate SSIM");
  const minSSIM=Math.min(...ssim),worstFrame=ssim.indexOf(minSSIM),ordered=ssim.slice().sort((a,b)=>a-b);
  return {averageSSIM,averagePSNR:jsonMetric(averagePSNR),bodySSIM:round(mean(ssim.slice(0,CTA_FRAME))),ctaSSIM:round(mean(ssim.slice(CTA_FRAME))),minSSIM,ssimP05:ordered[Math.floor(.05*(ordered.length-1))],worstFrame,framesBelow0_90:ssim.filter(x=>x<.90).length,
    selectedFrames:[...new Set([...SELECTED,worstFrame])].sort((a,b)=>a-b).map(i=>({frame:i,ssim:ssim[i],psnr:jsonMetric(psnr[i])}))};
}
export function parseLoudness(log){
  const summary=log.slice(log.lastIndexOf("Summary:"));
  const get=(re,label)=>finite(re.exec(summary)?.[1],label);
  return {integratedLUFS:get(/\bI:\s+(-?\d+(?:\.\d+)?)\s+LUFS/u,"integrated loudness"),loudnessRangeLU:get(/\bLRA:\s+(-?\d+(?:\.\d+)?)\s+LU/u,"LRA"),truePeakDbfs:get(/\bPeak:\s+(-?\d+(?:\.\d+)?)\s+dBFS/u,"true peak")};
}
function samples(bytes){
  assert(Buffer.isBuffer(bytes)&&bytes.length%2===0&&bytes.length>0,"invalid decoded PCM");
  const out=new Int16Array(bytes.length/2);
  for(let i=0;i<out.length;i++)out[i]=bytes.readInt16LE(i*2);
  return out;
}
function pearson(a,b,lag=0,start=0,end=Math.min(a.length,b.length),stride=1){
  const from=Math.max(start,0,-lag),to=Math.min(end,a.length,b.length-lag);
  let sa=0,sb=0,saa=0,sbb=0,sab=0,n=0,delta=0;
  for(let i=from;i<to;i+=stride){
    const x=a[i],y=b[i+lag];sa+=x;sb+=y;saa+=x*x;sbb+=y*y;sab+=x*y;delta+=(x-y)*(x-y);n++;
  }
  const va=saa-sa*sa/n,vb=sbb-sb*sb/n;
  assert(n>10&&va>0&&vb>0,"silent or insufficient PCM comparison window");
  return {correlation:Math.max(-1,Math.min(1,(sab-sa*sb/n)/Math.sqrt(va*vb))),rmsDifference:Math.sqrt(delta/n)/32768};
}
export function compareDecodedAudio(referenceBytes,previewBytes){
  const a=samples(referenceBytes),b=samples(previewBytes),rate=8000;
  assert(close(a.length/rate,b.length/rate,.1),"decoded audio duration mismatch");
  assert(a.length/rate>28&&b.length/rate>28,"decoded audio unexpectedly short");
  const zero=pearson(a,b);
  // Bounded coarse lag check, then exact zero-lag and CTA windows.
  let bestLag=0,best=pearson(a,b,0,0,Math.min(a.length,b.length),16).correlation;
  for(let lag=-200;lag<=200;lag++){
    if(!lag)continue;
    const c=pearson(a,b,lag,0,Math.min(a.length,b.length),16).correlation;
    if(c>best+1e-9){best=c;bestLag=lag;}
  }
  const seam=[];const join=CTA_FRAME/REFERENCE_FPS;
  for(let offset of [-.75,-.5,-.25,0,.25,.5]){
    const start=Math.round((join+offset)*rate);const c=pearson(a,b,0,start,start+rate/2).correlation;seam.push(c);
  }
  return {decodedRate:rate,referenceSamples:a.length,previewSamples:b.length,zeroLagPearson:round(zero.correlation),zeroLagRmsDifference:round(zero.rmsDifference),bestLagMs:round(bestLag*1000/rate),ctaJoinWindowCorrelationMin:round(Math.min(...seam))};
}
/** Technical plausibility only; even exact visual metrics do not approve visual
 * quality. A real independent human/CDP review is still required. */
export function technicalAssessment(metrics){
  const reasons=[];
  if(metrics.visual.averageSSIM<SOFT_VIDEO.averageSSIM||metrics.visual.minSSIM<SOFT_VIDEO.minSSIM)reasons.push("visual similarity below engineering sanity threshold");
  if(metrics.audio.waveform.zeroLagPearson<.999||Math.abs(metrics.audio.waveform.bestLagMs)>.5||metrics.audio.waveform.ctaJoinWindowCorrelationMin<.998)reasons.push("audio continuity/correlation below parity guard");
  for(const key of ["integratedLUFS","loudnessRangeLU","truePeakDbfs"])
    if(!close(metrics.audio.reference[key],metrics.audio.preview[key],.5))reasons.push("loudness mismatch: "+key);
  if(!close(metrics.reference.audioDuration,metrics.preview.audioDuration,.1))reasons.push("audio stream duration mismatch");
  return {technicalVerdict:reasons.length?"HOLD":"PASS",technicalReasons:reasons,visualVerdict:"HOLD",visualReason:"Independent original-media visual review and actual CDP glyph/geometry acceptance not performed by this technical driver"};
}

export async function inspectReference({original,preview,workDir,run}){
  const ffprobe="/usr/bin/ffprobe",ffmpeg="/usr/bin/ffmpeg";
  const json=async args=>JSON.parse((await run(ffprobe,args,{maxBytes:1024*1024,cwd:workDir})).stdout.toString("utf8"));
  const probe=async file=>{
    const meta=await json(["-v","error","-show_entries","stream=codec_name,codec_type,width,height,pix_fmt,color_space,r_frame_rate,nb_frames,duration,sample_rate,channels","-of","json",file]);
    const frames=await json(["-v","error","-select_streams","v:0","-show_frames","-show_entries","frame=best_effort_timestamp_time","-of","json",file]);
    return parseProbe(meta,frames);
  };
  const reference=await probe(original),rendered=await probe(preview);
  const maxPairPtsDelta=Math.max(...reference.pts.map((x,i)=>Math.abs(x-rendered.pts[i])));
  assert(maxPairPtsDelta<=1e-5,"reference and preview PTS differ");
  for(const file of ["ssim.txt","psnr.txt"])try{await fs.lstat(path.join(workDir,file));throw Error("Reference QA metric target already exists");}catch(e){if(e.code!=="ENOENT")throw e;}
  const compare=async filter=>run(ffmpeg,["-nostdin","-hide_banner","-v","info","-filter_threads","2","-filter_complex_threads","2","-threads","2","-i",preview,"-threads","2","-i",original,"-lavfi",filter,"-an","-f","null","-"],{cwd:workDir,maxBytes:1024*1024});
  const s=await compare("ssim=stats_file=ssim.txt"),p=await compare("psnr=stats_file=psnr.txt");
  const visual=parseVisualMetrics(await fs.readFile(path.join(workDir,"ssim.txt"),"utf8"),await fs.readFile(path.join(workDir,"psnr.txt"),"utf8"),s.stderr,p.stderr);
  const pcm=async f=>(await run(ffmpeg,["-nostdin","-hide_banner","-v","error","-i",f,"-map","0:a:0","-ac","1","-ar","8000","-f","s16le","pipe:1"],{cwd:workDir,maxBytes:1024*1024})).stdout;
  const loudness=async f=>parseLoudness((await run(ffmpeg,["-nostdin","-hide_banner","-v","info","-i",f,"-vn","-af","ebur128=peak=true","-f","null","-"],{cwd:workDir,maxBytes:1024*1024})).stderr);
  const a=await pcm(original),b=await pcm(preview);
  const metrics={reference:reference.summary,preview:rendered.summary,maxPairPtsDelta:round(maxPairPtsDelta),visual,audio:{reference:await loudness(original),preview:await loudness(preview),waveform:compareDecodedAudio(a,b)}};
  return {...metrics,...technicalAssessment(metrics)};
}
