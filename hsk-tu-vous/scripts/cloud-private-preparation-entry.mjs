// Trusted private supervisor only. Ordinary Node entrypoints never install
// this context, so local GitHub freshness remains strict and unchanged.
import {fileURLToPath} from 'node:url';
import {privatePreparationScripts} from './cloud-private-preparation.mjs';
import {installPrivatePreparationProof} from './git-freshness.mjs';
const [script,...args]=process.argv.slice(2);
if(!privatePreparationScripts.has(script))throw Error('private-preparation-entrypoint');
const context=JSON.parse(process.env.KANTENT_PRIVATE_PREPARATION_CONTEXT??'null');
delete process.env.KANTENT_PRIVATE_PREPARATION_CONTEXT;
installPrivatePreparationProof(context);
const url=new URL(script,import.meta.url);process.argv=[process.execPath,fileURLToPath(url),...args];
await import(url);
