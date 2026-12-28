// Native voice operation inside already verified disposable workspace.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {prepareCurrentVoiceImport,prepareCurrentVoiceReuse} from './current-voice-import.mjs';
import {launchCurrentFreshVoice} from './current-fresh-voice.mjs';
import {validateCurrentVoiceArgs,voiceScopeFromCalendar,voiceEffectAllowed} from './current-voice-operation-contract.mjs';
const fail=x=>{throw Error(x)},SHA=x=>createHash('sha256').update(x).digest('hex');
const USAGE=['review/.ai-control/provider-usage.jsonl','review/.ai-control/usage.jsonl'];
async function readUsage(workspace,p){const f=path.join(workspace,p),st=await fs.lstat(f).catch(e=>{if(e.code==='ENOENT')return null;throw e});if(!st)return Buffer.alloc(0);if(!st.isFile()||st.isSymbolicLink()||st.size>32*1024*1024)fail('voice-usage-proof-size');return fs.readFile(f)}
async function verifyUsage(workspace,prior,scope,transport){
 let contradiction=false;
 for(const p of USAGE){const before=prior.get(p),after=await readUsage(workspace,p);if(after.equals(before))continue;
  if(after.length<before.length||!after.subarray(0,before.length).equals(before)||after.at(-1)!==10)fail('voice-usage-append-proof');
  const lines=after.subarray(before.length).toString('utf8').trimEnd().split('\n');if(lines.length>1000)fail('voice-usage-append-bound');
  for(const line of lines){const r=JSON.parse(line);
   if(p.includes('provider-usage')){
    const fields=['at','job','language','stage','provider','status','durationMs','inputTokens','outputTokens','cachedTokens','costCredits'];
    if(Object.keys(r).sort().join(',')!==fields.sort().join(',')||r.job!==SHA(JSON.stringify([scope.id,scope.lang]))||r.language!==scope.lang||r.provider!==(transport??'openrouter')||!['tts','stt'].includes(r.stage)||!Number.isFinite(Date.parse(r.at))||
     !(r.status===null||Number.isSafeInteger(r.status))||['durationMs','inputTokens','outputTokens','cachedTokens','costCredits'].some(k=>r[k]!==null&&(!Number.isFinite(r[k])||r[k]<0)))fail('voice-provider-usage-proof');
    if(r.costCredits>0)contradiction=true;
   }else fail('voice-unexpected-operation-usage');
  }
 }
 return contradiction;
}
async function verifyNewCtaCache(workspace,manifest){
 const old=new Set(manifest.entries.filter(e=>!e.deleted&&e.path.startsWith('.cta-voice-cache/')).map(e=>e.path));
 const root=path.join(workspace,'.cta-voice-cache'),dirs=await fs.readdir(root,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return[];throw e});
 for(const dir of dirs){
  const prefix='.cta-voice-cache/'+dir.name+'/';if([...old].some(p=>p.startsWith(prefix)))continue;
  if(!dir.isDirectory()||! /^[a-f0-9]{64}$/.test(dir.name))fail('voice-cache-new-path');
  const f=n=>fs.readFile(path.join(workspace,prefix+n)),r=JSON.parse(await f('receipt.json'));
  if(r.key!==dir.name||r.audioSha256!==SHA(await f('voice.wav'))||r.wordsSha256!==SHA(await f('words.json'))||r.captionsSha256!==SHA(await f('captions.vtt')))fail('voice-cache-new-receipt');
 }
}
export async function executeCurrentVoiceOperation({workspace,job,manifest,sourceRevision,releaseCommit,gitSourceProof,authorize,callCanonical,runtime,fence,deadlineMs,voiceRuntime,onFreshVoice,verifyLocalWhisperRuntime}){
 validateCurrentVoiceArgs(job.name,job.args);
 const calendar=JSON.parse(await fs.readFile(path.join(workspace,'content/calendar.json'),'utf8')),scope=voiceScopeFromCalendar(job,calendar,manifest);
 const block=reason=>({value:{state:'blocked',reason,episodeId:scope.id,language:scope.lang,providerRequests:0,publicationAuthorized:false},canChange:()=>false});
 const verification=async()=>gitSourceProof;
 if(job.name==='import_voice_artifacts'){
  if(!gitSourceProof||gitSourceProof.releaseCommit!==releaseCommit)return block('private-voice-source-attestation-unavailable');
  const out=await prepareCurrentVoiceImport({workspace,job,manifest,releaseCommit,verifyGitHubSource:verification,authorize});
  const allowed=new Set(out.allowedEffects);return{value:out.value,canChange:(p,_a,b)=>!!b&&allowed.has(p)};
 }
 if(job.args.forceNewTake===true)return block('fresh-voice-new-take-exact-owner-policy-required');
 const review=scope.review+'/episode.json',ref=manifest.entries.find(e=>!e.deleted&&e.path===review);
 // Inspect the exact owner working copy. An actual intact imported take must
 // use canonical reuse; a corrupted imported take is never silently bought.
 let ep=null;
 if(ref)ep=JSON.parse(await fs.readFile(path.join(workspace,review),'utf8'));
 if(ep?.audioSrc&&ep.audioSha256&&ep.captionSource==='gemini-word-timestamps'&&Array.isArray(ep.captions)&&ep.captions.length){
  try{
   const r=await prepareCurrentVoiceReuse({workspace,job,manifest,authorize,callCanonical});
   return{value:{...r.value,episodeId:scope.id,language:scope.lang},canChange:()=>false};
  }catch{return block('existing-imported-voice-needs-verified-restore-no-new-take')}
 }
 if(voiceRuntime?.enabled!==true)return block('fresh-voice-provider-not-enabled');
 if(!gitSourceProof||gitSourceProof.releaseCommit!==releaseCommit||!Number.isSafeInteger(deadlineMs)||deadlineMs<=Date.now()||typeof onFreshVoice!=='function')return block('fresh-voice-source-runtime-unverified');
 const beforeUsage=new Map();for(const p of USAGE)beforeUsage.set(p,await readUsage(workspace,p));
 let active;
 try{
  active=await launchCurrentFreshVoice({workspace,job,manifest,releaseCommit,authorize,verifyGitHubSource:verification,runtime,fence,deadlineMs,enabled:true,transport:voiceRuntime.transport??"openrouter",
   verifyCacheCompleteness:async q=>{const p=voiceRuntime.cacheProof;if(!p||Object.entries(q).some(([k,v])=>p[k]!==v))fail('fresh-voice-cache-proof');return p},
   verifyLocalWhisperRuntime});
 }catch(e){return block(typeof e?.message==='string'&&/^(?:fresh-voice|voice-old-take|voice-cache|voice-plan|voice-import-source|private-voice)[a-z0-9-]+$/.test(e.message)?e.message:'fresh-voice-preflight-unverified')}
 try{
  await onFreshVoice(active);
  const r=await active.completion;
  if(!r.allowedScope||r.episodeId!==scope.id||r.language!==scope.lang)fail('fresh-voice-no-authorized-checkpoint');
  const contradiction=await verifyUsage(workspace,beforeUsage,scope,voiceRuntime.transport);await verifyNewCtaCache(workspace,manifest);
  const v={state:contradiction?'voice-held-preserve-checkpoint':r.state,...(contradiction?{reason:'provider-cost-proof-contradiction'}:{}),episodeId:scope.id,language:scope.lang,takeDigest:r.takeDigest,voiceTextHash:r.voiceTextHash??null,audioSha256:r.audioSha256??null,
   sampleProfile:r.allowedScope.sampleProfile??null,publicationAuthorized:false};
  return{value:v,canChange:(p,a,b)=>voiceEffectAllowed({job,scope,value:v,p,before:a,after:b})};
 }finally{active.stop()}
}
