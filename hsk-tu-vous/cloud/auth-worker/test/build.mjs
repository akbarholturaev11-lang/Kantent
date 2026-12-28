import { build } from 'esbuild';
export function bundle(){return build({entryPoints:['src/worker.mjs'],bundle:true,format:'esm',platform:'browser',conditions:['workerd','worker','browser'],external:['cloudflare:*','node:*'],outfile:'test/worker.bundle.mjs'})}
