import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {REFERENCE_SOURCE,HISTORICAL_ARCHIVE} from './reference-manifest.mjs';

export async function fileDigest(file){
  const hash=createHash('sha256');let bytes=0;
  for await(const chunk of createReadStream(file)){hash.update(chunk);bytes+=chunk.length}
  return{bytes,sha256:hash.digest('hex')};
}
const hash=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]+$/.test(x);
const exactRel=s=>typeof s==='string'&&s.length<1024&&s.split('/').every(p=>p&&p!=='.'&&p!=='..'&&!p.includes('\\')&&!/[\0-\x1f]/.test(p));
const sha=b=>createHash('sha256').update(b).digest('hex');
// The control plane must separately pin runtimeDigest AND the deployment image.
// This proves installed bytes match the audited build, not who approved that build.
export async function verifyBuild({bundle='/opt/kantent/reference',imageRoot='/'}={}){
  const projectRoot=await fs.realpath(path.join(bundle,'hsk-tu-vous'));
  const load=async(name)=>{const p=path.join(bundle,name);const s=await fs.stat(p);if(!s.isFile()||s.size>4*1024*1024)throw Error('build-manifest');return fs.readFile(p)};
  const [release,assets]=await Promise.all([load('release.json'),load('assets.json')]);
  const r=JSON.parse(release),a=JSON.parse(assets);
  if(r.version!==1||r.sourceRevision!==REFERENCE_SOURCE||r.archiveRevision!==HISTORICAL_ARCHIVE||sha(assets)!==r.assetsManifestSha256||
    a.version!==1||!Array.isArray(a.files)||!Array.isArray(r.runtimeFiles)||!a.files.length||a.files.length>20000||!r.runtimeFiles.length||r.runtimeFiles.length>200)
    throw Error('build-mismatch');
  const check=async(entries,base,absolute)=>{
    const seen=new Set();const root=await fs.realpath(base);
    for(const e of entries){
      const rel=typeof e.path==='string'&&absolute&&e.path.startsWith('/')?e.path.slice(1):e.path;
      if((absolute&&!e.path?.startsWith('/'))||!exactRel(rel)||seen.has(rel)||!hash(e.sha256)||!Number.isSafeInteger(e.bytes)||e.bytes<1)throw Error('build-entry');
      seen.add(rel);const file=await fs.realpath(path.join(root,rel));
      if(root!=='/'&&!file.startsWith(root+'/'))throw Error('build-path');
      const stat=await fs.stat(file);if(!stat.isFile()||stat.size!==e.bytes||(await fileDigest(file)).sha256!==e.sha256)throw Error('build-evidence');
    }return seen;
  };
  const verified=await check(a.files,projectRoot,false);await check(r.runtimeFiles,imageRoot,true);
  for(const name of ['scripts/render-platform-videos.mjs','src/index.ts','content/visual-system.json','public/branding/hsk-ai-logo-1024.png','public/sfx/live/manifest.json'])if(!verified.has(name))throw Error('build-assets');
  return {projectRoot,ready:true,sourceRevision:r.sourceRevision,runtimeDigest:sha(release),assetsManifestSha256:r.assetsManifestSha256};
}
