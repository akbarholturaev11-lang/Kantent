import {CURRENT_ANALYTICS_NAMES,isCurrentAnalytics,validateCurrentAnalyticsArgs} from './current-analytics-contract.mjs';
import {executeCurrentAnalytics} from './current-analytics.mjs';
import {CURRENT_VOICE_NAMES,isCurrentVoice,validateCurrentVoiceArgs} from "./current-voice-operation-contract.mjs";
import {executeCurrentVoiceOperation} from "./current-voice-operation.mjs";
import {executeCurrentZernioReadback,validateCurrentZernioArgs} from '../integrations/current-zernio-readback.mjs';
import {preparationScope} from './canonical-preparation-scope.mjs';
import {isPrivatePreparation} from '../../scripts/cloud-preparation-names.mjs';
import {requireVerifiedCloudPreviewSource} from '../../scripts/git-freshness.mjs';
import {writeVerifiedFile} from './verified-file.mjs';
// Current-source canonical runner. Not an HTTP handler: trusted private service only.
// Keep exact local MCP schema/handlers; no script names or filesystem paths from tool arguments.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {CAPABILITIES,canonicalMcpNames,lifecycleDigest} from '../../scripts/cloud-lifecycle-registry.mjs';
import {normalizedSnapshot,dataPath} from './canonical-snapshot-contract.mjs';
import {MEDIA_READS} from './canonical-media-contract.mjs';
import {prepareMediaRead,expertReadArtifacts,sceneReadArtifacts} from './canonical-media-qa.mjs';
import {isOwnerPolicy,ownerPolicyLedger,validateOwnerPolicyArgs,verifyOwnerPolicyLedger} from '../../scripts/owner-policy-contract.mjs';

const HASH=/^[a-f0-9]{64}$/;
const ID=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const allowedReads=new Set(['recommend_skills','get_weekly_content_plan','get_content_experiments','get_promo_plan','preview_semantic_shots','list_planned_dates','get_voice_profile','get_production_plan','get_video_status','get_platform_cta_status','get_cta_learning_status','get_hook_learning_status','check_voice_environment',...MEDIA_READS]);
const draftWrites=new Set(['update_production_plan','register_cta_experiment','record_cta_correction','record_hook_correction','record_zernio_publication',...CURRENT_ANALYTICS_NAMES,'render_video_package','prepare_expert_video','prepare_video_for_date','prepare_today_video',...CURRENT_VOICE_NAMES]);
const MAX_BYTES=512*1024*1024;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const sha=x=>createHash('sha256').update(x).digest('hex');
const hex=x=>typeof x==='string'&&HASH.test(x);
const id=x=>typeof x==='string'&&ID.test(x);
const fail=code=>{throw Error(code)};
const forbiddenKey=k=>/^(?:authorization|cookie|setcookie|password|secret|token|accesstoken|refreshtoken|sessiontoken|apikey|apitoken|privatekey|credential|credentials|learnerid|userid|email|phone|address|rawmessages|rawconversation|privatemessage|customerid|customername)$/.test(k.toLowerCase().replace(/[_-]/g,''));
const tokenValue=/(?:-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\bBearer\s+[A-Za-z0-9._~-]{24,}\b|\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b)/;
const compare=(a,b)=>a.path<b.path?-1:a.path>b.path?1:0;

// A deployment-revision-scoped OVERLAY, not arbitrary source files. Object keys never
// come from the caller; store is addressed by owner and SHA256 only.
export function verifiedSnapshot(manifest){
 const value=normalizedSnapshot(manifest);return {value,digest:sha(JSON.stringify(value))};
}
async function checkTree(root,{allowMissing=false}={}) {
 try{const st=await fs.lstat(root);if(!st.isDirectory()||st.isSymbolicLink())fail('workspace-tree');}
 catch(e){if(e.code==='ENOENT'&&allowMissing)return;throw e}
 for(const x of await fs.readdir(root,{withFileTypes:true})){
  if(x.isSymbolicLink()||(!x.isDirectory()&&!x.isFile()))fail('workspace-link');
  if(x.isDirectory())await checkTree(path.join(root,x.name));
 }
}
async function copyTrusted(root,dir,name) {
 const src=path.join(root,name);
 await checkTree(src,{allowMissing:true});
 await fs.cp(src,path.join(dir,name),{recursive:true,errorOnExist:true,force:false}).catch(e=>{if(e.code!=='ENOENT')throw e});
}
async function digestFile(file){
 const h=createHash('sha256');let bytes=0;
 for await(const b of createReadStream(file)){bytes+=b.length;h.update(b)}return{bytes,sha256:h.digest('hex')};
}
async function inventory(root){
 const entries=new Map();
 async function walk(rel){
  const folder=path.join(root,rel);
  const xs=await fs.readdir(folder,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return[];throw e});
  for(const x of xs){
   const key=rel+'/'+x.name,p=path.join(root,key);
   if(x.isSymbolicLink()||(!x.isDirectory()&&!x.isFile()))fail('unexpected-link');
   if(x.isDirectory())await walk(key);
   else entries.set(key,await digestFile(p));
  }
 }
 await walk('content');await walk('review');await walk('public');await walk('.cta-voice-cache');
 return entries;
}
export async function materializeCurrentWorkspace({workspace,sourceRoot,manifest,loadBlob,workingPaths}){
 manifest=verifiedSnapshot(manifest).value; // reject pinned policy overlay before loading bytes
 for(const name of ['scripts','content','src','public'])await copyTrusted(sourceRoot,workspace,name);
 // Fixed release-owned renderer config files (no caller-provided paths).
 for(const n of ['package.json','package-lock.json','tsconfig.json','remotion.config.ts']){
  const src=path.join(sourceRoot,n);const stat=await fs.lstat(src).catch(e=>{if(e.code==='ENOENT')return null;throw e});if(!stat)continue;
  if(!stat.isFile()||stat.isSymbolicLink())fail('release-file');await fs.copyFile(src,path.join(workspace,n));
 }
 // Source tree is image-owned; not the author's real checkout. No .git/.env,
 // review source, user home, provider credential inheritance or mutable code.
 const modules=await fs.realpath(path.join(sourceRoot,'node_modules'));
 await fs.symlink(modules,path.join(workspace,'node_modules'),'dir');
 const working=workingPaths===undefined?null:new Set(workingPaths);const entries=working===null?manifest.entries:manifest.entries.filter(e=>working.has(e.path));
 if(workingPaths!==undefined&&(!Array.isArray(workingPaths)||new Set(workingPaths).size!==workingPaths.length||entries.length!==workingPaths.length))fail('working-set-membership');
 for(const f of entries){
  const p=path.join(workspace,f.path);
  if(f.deleted){await fs.unlink(p).catch(e=>{if(e.code!=='ENOENT')throw e});continue}
  await writeVerifiedFile({file:p,source:await loadBlob(manifest.ownerId,f.sha256,f.bytes),bytes:f.bytes,sha256:f.sha256,replace:true});
 }
 await fs.mkdir(path.join(workspace,'review'),{recursive:true,mode:0o700});
}
async function draftScope(workspace,job){
 const lang=job.args.language??'ru';
 if(!['ru','tg','uz'].includes(lang))fail('draft-language');
 const calendar=JSON.parse(await fs.readFile(path.join(workspace,'content/calendar.json'),'utf8'));
 const item=calendar.items.find(x=>x.date===job.args.date);
 if(!item||typeof item.id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)||item.status!=='planned')fail('non-draft-content');
 const id=item.id,hasPromo=await fs.stat(path.join(workspace,'content/promos',id+'.json')).then(x=>x.isFile()).catch(e=>{if(e.code==='ENOENT')return false;throw e});
 const review=hasPromo?'review/promos/'+id+'/'+lang:'review/'+id+(lang==='ru'?'':'/'+lang);
 const generated=hasPromo?'public/generated/promos/'+id+'/'+lang:'public/generated/'+(lang==='ru'?'':lang+'/')+id;
 const status=await fs.readFile(path.join(workspace,review,'status.json'),'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return{stage:'planned'};throw e});
 if(!['planned','plan-ready','plan-edited','cta-registered'].includes(status.stage))fail('non-draft-stage');
 const published=JSON.parse(await fs.readFile(path.join(workspace,'content/published-posts.json'),'utf8'));
 if(!Array.isArray(published.records)||published.records.some(r=>r.episodeId===id&&(r.language??'ru')===lang))fail('previously-published');
 const reviewPaths=await inventory(workspace);
 for(const p of reviewPaths.keys())if(p.startsWith(review+'/')&&/(?:approval|publication)(?:[._-]|\/)/i.test(p.slice(review.length+1)))fail('draft-contains-protected-history');
 const lab=(lang==='ru'?'content/':'content/locales/'+lang+'/')+'cta-lab.json';
 return p=>p.startsWith(review+'/')||p.startsWith(generated+'/')||job.name==='register_cta_experiment'&&p===lab;
}

async function decodePreparationVideos(workspace,before,after,deadlineMs){
 const videos=[];
 for(const [p,b] of after){
  if(!/^review\/.+\/video\.mp4$/.test(p)||p.split('/').some(x=>x.startsWith('.'))||before.get(p)?.sha256===b.sha256)continue;
  if(Date.now()>=deadlineMs)fail('private-preparation-decode-deadline');
  const file=path.join(workspace,p);
  await new Promise((resolve,reject)=>{
   const child=spawn('ffmpeg',['-nostdin','-v','error','-xerror','-i',file,'-map','0:v:0','-map','0:a:0','-f','null','-'],{cwd:workspace,env:privateCurrentChildEnv(workspace,{}),stdio:['ignore','ignore','ignore']});
   const timer=setTimeout(()=>child.kill('SIGKILL'),Math.max(1,deadlineMs-Date.now()));
   child.on('error',()=>{clearTimeout(timer);reject(Error('native-media-decode'))});child.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('native-media-decode'))});
  });
  videos.push({path:p,sha256:b.sha256,bytes:b.bytes,fullDecode:true});
 }
 return videos;
}
function cleanOutput(value,workspace,depth=0){
 if(depth>30)fail('projection-depth');
 if(value===null||typeof value==='boolean'||typeof value==='number')return value;
 if(typeof value==='string'){
  if(tokenValue.test(value))fail('projection-credential');
  // Preserve owner-facing project-relative references without leaking scratch
  // paths. Canonical payloads (including episode content) otherwise stay intact.
  const projected=value.split(workspace+'/').join('');
  return projected
   .replace(/(^|[\s'"(])\/(?:home|tmp|var|opt|workspace|app|usr|etc|root|Users|private|mnt)(?:\/[^\s'"\)\],;]*)?/gi,'$1[private-path]')
   .replace(/\b(?:file|s3|r2):\/\/[^\s'"\)\],;]+/gi,'[private-url]')
   .replace(/https?:\/\/(?:localhost|127\.|10\.|192\.168\.|169\.254\.|\[?::1)[^\s'"\)\],;]*/gi,'[private-url]')
   .replace(/https?:\/\/[^/\s]*\.r2\.cloudflarestorage\.com(?:\/[^\s'"\)\],;]*)?/gi,'[private-url]')
   .replace(/https?:\/\/[^\s]+[?&](?:X-Amz-Signature|token|sig|access_token)=[^\s'"\)\],;]*/gi,'[private-url]');
 }
 if(Array.isArray(value))return value.map(v=>cleanOutput(v,workspace,depth+1));
 if(!plain(value))fail('projection-shape');
 const o=Object.create(null);
 for(const [k,v] of Object.entries(value)){
  if(['__proto__','prototype','constructor'].includes(k)||forbiddenKey(k))fail('projection-private-field');
  o[k]=cleanOutput(v,workspace,depth+1);
 }
 return o;
}
export function privateCurrentChildEnv(workspace,runtime,delegatedJobDigest){
 // No provider keys/authorization, PATH supplied by trusted package only.
 const env={PATH:process.platform==='darwin'?'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin':'/usr/local/bin:/usr/bin:/bin',HOME:workspace,TMPDIR:workspace,LANG:'C.UTF-8',LC_ALL:'C.UTF-8',TZ:'Asia/Shanghai'};
 // Runtime path values come only from pinned internal release config, never MCP.
 for(const k of ['HSK_AI_WHISPER_BIN','HSK_AI_WHISPER_MODEL','HSK_REMOTION_BROWSER_EXECUTABLE'])
  if(typeof runtime?.[k]==='string'&&path.isAbsolute(runtime[k]))env[k]=runtime[k];
 if(delegatedJobDigest!==undefined){if(!hex(delegatedJobDigest))fail('owner_policy_provenance');env.KANTENT_DELEGATED_POLICY_JOB_DIGEST=delegatedJobDigest;}
 return env;
}
async function stdioCall({workspace,name,args,runtime,delegatedJobDigest,privatePreparationContext,language,timeoutMs=45000}){
 // A single task/process prevents concurrent language or review-draft mutation.
 const child=spawn(process.execPath,(privatePreparationContext?['scripts/cloud-private-preparation-entry.mjs','mcp-server.mjs']:['scripts/mcp-server.mjs']),{cwd:workspace,env:{...privateCurrentChildEnv(workspace,runtime,delegatedJobDigest),...(privatePreparationContext?{KANTENT_PRIVATE_PREPARATION_CONTEXT:JSON.stringify(privatePreparationContext)}:{}),...(['ru','tg','uz'].includes(language)?{HSK_CONTENT_LANGUAGE:language}:{})},stdio:['pipe','pipe','pipe']});
 let buffer='',settled=false;const pending=new Map();let sequence=0;
 function rejectAll(){for(const p of pending.values())p.reject(Error('canonical-stdio-failed'));pending.clear()}
 child.stderr.resume();child.on('error',rejectAll);child.on('exit',rejectAll);child.stdin.on('error',rejectAll);
 child.stdout.setEncoding('utf8');child.stdout.on('data',part=>{
  buffer+=part;if(buffer.length>16*1024*1024){rejectAll();child.kill('SIGKILL');return}
  let n;while((n=buffer.indexOf('\n'))!==-1){const line=buffer.slice(0,n);buffer=buffer.slice(n+1);if(!line.trim())continue;
   try{const m=JSON.parse(line);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error('canonical-rpc-error')):p.resolve(m.result)}}catch{rejectAll();child.kill('SIGKILL')}
  }
 });
 const rpc=(method,params)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')});
 const timer=setTimeout(()=>{rejectAll();child.kill('SIGKILL')},timeoutMs);
 try{
  await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'kantent-private-current-source',version:'1'}});
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
  const list=(await rpc('tools/list',{})).tools;
  if(!Array.isArray(list)||list.length!==canonicalMcpNames.length||[...list.map(x=>x.name)].sort().join()!==[...canonicalMcpNames].sort().join())fail('canonical-inventory-changed');
  if(!name)return{tools:list};
  const result=await rpc('tools/call',{name,arguments:args});
  if(result?.isError===true){
   let detail='';try{const t=result.content?.[0]?.text;if(typeof t==='string')detail=cleanOutput(t.slice(0,500),workspace)}catch{}
   fail('canonical-input-or-operation-rejected'+(detail?': '+detail:''));
  }
  const value=result?.structuredContent??JSON.parse(result.content[0].text);
  settled=true;return cleanOutput(value,workspace);
 }finally{clearTimeout(timer);child.stdin.end();child.kill('SIGKILL'); if(child.exitCode===null&&child.signalCode===null)await new Promise(r=>child.once('exit',r));if(!settled)pending.clear()}
}
export function canonicalAvailability(){
 return CAPABILITIES.filter(x=>x.canonical).map(x=>({name:x.name,stage:x.stage,effect:x.effect,
  state:allowedReads.has(x.name)||draftWrites.has(x.name)?'implemented-private-snapshot':x.gate==='owner-exact-approval'||x.name==='ai_control'?'implemented-private-dispatch':'blocked',
  reason:allowedReads.has(x.name)||draftWrites.has(x.name)?'requires-verified-live-source-and-owner':x.gate==='owner-exact-approval'?'requires-exact-candidate-and-owner-proof':x.name==='ai_control'?'requires-scoped-owner-command':'no-private-adapter'}));
}
async function assertProof(authorize,query,scope){
 if(typeof authorize!=='function')fail('owner-proof-required');
 const p=await authorize(query);
 if(!plain(p)||p.verified!==true||p.ownerId!==query.ownerId||p.jobDigest!==query.jobDigest||p.snapshotDigest!==query.snapshotDigest||p.sourceRevision!==query.sourceRevision||
   !Number.isSafeInteger(p.epoch)||p.epoch<0||p.epoch!==query.epoch||!Array.isArray(p.scopes)||!p.scopes.includes(scope)||
   (scope==='kantent.manage'&&p.sourceVersionVerified!==true))fail('owner-proof-invalid');
 return p;
}
// Called ONLY by a private authenticated supervisor with a server-loaded job and immutable snapshot.
// loadBlob & authorize are trusted adapters; this is not a public API and never accepts owner identity from tool args.
export async function prepareCanonicalTask({job,manifest,sourceRoot,sourceRevision,authorize,loadBlob,runtime={},scratch=os.tmpdir(),storeBlob,storeStream,releaseCommit,gitSourceProof,deadlineMs,zernioReadback,fence,workingPaths,voiceRuntime,onFreshVoice,verifyLocalWhisperRuntime}){
 const snap=verifiedSnapshot(manifest);
 if(!plain(job)||job.ownerId!==manifest.ownerId||!id(job.ownerId)||job.snapshotDigest!==snap.digest||sourceRevision!==manifest.sourceRevision||
   !hex(sourceRevision)||!Number.isSafeInteger(job.epoch)||job.epoch<0||!plain(job.args))fail('job-source-mismatch');
 const cap=CAPABILITIES.find(x=>x.name===job.name&&x.canonical);
 if(!cap||!allowedReads.has(job.name)&&!draftWrites.has(job.name))return{state:'blocked',reason:'canonical-policy-or-runtime-not-wired'};
 if(isOwnerPolicy(job.name))validateOwnerPolicyArgs(job.name,job.args);
 if(isCurrentVoice(job.name))validateCurrentVoiceArgs(job.name,job.args);
 if(isCurrentAnalytics(job.name))validateCurrentAnalyticsArgs(job.name,job.args);
 const toolDigest=await lifecycleDigest({name:job.name,ownerId:job.ownerId,payload:job.args});
 const jobDigest=sha(JSON.stringify({toolDigest,snapshotDigest:snap.digest,sourceRevision,epoch:job.epoch}));
 if(job.digest!==jobDigest)fail('job-digest-mismatch');
 const scope=cap.effect==='write'?'kantent.manage':'kantent.read',query={ownerId:job.ownerId,jobDigest,snapshotDigest:snap.digest,sourceRevision,epoch:job.epoch};
 await assertProof(authorize,query,scope);
 const prep=isPrivatePreparation(job.name);
 let context;
 if(prep){
  if(!gitSourceProof||gitSourceProof.releaseCommit!==releaseCommit||!Number.isSafeInteger(deadlineMs)||deadlineMs<=Date.now())fail('private-preparation-source-required');
  const expected={mode:'private-preview',releaseCommit,releaseDigest:sourceRevision,snapshotDigest:snap.digest};
  requireVerifiedCloudPreviewSource({expected,verifyGitHubSource:()=>gitSourceProof});
  context={kind:'trusted-private-preparation-v1',toolName:job.name,expected,proof:gitSourceProof};
 }
 const workspace=await fs.realpath(await fs.mkdtemp(path.join(scratch,'kantent-current-')));
 try{
  await materializeCurrentWorkspace({workspace,sourceRoot,manifest:snap.value,loadBlob,workingPaths});
  const policy=isOwnerPolicy(job.name),zernio=job.name==='record_zernio_publication',voice=isCurrentVoice(job.name),analytics=isCurrentAnalytics(job.name);
  if(zernio)validateCurrentZernioArgs(job.args);
  const ledger=policy?ownerPolicyLedger(job.name,job.args):null;
  if(policy&&!snap.value.entries.some(e=>e.path===ledger&&!e.deleted))fail('owner_policy_snapshot_unseeded');
  const policyBefore=policy?JSON.parse(await fs.readFile(path.join(workspace,ledger),'utf8')):null;
  let canChange=cap.effect==='write'?(zernio||voice||analytics?null:policy?p=>p===ledger:prep?await preparationScope(workspace,job):await draftScope(workspace,job)):null;
  const media=await prepareMediaRead(workspace,snap.value,job);
  if(media?.blocked){await assertProof(authorize,query,scope);return{state:'verified',value:media.blocked,sourceDigest:snap.digest,jobDigest};}
  const before=await inventory(workspace);
  let value;
  if(analytics){
   const guard=async()=>{if(!Number.isSafeInteger(deadlineMs)||deadlineMs<=Date.now())fail('private_analytics_deadline');await assertProof(authorize,query,scope);};
   const r=await executeCurrentAnalytics({workspace,job,manifest:snap.value,sourceRevision,guard});
   if(r.blocked){await guard();return{state:'verified',value:{state:'blocked',reason:r.blocked},sourceDigest:snap.digest,jobDigest};}
   value=cleanOutput(r.value,workspace);canChange=(p,a,b)=>p===r.ledgerPath&&!!a&&!!b;
  }else if(voice){
   const out=await executeCurrentVoiceOperation({workspace,job,manifest:snap.value,sourceRevision,releaseCommit,gitSourceProof,authorize,runtime,fence,deadlineMs,voiceRuntime,onFreshVoice,verifyLocalWhisperRuntime,
    callCanonical:({workspace,name,args})=>stdioCall({workspace,name,args,runtime,language:job.args.language,timeoutMs:Math.max(1,Math.min(45000,deadlineMs-Date.now()-1000))})});
   value=cleanOutput(out.value,workspace);canChange=out.canChange;
  }else if(zernio){
   if(!Number.isSafeInteger(fence)||fence<1||!Number.isSafeInteger(deadlineMs)||deadlineMs<=Date.now())fail('private-zernio-context');
   const guard=async identity=>{
    if(identity.scope!==scope||identity.ownerId!==query.ownerId||identity.jobDigest!==query.jobDigest||identity.epoch!==query.epoch||identity.fence!==fence||
      identity.snapshotDigest!==query.snapshotDigest||identity.sourceRevision!==query.sourceRevision||Date.now()>=deadlineMs)return false;
    await assertProof(authorize,query,scope);return true;
   };
   const out=await executeCurrentZernioReadback({job,manifest:snap.value,fence,envelope:zernioReadback,guard,
    callCanonical:(name,args)=>stdioCall({workspace,name,args,runtime,language:job.args.language??'ru',timeoutMs:Math.max(1,Math.min(45000,deadlineMs-Date.now()-1000))})});
   value=out.value;const allowed=new Set(out.allowedEffects);canChange=(p,_a,b)=>!!b&&allowed.has(p);
  }else value=await stdioCall({workspace,name:job.name,args:job.args,runtime,delegatedJobDigest:policy?jobDigest:undefined,privatePreparationContext:context,...(prep?{timeoutMs:Math.max(1,deadlineMs-Date.now()-1000)}:{})});
  const after=await inventory(workspace),delta=[];
  const nativeMedia=prep?await decodePreparationVideos(workspace,before,after,deadlineMs):null;
  if(policy){
   const appended=verifyOwnerPolicyLedger({name:job.name,args:job.args,jobDigest,before:policyBefore,after:JSON.parse(await fs.readFile(path.join(workspace,ledger),'utf8'))});
   if(value?.correction?.id!==appended.id)fail('owner_policy_receipt');
  }
  if(job.name==='inspect_spoken_scene'){
   const artifacts=await sceneReadArtifacts({workspace,context:media,job,value,before,after,storeBlob});
   await assertProof(authorize,query,scope);
   // The canonical folder is ephemeral and removed in finally. Expose only
   // receipt-bound private evidence, not a dead scratch filesystem path.
   const {folder:discard,...rest}=value;
   return{state:'verified',value:{...rest,mediaAvailable:artifacts.length>0,...(artifacts.length?{artifactAccess:'current.get',artifactCount:artifacts.length}:{})},artifacts,sourceDigest:snap.digest,jobDigest};
  }
  for(const p of new Set([...before.keys(),...after.keys()])){
   const a=before.get(p),b=after.get(p);if(a?.sha256===b?.sha256&&a?.bytes===b?.bytes)continue;
   if(cap.effect==='read')fail('unexpected-read-write');
   // Canonical edits create/replace per-episode review metadata and invalidate
   // disposable derived outputs; preserve old immutable objects and history.
   if(!dataPath(p)||!canChange(p,a,b)||policy&&!b)fail('unexpected-draft-effect');
   if(b&&typeof storeBlob!=='function'&&!((prep||voice)&&typeof storeStream==='function'))fail('private-receipt-store-required');
   if(b){
    let receipt;
    if((prep||voice)&&typeof storeStream==='function')receipt=await storeStream({ownerId:job.ownerId,sha256:b.sha256,bytes:b.bytes,stream:createReadStream(path.join(workspace,p))});
    else {const bytes=await fs.readFile(path.join(workspace,p));if(sha(bytes)!==b.sha256||bytes.length!==b.bytes)fail('delta-mismatch');receipt=await storeBlob({ownerId:job.ownerId,sha256:b.sha256,bytes});}
    if(!plain(receipt)||receipt.ownerId!==job.ownerId||receipt.sha256!==b.sha256||receipt.bytes!==b.bytes)fail('private-blob-receipt-invalid');
   }
   delta.push({path:p,previous:a?.sha256??null,...(b??{deleted:true})});
  }
  if(policy&&(delta.length!==1||delta[0].path!==ledger))fail('owner_policy_ledger');
  if(analytics&&delta.length!==1)fail('owner_analytics_ledger');
  if(cap.effect==='read'){
   const artifacts=job.name==='get_expert_voice_sample'?await expertReadArtifacts(workspace,media,value):[];
   await assertProof(authorize,query,scope);
   return{state:'verified',value:artifacts.length?{...value,mediaAvailable:true,artifactAccess:'current.get',artifactCount:artifacts.length}:value,...(artifacts.length?{artifacts}:{}),sourceDigest:snap.digest,jobDigest};
  }
  const overlay=new Map(snap.value.entries.map(x=>[x.path,x]));for(const d of delta){const {previous,...entry}=d;overlay.set(entry.path,entry);}
  const next=verifiedSnapshot({...snap.value,entries:[...overlay.values()]});
  await assertProof(authorize,query,scope);
  // Not committed yet: the authoritative store must atomically CAS the owner
  // epoch and exact previous digest, then record this immutable job receipt.
  // Replaying the same job must return that durable receipt, not run again.
  return {state:'prepared',value:prep?{...value,privatePreparation:{sourceAttested:true,verifiedNewVideos:nativeMedia,visualVerdict:'HOLD',publicationAuthorized:false}}:value,receipt:{version:1,...query,nextDigest:next.digest,delta:delta.sort(compare)},next:next.value};
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
}
export async function canonicalJob({name,args,manifest,epoch}){
 const snap=verifiedSnapshot(manifest),toolDigest=await lifecycleDigest({name,ownerId:manifest.ownerId,payload:args});
 return {ownerId:manifest.ownerId,epoch,name,args,snapshotDigest:snap.digest,digest:sha(JSON.stringify({toolDigest,snapshotDigest:snap.digest,sourceRevision:manifest.sourceRevision,epoch}))};
}

// Provider-neutral durable private snapshot store contract:
// claim(job) -> {state:'claimed',fence,manifest} | {state:'replay',result} | blocked
// putBlob()/readBlob() keyed only by server-attested owner + content hash.
// commit(job,fence,prepared) must check unexpired lease/fence, current active
// owner epoch and exact source snapshot CAS in ONE authoritative transaction;
// retries return that exact durable receipt. This module cannot infer that a
// cloud provider implements those guarantees. Never pass a fake store in prod.
export async function runCanonicalJob({store,job,sourceRoot,sourceRevision,authorize,runtime,scratch}){
 for(const k of ['claim','readBlob','putBlob','commit','release'])if(typeof store?.[k]!=='function')fail('private-snapshot-store-required');
 // Recheck auth BEFORE any receipt disclosure/claim. Claim additionally checks
 // owner consent epoch in the authoritative store and source snapshot head.
 const cap=CAPABILITIES.find(x=>x.name===job?.name&&x.canonical);
 if(!cap||!allowedReads.has(job.name)&&!draftWrites.has(job.name))return{state:'blocked',reason:'canonical-policy-or-runtime-not-wired'};
 const query={ownerId:job.ownerId,jobDigest:job.digest,snapshotDigest:job.snapshotDigest,sourceRevision,epoch:job.epoch};
 await assertProof(authorize,query,cap.effect==='write'?'kantent.manage':'kantent.read');
 const claim=await store.claim(job);
 if(claim.state==='replay')return claim.result;
 if(claim.state!=='claimed')return{state:'blocked',reason:claim.reason??'private-snapshot-not-claimable'};
 try{
  const prepared=await prepareCanonicalTask({job,manifest:claim.manifest,sourceRoot,sourceRevision,authorize,runtime,scratch,
    loadBlob:(ownerId,sha256,bytes)=>store.readBlob(ownerId,sha256,bytes),storeBlob:entry=>store.putBlob(entry)});
  if(prepared.state==='prepared'){
   const result=await store.commit(job,claim.fence,prepared);
   if(result?.state!=='committed'||result.receipt?.jobDigest!==job.digest||result.receipt?.nextDigest!==prepared.receipt.nextDigest)fail('durable-commit-unverified');
   return result;
  }
  return prepared;
 }finally{await store.release(job,claim.fence)}
}

// Reuse unchanged private source/delta and original stdio for the exact-owner transport.
export {inventory as inventoryCurrentData,stdioCall as callCurrentNativeStdio,cleanOutput as projectCurrentOutput};
