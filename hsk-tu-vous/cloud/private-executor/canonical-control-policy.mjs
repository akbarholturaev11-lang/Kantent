// Worker-safe command grammar. Only the command is accepted from MCP.
// Authentication and source/fence proofs belong to the private controller.
import {parseOwnerCommand} from '../../scripts/ai-command-intent.mjs';
export const CONTROL_STATE_PATH='review/.ai-control/state.json';
export function controlPolicy(args){
 if(!args||Object.getPrototypeOf(args)!==Object.prototype&&Object.getPrototypeOf(args)!==null||
    Object.keys(args).join()!=='command'||typeof args.command!=='string'||!args.command.length||args.command.length>180)
   throw Error('control_arguments');
 const intent=parseOwnerCommand(args.command);
 return {intent,scope:intent.readOnly?'kantent.read':'kantent.manage'};
}
