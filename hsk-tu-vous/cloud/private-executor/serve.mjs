// Private service binding only. Do not route this listener to a public origin.
// The upstream Durable Object authenticates & fences jobs and persists receipts in D1/R2.
import http from 'node:http';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {pipeline} from 'node:stream/promises';
import {REFERENCE_NAMES,HISTORICAL_ARCHIVE,decodeVerifiedReference} from './reference-manifest.mjs';
import {fileDigest,verifyBuild} from './build-proof.mjs';
const H=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]+$/.test(x);
const httpError=(status,code)=>Object.assign(Error(code),{status});
const fail=(status,code)=>{throw httpError(status,code)};
const json=(res,status,value)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value))};
const uint=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,15})$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;
const names=new Set(['manifest.json',...REFERENCE_NAMES]);
const getHeader=(req,k)=>{const x=req.headersDistinct[k];return x?.length===1?x[0]:undefined};
async function body(req,max) {
 const chunks=[];let count=0;for await(const c of req){count+=c.length;if(count>max)fail(413,'too_large');chunks.push(c)}return Buffer.concat(chunks,count);
}
const wait206=(state)=>({state:state.phase,jobDigest:state.digest,epoch:state.epoch,fence:state.fence,...(state.result??{})});
async function checkOutput(file,dir,limit) {
 const absolute=await fs.realpath(file),root=await fs.realpath(dir);
 if(!absolute.startsWith(root+path.sep)||absolute!==path.resolve(file))throw Error('output_path');
 const stat=await fs.lstat(absolute);if(!stat.isFile()||stat.nlink!==1||stat.size<1||stat.size>limit)throw Error('output_bounds');
 return {file:absolute,...await fileDigest(absolute)};
}

export function createPreviewServer({approvedManifestSha,loadBuild=verifyBuild,render,scratch=tmpdir(),timeoutMs=300000}){
 if(!H(approvedManifestSha)||typeof render!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>600000)throw Error('private_config');
 let buildPromise,state=null,locked=false;
 const build=()=>{if(!buildPromise)buildPromise=Promise.resolve().then(()=>loadBuild());return buildPromise};
 function context(req){
  const digest=getHeader(req,'x-job-digest'),manifest=getHeader(req,'x-manifest-sha256'),epoch=uint(getHeader(req,'x-epoch')),fence=uint(getHeader(req,'x-fence'));
  if(!H(digest)||manifest!==approvedManifestSha||epoch===null||fence===null||fence<1)fail(403,'invalid_context');
  return {digest,epoch,fence};
 }
 function same(s,c){return s&&s.digest===c.digest&&s.epoch===c.epoch&&s.fence===c.fence}
 async function stateFor(c,canCreate){
  if(same(state,c))return state;
  if(!canCreate)fail(409,'stale_context');
  // Fresh process per attempt. A different fence must use a fresh isolated
  // container (or stop/restart this singleton through its private DO).
  if(state)fail(409,'fresh_attempt_required');
  const dir=await fs.mkdtemp(path.join(scratch,'kantent-reference-'));
  const inputDir=path.join(dir,'in'),outputDir=path.join(dir,'out');await fs.mkdir(inputDir,{mode:0o700});await fs.mkdir(outputDir,{mode:0o700});
  state={...c,inputDir,outputDir,manifest:null,uploaded:new Set(),phase:'uploading'};return state;
 }
 async function stage(req,name,s){
  if(s.phase!=='uploading')fail(409,'inputs_sealed');
  if(name==='manifest.json'){
   const raw=await body(req,65536);let manifest;
   try{manifest=await decodeVerifiedReference(raw,approvedManifestSha)}catch{fail(422,'manifest_mismatch')}
   if(!s.manifest){await fs.writeFile(path.join(s.inputDir,name),raw,{flag:'wx',mode:0o600});s.manifest=manifest;}return;
  }
  const descriptor=s.manifest?.files.find(f=>f.name===name);if(!descriptor)fail(409,'manifest_first');
  const length=getHeader(req,'content-length');if(length!==undefined&&uint(length)!==descriptor.bytes)fail(422,'size_mismatch');
  const hash=createHash('sha256');let bytes=0;const already=s.uploaded.has(name);
  const temp=path.join(s.inputDir,'.upload-'+randomUUID());let fd;
  try{
   if(!already)fd=await fs.open(temp,'wx',0o600);
   for await(const part of req){
    bytes+=part.byteLength;if(bytes>descriptor.bytes)fail(413,'too_large');hash.update(part);
    if(fd)await fd.writeFile(part);
   }
   if(bytes!==descriptor.bytes||hash.digest('hex')!==descriptor.sha256)fail(422,'file_mismatch');
   if(fd){await fd.close();fd=null;await fs.rename(temp,path.join(s.inputDir,name));s.uploaded.add(name)}
  }finally{if(fd)await fd.close();await fs.unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e})}
 }
 async function execute(s,b,variant){
  const ctrl=new AbortController(),timer=setTimeout(()=>{ctrl.abort();s.phase='failed';s.result={reason:'render_deadline'}},timeoutMs);timer.unref();
  try{
   const result=await render({projectRoot:b.projectRoot,inputDir:s.inputDir,outputDir:s.outputDir,variant,signal:ctrl.signal});
   if(ctrl.signal.aborted)throw Error('deadline');
   const preview=await checkOutput(result.previewPath,s.outputDir,16*1024*1024),qa=await checkOutput(result.qaPath,s.outputDir,256*1024);
   if(preview.file===qa.file)throw Error('outputs');
   const summary=JSON.parse(await fs.readFile(qa.file,'utf8'));if(!summary||summary.schemaVersion!==1||summary.operation!=='historical-reference-render'||summary.variant!==variant||summary.technicalVerdict!=='PASS'||summary.visualVerdict!=='HOLD'||summary.previewSha256!==preview.sha256||summary.sourceRevision!==s.manifest.sourceRevision||summary.archiveRevision!==HISTORICAL_ARCHIVE||Object.keys(summary.inputSha256??{}).length!==s.manifest.files.length||s.manifest.files.some(f=>summary.inputSha256[f.name]!==f.sha256))throw Error('qa_shape');
   s.outputs={preview,qa};s.result={preview:{sha256:preview.sha256,bytes:preview.bytes},qa:{sha256:qa.sha256,bytes:qa.bytes}};s.phase='complete';
  }catch{s.phase='failed';s.result={reason:ctrl.signal.aborted?'render_deadline':'render_failed'}}finally{clearTimeout(timer)}
 }
 return http.createServer({headersTimeout:10000,requestTimeout:45000},async(req,res)=>{
  try{
   const u=new URL(req.url,'http://runner.internal'),route=u.pathname;
   if(req.method==='GET'&&route==='/healthz'){
    const {sourceRevision,runtimeDigest,assetsManifestSha256}=await build();return json(res,200,{ready:true,sourceRevision,runtimeDigest,assetsManifestSha256});
   }
   if(!['/v1/preview','/v1/preview/input','/v1/preview/output'].includes(route))fail(404,'not_found');
   const c=context(req);
   if(route==='/v1/preview/output'&&req.method==='GET'){
    const s=await stateFor(c,false),n=u.searchParams.get('name');if(s.phase!=='complete'||!['preview','qa'].includes(n))fail(409,'not_ready');
    const item=s.outputs[n];res.writeHead(200,{'content-type':n==='preview'?'video/mp4':'application/json','cache-control':'no-store','content-length':item.bytes,'x-artifact-sha256':item.sha256});await pipeline(createReadStream(item.file),res);return;
   }
   if(locked)fail(409,'busy');locked=true;
   try{
    if(route==='/v1/preview/input'&&req.method==='PUT'){
     const n=u.searchParams.get('name');if(!names.has(n)||u.searchParams.getAll('name').length!==1)fail(422,'invalid_name');
     const s=await stateFor(c,n==='manifest.json');await stage(req,n,s);res.writeHead(204);res.end();return;
    }
    if(route==='/v1/preview'&&req.method==='POST'){
     const s=await stateFor(c,false);
     const raw=await body(req,256);let input;try{input=JSON.parse(raw.toString('utf8'))}catch{fail(422,'invalid_variant')}
     if(!input||Object.keys(input).length!==1||!['historical-off','historical-on'].includes(input.variant))fail(422,'invalid_variant');
     if(s.variant&&input.variant!==s.variant)fail(409,'variant_mismatch');
     if(s.phase==='uploading'){
      if(!s.manifest||s.uploaded.size!==REFERENCE_NAMES.length)fail(409,'inputs_missing');
      const b=await build();s.phase='running';s.variant=input.variant;void execute(s,b,s.variant);
     }
     return json(res,s.phase==='running'?202:s.phase==='failed'?422:200,wait206(s));
    }
    fail(405,'method');
   }finally{locked=false}
  }catch(e){if(res.headersSent){res.destroy();return}json(res,e.status??503,{error:e.status?e.message:'unavailable'})}
 });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const {renderReference}=await import('./render-reference.mjs');
 createPreviewServer({approvedManifestSha:process.env.KANTENT_REFERENCE_MANIFEST_SHA256,render:renderReference}).listen(8080,'0.0.0.0');
}
