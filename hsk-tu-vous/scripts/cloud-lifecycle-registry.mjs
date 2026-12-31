// Source-only lifecycle capability contract. No network, shell, provider,
// production scheduler, auth Worker changes or implicit adapter registration.

const rows = [
  ['plan_studio_production','planning','read','control','none','scripts/studio/production-control.mjs'],
  ['get_studio_production','qa','read','runner','none','scripts/studio/cloud/receipt.mjs'],
  ['verify_studio_production','qa','write','runner','owner-command','scripts/studio/production-control.mjs'],
  ['start_studio_production','production','write','runner','voice-render-policy','scripts/studio/production-control.mjs'],
  ['inspect_spoken_scene','qa','read','runner','none','scripts/ai-scene.mjs'],
  ['inspect_export','qa','read','runner','none','scripts/ai-media-audit.mjs'],
  ['check_voice_environment','voice','read','runner','none','scripts/voice-runtime.mjs'],
  ['ai_control','recovery','write','control','owner-command','scripts/ai-control.mjs'],
  ['recommend_skills','montage','read','control','none','scripts/skill-router.mjs'],
  ['get_weekly_content_plan','planning','read','control','none','scripts/weekly-autopilot.mjs'],
  ['get_content_experiments','analytics','read','control','none','scripts/experiments.mjs'],
  ['get_promo_plan','planning','read','control','none','scripts/promo-plan.mjs'],
  ['preview_semantic_shots','montage','read','control','none','scripts/semantic-shot-adviser.mjs'],
  ['list_planned_dates','planning','read','control','none','content/calendar.json'],
  ['get_voice_profile','voice','read','control','none','scripts/voice-language.mjs'],
  ['approve_voice_profile','voice','write','control','owner-exact-approval','scripts/mcp-server.mjs'],
  ['approve_voice_model_for_sample','voice','write','control','owner-exact-approval','scripts/voice-language.mjs'],
  ['record_expert_voice_choice','voice','write','control','owner-exact-approval','scripts/expert-audition.mjs'],
  ['authorize_expert_voice_sample','voice','write','control','owner-exact-approval','scripts/expert-audition.mjs'],
  ['get_expert_voice_sample','preview','read','runner','none','scripts/expert-audition.mjs'],
  ['approve_expert_voice_sample','voice','write','control','owner-exact-approval','scripts/expert-audition.mjs'],
  ['get_production_plan','script','read','control','none','scripts/mcp-server.mjs'],
  ['update_production_plan','script','write','control','source-version','scripts/mcp-server.mjs'],
  ['generate_voice','voice','write','runner','voice-policy','scripts/generate-voice-gemini.mjs'],
  ['import_voice_artifacts','captions','write','runner','artifact-policy','scripts/import-voice.mjs'],
  ['render_video_package','montage','write','runner','render-policy','scripts/render-episode.mjs'],
  ['prepare_expert_video','production','write','runner','voice-render-policy','scripts/expert-prepare.mjs'],
  ['prepare_video_for_date','production','write','runner','voice-render-policy','scripts/bilingual-production.mjs'],
  ['prepare_today_video','production','write','runner','voice-render-policy','scripts/today-formats.mjs'],
  ['get_video_status','preview','read','control','none','scripts/mcp-server.mjs'],
  ['get_platform_cta_status','script','read','control','none','scripts/platform-cta.mjs'],
  ['get_cta_learning_status','analytics','read','control','none','scripts/mcp-server.mjs'],
  ['record_cta_correction','script','write','control','owner-command','scripts/mcp-server.mjs'],
  ['register_cta_experiment','planning','write','control','source-version','scripts/mcp-server.mjs'],
  ['record_cta_analytics','analytics','write','control','verified-readback','scripts/mcp-server.mjs'],
  ['promote_cta_pattern','analytics','write','control','owner-exact-approval','scripts/mcp-server.mjs'],
  ['get_hook_learning_status','analytics','read','control','none','scripts/mcp-server.mjs'],
  ['record_hook_correction','script','write','control','owner-command','scripts/mcp-server.mjs'],
  ['record_hook_analytics','analytics','write','control','verified-readback','scripts/mcp-server.mjs'],
  ['approve_expert_video_package','preview','write','control','owner-exact-approval','scripts/expert-publication.mjs'],
  ['approve_video_package','preview','write','control','owner-exact-approval','scripts/approve-package.mjs'],
  ['record_zernio_publication','publication','write','control','verified-publication-readback','scripts/publication-ledger.mjs']
];
const additional = [
  // These are future adapters, not existing local MCP tools. They delegate the
  // existing product/scheduler source of truth; they do not create new schedulers.
  ['schedule_approved_publication','publication','write','provider','publication-policy','scripts/zernio-approved-publish.mjs'],
  ['get_verified_platform_analytics','analytics','read','provider','verified-readback','scripts/zernio-v2-analytics.mjs'],
  ['get_product_outcomes','analytics','read','control','none','scripts/ai-outcomes.mjs'],
  ['ingest_verified_product_readback','analytics','write','control','verified-product-readback','scripts/ai-outcomes.mjs'],
  ['ingest_verified_support_feedback','analytics','write','control','verified-support-readback','scripts/ai-support-readback.mjs'],
  ['recover_existing_job','recovery','write','control','recovery-policy','scripts/ai-operations.mjs'],
  ['render_existing_hyperframes_project','montage','write','runner','render-policy','videos/'],
  ['prepare_synthetic_preview','preview','write','runner','fixture-only','scripts/cloud-local-preview-runner.mjs']
];
const isObject = x => x!==null && typeof x==='object' && !Array.isArray(x) &&
  (Object.getPrototypeOf(x)===Object.prototype || Object.getPrototypeOf(x)===null);
const id=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const hex=/^[a-f0-9]{64}$/;
const forbiddenKey=k=>['__proto__','prototype','constructor'].includes(k)||/^(?:authorization|cookie|setcookie|password|secret|token|accesstoken|refreshtoken|sessiontoken|apikey|apitoken|privatekey|credential|credentials|learnerid|userid|email|phone|phonenumber|address|rawmessages|rawconversation|privatemessage|customerid|customername)$/.test(k.toLowerCase().replace(/[_-]/g,''));
const suspiciousValue=/(?:-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\bBearer\s+[A-Za-z0-9._~-]{24,}\b|\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b)/;
const matches=(v,re)=>typeof v==='string' && re.exec(v)?.[0]===v;
function stable(v, depth=0) {
  if(depth>16)throw Error('input-depth');
  if(typeof v==='string'){if(suspiciousValue.test(v))throw Error('disallowed-value');return JSON.stringify(v);}
  if(v===null || typeof v==='boolean')return JSON.stringify(v);
  if(typeof v==='number' && Number.isFinite(v))return JSON.stringify(v);
  if(Array.isArray(v))return '['+v.map(x=>stable(x,depth+1)).join(',')+']';
  if(!isObject(v))throw Error('invalid-json');
  const keys=Object.keys(v).sort();
  if(keys.some(forbiddenKey))throw Error('disallowed-field');
  return '{'+keys.map(k=>JSON.stringify(k)+':'+stable(v[k],depth+1)).join(',')+'}';
}
function deepFreeze(value){if(value&&typeof value==='object'){for(const x of Object.values(value))deepFreeze(x);Object.freeze(value);}return value;}
function boundedJson(v) {
  const s=stable(v);
  if(new TextEncoder().encode(s).byteLength>65536)throw Error('input-size');
  return s;
}
function descriptor([name,stage,effect,route,gate,entrypoint],canonical) {
  return Object.freeze({name,stage,effect,route,gate,entrypoint,canonical,
    scope:'kantent.'+stage+'.'+effect, execution:effect==='read'?'direct':'durable-job'});
}
export const CAPABILITIES=Object.freeze([...rows.map(r=>descriptor(r,true)),...additional.map(r=>descriptor(r,false))]);
const byName=new Map(CAPABILITIES.map(c=>[c.name,c]));
export const canonicalMcpNames=Object.freeze(CAPABILITIES.filter(c=>c.canonical).map(c=>c.name));
export const capabilityByName=name=>byName.get(name)??null;
function actorValid(actor) {
  return isObject(actor)&&actor.transportVerified===true&&matches(actor.ownerId,id)&&
    Array.isArray(actor.scopes)&&actor.scopes.length<=64&&actor.scopes.every(s=>typeof s==='string'&&s.length<=100);
}
function ownAdapter(adapters,name) {
  return isObject(adapters)&&Object.hasOwn(adapters,name)?adapters[name]:null;
}
function response(state,name,reason){return{state,capability:name,reason};}
// Only verified transport claims are passed as actor; never use payload owner IDs.
export function describeLifecycle(actor,{adapters={}}={}){
  if(!actorValid(actor))return[];
  return CAPABILITIES.filter(c=>actor.scopes.includes(c.scope)).map(c=>({...c,state:
    ownAdapter(adapters,c.name)?'requires-runtime-proof':'unavailable',reason:
    ownAdapter(adapters,c.name)?'adapter-not-yet-probed':'adapter-not-configured'}));
}
export async function lifecycleDigest({name,ownerId,payload}) {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(boundedJson({schemaVersion:1,name,ownerId,payload})));
  return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function dispatchLifecycle(request,{actor,adapters={},verifyGate}={}){
  const name=isObject(request)&&matches(request.capability,/^[a-z][a-z0-9_]{0,95}$/)?request.capability:null;
  const cap=byName.get(name);
  if(!actorValid(actor))return response('rejected',name,'owner-transport-required');
  if(!cap)return response('rejected',null,'unknown-capability');
  if(!actor.scopes.includes(cap.scope))return response('rejected',name,'scope-denied');
  if(!isObject(request)||!Object.keys(request).every(k=>['capability','payload','authorizationRef'].includes(k))||
    !isObject(request.payload)||Object.hasOwn(request.payload,'ownerId')||
    (request.authorizationRef!==undefined&&!matches(request.authorizationRef,id)))return response('rejected',name,'invalid-request');
  if(name==='ai_control'&&request.payload.source!=='owner')return response('rejected',name,'owner-command-required');
  const authorizationRef=request.authorizationRef;
  let digest,payload;
  try{payload=deepFreeze(JSON.parse(boundedJson(request.payload)));digest=await lifecycleDigest({name,ownerId:actor.ownerId,payload});}
  catch{return response('rejected',name,'invalid-payload');}
  const adapter=ownAdapter(adapters,name);
  if(!adapter||typeof adapter.validate!=='function'||typeof adapter.probe!=='function'||
    (cap.effect==='write'?typeof adapter.enqueue!=='function':typeof adapter.read!=='function'||typeof adapter.project!=='function'))
    return response('unavailable',name,'canonical-adapter-not-configured');
  // Validate using the existing canonical schema (or exact artifact-ID transport
  // translation) rather than inventing a second permissive input contract.
  try{if(await adapter.validate(payload)!==true)return response('rejected',name,'canonical-input-rejected');}
  catch{return response('rejected',name,'canonical-input-rejected');}
  if(cap.gate!=='none'){
    if(typeof verifyGate!=='function')return response('blocked',name,'policy-verifier-not-configured');
    let proof;
    try{proof=await verifyGate({gate:cap.gate,capability:name,ownerId:actor.ownerId,digest,
      authorizationRef,payload});}catch{return response('blocked',name,'policy-proof-unavailable');}
    if(!isObject(proof)||proof.allowed!==true||proof.ownerId!==actor.ownerId||proof.digest!==digest||
      proof.capability!==name||!matches(proof.evidenceId,id))return response('blocked',name,'policy-proof-not-bound');
  }
  let readiness;
  try{readiness=await adapter.probe({ownerId:actor.ownerId,capability:name,digest});}
  catch{return response('unavailable',name,'runtime-probe-failed');}
  if(!isObject(readiness)||readiness.available!==true||!matches(readiness.evidenceId,id))
    return response('unavailable',name,'runtime-not-verified');
  const context=Object.freeze({ownerId:actor.ownerId,capability:name,digest,payload});
  try{
    if(cap.effect==='write'){
      // Adapter must use the existing durable owner+digest idempotency/fencing;
      // this contract has no fake queue or retry scheduling.
      const receipt=await adapter.enqueue(context);
      if(!isObject(receipt)||receipt.ownerId!==actor.ownerId||receipt.digest!==digest||
        !matches(receipt.digest,hex)||!matches(receipt.jobId,id)||
        !['queued','already-queued','running','completed'].includes(receipt.state))
        return response('blocked',name,'durable-receipt-not-verified');
      return {state:receipt.state,capability:name,jobId:receipt.jobId,digest};
    }
    const result=await adapter.project(await adapter.read(context));
    // Canonical adapter projects an aggregate/preview descriptor, never raw
    // secret, provider token, personal learner or support conversation records.
    boundedJson(result);
    return {state:'verified',capability:name,result,evidenceId:readiness.evidenceId};
  }catch{return response('blocked',name,'canonical-adapter-failed');}
}
