// Exact owner-provided standalone HTML/media, offline pinned HyperFrames.
// No shell, npx install, TTS/STT, registry download, public output or publish.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {writeVerifiedFile} from './verified-file.mjs';
import {standalonePath,standaloneProjectOf,STANDALONE,standaloneSpec} from './standalone-project-contract.mjs';
import {standaloneJobWeb} from './standalone-preview-job.mjs';
import {verifiedSnapshot} from './canonical-workspace.mjs';
const GSAP_CDN='https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js';
const GSAP_SHA='c174bfce53a729418d57a8ad8625e7247c793a22fef8e2851e3cfa3de9cd8280';
const fail=x=>{throw Error(x)},H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),sha=x=>createHash('sha256').update(x).digest('hex');
async function fileDigest(file){const h=createHash('sha256');let bytes=0;for await(const x of createReadStream(file)){h.update(x);bytes+=x.length}return{sha256:h.digest('hex'),bytes}}
function boundedRun(bin,args,{cwd,env,deadlineMs,maxBytes=512*1024}){
 return new Promise((resolve,reject)=>{
  if(!path.isAbsolute(bin)||Date.now()>=deadlineMs)return reject(Error('standalone_deadline'));
  const proc=spawn(bin,args,{cwd,env,stdio:['ignore','pipe','pipe'],detached:process.platform!=='win32'}),h=createHash('sha256');let bytes=0,chunks=[],settled=false;
  const stop=()=>{try{process.kill(-proc.pid,'SIGKILL')}catch{proc.kill('SIGKILL')}};
  const finish=(err,value)=>{if(settled)return;settled=true;clearTimeout(timer);err?reject(err):resolve(value)};
  const timer=setTimeout(()=>{stop();finish(Error('standalone_deadline'))},Math.max(1,deadlineMs-Date.now()));
  proc.stdout.on('data',x=>{h.update(x);bytes+=x.length;if(chunks.reduce((n,b)=>n+b.length,0)+x.length<=maxBytes)chunks.push(x)});
  proc.stderr.on('data',x=>h.update(x));
  proc.on('error',()=>finish(Error('standalone_runtime_unavailable')));
  proc.on('close',code=>finish(null,{code,text:Buffer.concat(chunks).toString('utf8'),stdoutBytes:bytes,logSha256:h.digest('hex')}));
 });
}
async function strictRegular(file){const st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink())fail('standalone_source_file');return st}
async function htmlFiles(project,dir='compositions'){
 const result=[];
 for(const e of await fs.readdir(path.join(project,dir),{withFileTypes:true})){
  const p=dir+'/'+e.name;if(e.isDirectory())result.push(...await htmlFiles(project,p));else if(e.isFile()&&/\.(?:html|css)$/i.test(e.name))result.push(p);else if(e.isSymbolicLink())fail('standalone_source_file');
 }
 return result;
}
function inspectRoot(text){
 const main=(text.match(/<[^>]+data-composition-id\s*=\s*["']main["'][^>]*>/i)??[])[0];
 function n(k){const m=main?.match(new RegExp('data-'+k+'\\s*=\\s*["\']([0-9.]+)["\']','i'));return m?Number(m[1]):null}
 const width=n('width'),height=n('height'),duration=n('duration');
 if(width!==1080||height!==1920||!Number.isFinite(duration)||duration<=0||duration>300)fail('standalone_composition_shape');
 return{width,height,duration,audioExpected:/<audio(?:\s|>)/i.test(text)};
}
function validateOriginalCommand(p,id,spec,voiceSource){
 if(p?.name!==id||p?.private!==true||p?.scripts?.check!=='npx --yes hyperframes@'+spec.version+' check')fail('standalone_original_command');
 if(spec.skill){
  if(p.scripts.render!=='node scripts/render.mjs'||typeof voiceSource!=='string'||
     !voiceSource.includes("'hyperframes@0.8.148'")||!voiceSource.includes("'--skill', 'product-launch-video'")||
     !voiceSource.includes("'--quality', 'high'")||!voiceSource.includes("'--fps', '30'"))fail('standalone_original_render');
 }else if(p.scripts.render!=='npx --yes hyperframes@'+spec.version+' render')fail('standalone_original_render');
}
async function validateHtml(project,relative,raw){
 // Composition fragments are served at project-root URLs by the original
 // HyperFrames renderer. Only existing project-local media references.
 const attrs=[...raw.matchAll(/\b(?:data-composition-src|src|href)\s*=\s*["']([^"']+)["']/gi)].map(x=>x[1]),
 css=[...raw.matchAll(/url\(\s*["']?([^"'\)]+)["']?\s*\)/gi)].map(x=>x[1].trim());
 if(/@import\s*["'](?:https?:|\/\/|file:)/i.test(raw))fail('standalone_external_asset');
 for(const source of [...attrs,...css]){
  if(source.startsWith('#')||source.startsWith('data:'))continue;
  if(/^(?:[a-z]+:|\/\/|\/)/i.test(source)||source.includes('\\')||source.includes('?'))fail('standalone_external_asset');
  const normalized=source.replace(/^\.\//,''),abs=path.resolve(project,normalized),r=path.relative(project,abs);
  if(r==='..'||r.startsWith('..'+path.sep)||path.isAbsolute(r))fail('standalone_traversal');
  await strictRegular(abs);
 }
}
export async function runStandalonePreviewTask({job,manifest,release,actor,authorize,loadBlob,storeArtifact,fence,deadlineMs,scratch=os.tmpdir()}){
 const expected=await standaloneJobWeb({manifest,epoch:job.epoch,project:job.project}),spec=standaloneSpec(job.project);
 if(JSON.stringify(expected)!==JSON.stringify(job)||job.tag!==STANDALONE||release?.sourceRevision!==job.sourceRevision||
   !Number.isSafeInteger(fence)||fence<1||!Number.isSafeInteger(deadlineMs)||deadlineMs<=Date.now()||typeof authorize!=='function'||typeof storeArtifact!=='function')fail('standalone_job');
 const runtime=release.standaloneRuntime,engine=runtime?.engines?.[spec.version];
 if(!runtime||!engine||![runtime.node,runtime.chromium,runtime.ffmpeg,runtime.ffprobe,engine.cli,engine.gsap].every(p=>typeof p==='string'&&path.isAbsolute(p)))fail('standalone_runtime_unverified');
 if(!actor||actor.verified!==true||actor.ownerId!==job.ownerId||actor.epoch!==job.epoch||typeof actor.grantId!=='string'||typeof actor.clientId!=='string'||actor.resource!=='https://kantent-cloud.hsk-ai-shop.workers.dev/mcp'||!Array.isArray(actor.scopes)||!actor.scopes.includes('kantent.manage')||!Number.isSafeInteger(actor.tokenExpiryMs)||actor.tokenExpiryMs<deadlineMs||actor.deadlineMs!==deadlineMs)fail('standalone_actor');
 const identity={ownerId:job.ownerId,epoch:job.epoch,grantId:actor.grantId,clientId:actor.clientId,resource:actor.resource,tokenExpiryMs:actor.tokenExpiryMs,jobDigest:job.digest,snapshotDigest:job.snapshotDigest,sourceRevision:job.sourceRevision,fence,deadlineMs};
 async function check(){const a=await authorize(identity);if(Date.now()>=deadlineMs||!a||a.verified!==true||a.sourceVersionVerified!==true||!Array.isArray(a.scopes)||!a.scopes.includes('kantent.manage')||Object.entries(identity).some(([k,v])=>a[k]!==v))fail('standalone_authority')}
 await check();
 const work=await fs.mkdtemp(path.join(scratch,'kantent-standalone-')),project=path.join(work,'project'),home=path.join(work,'home');await fs.mkdir(project,{mode:0o700});await fs.mkdir(home,{mode:0o700});
 const start=Date.now();
 try{
  const entries=verifiedSnapshot(manifest).value.entries.filter(e=>!e.deleted&&standalonePath(e.path)&&standaloneProjectOf(e.path)===job.project);
  for(const e of entries){await check();const file=path.join(project,e.path.slice(('videos/'+job.project+'/').length));await writeVerifiedFile({file,source:await loadBlob(job.ownerId,e.sha256,e.bytes),bytes:e.bytes,sha256:e.sha256});}
  const pkg=JSON.parse(await fs.readFile(path.join(project,'package.json'),'utf8'));
  const voiceSource=spec.skill?await fs.readFile(path.join(project,'scripts/render.mjs'),'utf8'):null;
  validateOriginalCommand(pkg,job.project,spec,voiceSource);
  const config=JSON.parse(await fs.readFile(path.join(project,'hyperframes.json'),'utf8'));if(config?.paths?.assets!=='assets'||config?.paths?.blocks!=='compositions')fail('standalone_original_config');
  const original=await fs.readFile(path.join(project,'index.html'),'utf8'),shape=inspectRoot(original);
  const gsap=await fileDigest(engine.gsap);if(gsap.sha256!==GSAP_SHA)fail('standalone_gsap_pin');
  const edits=[];
  for(const file of ['index.html',...await htmlFiles(project)]){
   const p=path.join(project,file),raw=await fs.readFile(p,'utf8');
   if(raw.includes(GSAP_CDN)){
    const local='assets/vendor/gsap-3.14.2.pinned.min.js',asset=path.join(project,local);
    if(!edits.length){await fs.mkdir(path.dirname(asset),{recursive:true});await writeVerifiedFile({file:asset,source:createReadStream(engine.gsap),bytes:gsap.bytes,sha256:gsap.sha256})}
    const replaced=raw.split(GSAP_CDN).join(local);
    await fs.writeFile(p,replaced,{flag:'w'});edits.push({path:file,beforeSha256:sha(raw),afterSha256:sha(replaced),gsapSha256:gsap.sha256});
    await validateHtml(project,file,replaced);
   }else await validateHtml(project,file,raw);
  }
  // Locally vendored pro GSAP 3.15.0 is preserved byte-for-byte: no runtime
  // 3.14.2 substitution. The original CDN SRI matches the exact pinned bytes.
  const env={PATH:path.dirname(runtime.node)+':'+path.dirname(runtime.ffmpeg)+':'+path.dirname(runtime.ffprobe)+':/usr/bin:/bin',HOME:home,TMPDIR:work,LANG:'C.UTF-8',LC_ALL:'C.UTF-8',TZ:'Asia/Shanghai',HYPERFRAMES_BROWSER_PATH:runtime.chromium,HYPERFRAMES_NO_TELEMETRY:'1',HYPERFRAMES_NO_UPDATE_CHECK:'1',HYPERFRAMES_SKIP_SKILLS:'1',NO_PROXY:'127.0.0.1,localhost',no_proxy:'127.0.0.1,localhost'};
  const run=(bin,args)=>boundedRun(bin,args,{cwd:project,env,deadlineMs});
  const ver=await run(runtime.node,[engine.cli,'--version']);if(ver.code!==0||!ver.text.includes(spec.version))fail('standalone_engine_version');
  // Original project's check/render commands, no arbitrary input or npx
  // dependency resolution. Check failures remain explicit review HOLD; the
  // original render command may still produce a technically valid preview.
  const checked=await run(runtime.node,[engine.cli,'check',project,'--json','--no-browser-gpu']);await check();
  const output=path.join(work,'preview.mp4');
  const rendered=await run(runtime.node,[engine.cli,'render',project,...(spec.skill?['--skill',spec.skill]:[]),'--quality',spec.quality,'--fps',String(spec.fps),'--workers','2','--no-browser-gpu','--output',output]);
  if(rendered.code!==0)fail('standalone_render_failed');await check();
  const preview=await fileDigest(output);if(preview.bytes<1||preview.bytes>128*1024*1024)fail('standalone_preview_size');
  const p=await run(runtime.ffprobe,['-v','error','-count_frames','-show_entries','stream=codec_name,codec_type,width,height,r_frame_rate,nb_read_frames,duration','-of','json',output]);
  if(p.code!==0)fail('standalone_probe');
  const streams=JSON.parse(p.text).streams,v=streams.filter(x=>x.codec_type==='video'),a=streams.filter(x=>x.codec_type==='audio');
  const frames=Number(v[0]?.nb_read_frames);
  if(v.length!==1||!Number.isSafeInteger(frames)||frames<1||v[0].codec_name!=='h264'||v[0].width!==shape.width||v[0].height!==shape.height||v[0].r_frame_rate!=='30/1'||Math.abs(frames-shape.duration*spec.fps)>1.1||shape.audioExpected&&(a.length!==1||a[0].codec_name!=='aac'))fail('standalone_media_shape');
  const decoded=await run(runtime.ffmpeg,['-nostdin','-v','error','-xerror','-i',output,'-map','0:v:0',...(a.length?['-map','0:a:0']:[]),'-f','null','-']);
  if(decoded.code!==0)fail('standalone_decode');await check();
  const qa={schemaVersion:1,operation:'standalone-private-preview',project:job.project,projectManifestSha256:job.projectManifestSha256,jobDigest:job.digest,releaseDigest:job.sourceRevision,snapshotDigest:job.snapshotDigest,engine:'hyperframes',version:spec.version,quality:spec.quality,fps:spec.fps,width:shape.width,height:shape.height,duration:shape.duration,decodedFrames:frames,audioExpected:shape.audioExpected,audioPresent:a.length>0,previewSha256:preview.sha256,previewBytes:preview.bytes,fullDecode:true,technicalVerdict:'PASS',visualVerdict:'HOLD',checkVerdict:checked.code===0?'PASS':'HOLD',checkExitCode:checked.code,checkLogSha256:checked.logSha256,offlineSourceEdits:edits,wallMs:Date.now()-start,publicationAuthorized:false};
  const qaPath=path.join(work,'qa.json');await fs.writeFile(qaPath,JSON.stringify(qa),{flag:'wx',mode:0o600});const q=await fileDigest(qaPath);
  for(const [role,ref,file] of [['preview',preview,output],['qa',q,qaPath]]){await check();const r=await storeArtifact({...identity,role,sha256:ref.sha256,bytes:ref.bytes,stream:createReadStream(file)});if(!r||r.ownerId!==job.ownerId||r.jobDigest!==job.digest||r.fence!==fence||r.role!==role||r.sha256!==ref.sha256||r.bytes!==ref.bytes)fail('standalone_store_receipt');}
  await check();return{state:'prepared-private-preview',...identity,tag:STANDALONE,preview,qa:q,technicalVerdict:'PASS',visualVerdict:'HOLD',publicationAuthorized:false};
 }finally{await fs.rm(work,{recursive:true,force:true})}
}
