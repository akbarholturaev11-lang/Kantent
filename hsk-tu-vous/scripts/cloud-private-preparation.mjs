// Explicit private supervisor entry, never a caller-configurable MCP path.
import {fileURLToPath} from 'node:url';
import {getPrivatePreparationProof} from './git-freshness.mjs';
export const privatePreparationScripts=new Set(['mcp-server.mjs','render-episode.mjs','prepare-tiktok-review.mjs','render-tiktok-review.mjs']);
export {PRIVATE_PREPARATION_NAMES,isPrivatePreparation} from './cloud-preparation-names.mjs';
export const privatePreparationRenderOptions=()=>getPrivatePreparationProof()?['--bundle-cache=false','--concurrency=2']:[];
export function privatePreparationChild(script,id,args){
 const context=getPrivatePreparationProof();if(!context)return null;
 // Existing original pipeline decides whether matching imported voice is ready.
 // A real missing take is a provider step, never silently synthesized another.
 if(script==='generate-voice-gemini.mjs')throw Error('private-voice-provider-step-required: import or generate exact authorized voice first');
 if(!privatePreparationScripts.has(script)||script==='mcp-server.mjs')throw Error('private-preparation-stage-not-allowed');
 return{argv:[fileURLToPath(new URL('cloud-private-preparation-entry.mjs',import.meta.url)),script,id,...args],env:{KANTENT_PRIVATE_PREPARATION_CONTEXT:JSON.stringify(context)}};
}
