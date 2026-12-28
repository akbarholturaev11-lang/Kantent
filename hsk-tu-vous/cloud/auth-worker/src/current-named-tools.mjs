import {z} from 'zod';
import declarations from './canonical-tool-declarations.json' with {type:'json'};
const HASH='^[0-9a-f]{64}$',EXACT=new Set(['approve_voice_profile','approve_voice_model_for_sample','record_expert_voice_choice','authorize_expert_voice_sample','approve_expert_voice_sample','approve_video_package','approve_expert_video_package','promote_cta_pattern']);
const VOICE_SHAPE=new Set(['approve_voice_profile','approve_voice_model_for_sample','approve_expert_voice_sample']);
const MANUAL=new Set(['record_cta_analytics','record_hook_analytics']);
const copy=x=>JSON.parse(JSON.stringify(x));
const string={type:'string'};
const omit=(s,k)=>{delete s.properties[k];if(s.required)s.required=s.required.filter(x=>x!==k)};
function requireProps(s,...keys){s.required=[...new Set([...(s.required||[]),...keys])]}
export const declaredNames=()=>Object.keys(declarations);
export function publicNamedInput(name,effect){
 const d=declarations[name];if(!d)throw Error('unknown original tool');
 const s=copy(d.inputSchema);s.additionalProperties=false;
 if(name==='ai_control')omit(s,'source');
 if(VOICE_SHAPE.has(name))omit(s,'confirmation');
 if(name==='promote_cta_pattern')omit(s,'ownerConfirmed');
 if(MANUAL.has(name)){
  for(const k of ['ownerConfirmedManuallyPublished','ownerConfirmedPublished'])omit(s,k);
  s.properties.observationSource={type:'string',enum:['manual','provider'],description:'Manual observation is labelled as such. Provider mode requires a verified readback.'};
  s.properties.publicationSource={type:'string',enum:['recorded-receipt','manual-reported']};
  if(name==='record_hook_analytics')s.properties.postReference={...string,maxLength:180};
  requireProps(s,'observationSource');
 }
 if(name==='record_zernio_publication'){
  const item=s.properties.platforms.items;const props=item.properties;item.properties={platform:props.platform,accountId:{type:'string',pattern:'^[0-9a-f]{24}$'},accountName:{type:'string',maxLength:180},postId:{type:'string',pattern:'^[0-9a-f]{24}$'}};item.required=['platform','accountId'];item.additionalProperties=false;
 }
 if(effect==='write'||name==='ai_control'){
  s.properties.expectedSourceDigest={type:'string',pattern:HASH,description:'SHA-256 of the current private source snapshot from the last read. Required only for changes.'};
  if(name!=='ai_control')requireProps(s,'expectedSourceDigest');
 }
 return s;
}
const special={
 ai_control:'Run the original operator command. Status, analytics, SHOP and learning are reads; next-week inventory, pause and resume require owner-manage and the current snapshot. Queuing does not schedule a post.',
 record_zernio_publication:'Record the result of the original post only after the Worker verifies the provider account, exact content and provider receipt. Caller status is not accepted.',
 record_cta_analytics:'Record the original CTA observation, preserving unknowns. Manual inputs are not verified provider metrics.',
 record_hook_analytics:'Record the original hook observation, preserving unknowns. Manual inputs are not verified provider metrics.',
};
export function registerCurrentNamedTools(mcp,{currentNames,currentInventory,currentScope,scopes,invoke}){
 const byName=new Map(currentInventory().map(o=>[o.name,o]));
 for(const name of currentNames){
  if(name==='recommend_skills')continue; // registered once by canonical-reads, including pilot stage
  const d=declarations[name],item=byName.get(name);if(!d||!item)throw Error('canonical_tool_declaration_missing');
  if(item.effect!=='read'&&name!=='ai_control'&&!scopes.includes('kantent.manage'))continue;
  const inputSchema=z.fromJSONSchema(publicNamedInput(name,item.effect));
  const description=(special[name]||(EXACT.has(name)?'Propose the original exact owner decision for this candidate. The server independently verifies the candidate and the actual owner decision, never a client assertion. Does not publish.':d.description))+' Returns an existing result or a job receipt. Poll current.get with its digest for a pending operation.';
  mcp.registerTool(name,{title:d.title,description,inputSchema},async raw=>{
   const {expectedSourceDigest,...args}=raw;
   if(VOICE_SHAPE.has(name))args.confirmation='Tasdiqlayman'; // legacy candidate syntax ONLY; not proof of consent
   if((name==='generate_voice'||name==='import_voice_artifacts')&&args.language===undefined)args.language='ru';
   const scope=currentScope(name,args);
   if(!scope||!scopes.includes(scope))return{isError:true,content:[{type:'text',text:'{"error":"current_request_denied"}'}]};
   return invoke({name,args,...(expectedSourceDigest?{expectedSourceDigest}:{})});
  });
 }
}
