// Shared with the original package approver. Selection happens only after all
// canonical editor/CTA/reservation/export gates pass. This branch cannot approve.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
const H=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),fail=()=>{throw Error('final package media does not match authorized review')};
async function file(root,p){
 if(typeof p!=='string'||!path.isAbsolute(p)||!(p.startsWith(root+path.sep))||await fs.realpath(p)!==p)fail();
 const st=await fs.lstat(p);if(!st.isFile()||st.isSymbolicLink()||!st.size)fail();
 let bytes=0;const h=createHash('sha256');for await(const b of createReadStream(p)){bytes+=b.length;h.update(b)}if(bytes!==st.size)fail();
 return{path:path.relative(root,p).split(path.sep).join('/'),sha256:h.digest('hex'),bytes};
}
export async function finalPlatformPreview({root,id,language,folder,duplicateOnly,ctaFree,status,episode,platformPackages,intent,approvalFileName}){
 if(await fs.realpath(root)!==root||!Array.isArray(intent?.platforms)||intent.platforms.length<1||intent.platforms.length>5)fail();
 const sourceRefs=await Promise.all(['episode.json','status.json'].map(f=>file(root,path.join(folder,f))));
 const packages=[],effects=new Set(),rel=p=>path.relative(root,p).split(path.sep).join('/');
 for(const t of intent.platforms){
  const p=platformPackages[t.platform];if(!p||!H(p.contentHash)||!H(p.videoSha256))fail();
  const files={};for(const k of ['video','post','captions','cover']){
   // Cover is optional on genuinely historical original packages; never
   // synthesize a missing one or drop an explicitly required cover hash.
   if(k==='cover'&&!p.coverSha256){
    if(!p.cover||await fs.lstat(p.cover).catch(e=>{if(e.code==='ENOENT')return null;throw e})===null)continue;
   }
   const f=await file(root,p[k]),expected=p[k+'Sha256'];
   if((expected!==undefined&&expected!==f.sha256)||!f.path.startsWith(rel(folder)+'/'))fail();
   files[k]=f;
  }
  if(files.post.bytes>65536)fail();
  const exact=(await fs.readFile(p.post,'utf8')).split(/\n\n(?:Тема|Мавзӯъ|Mavzu):/u)[0].trim();
  if(exact!==t.caption.trim()||!t.caption||t.caption!==t.caption.trim())fail();
  const archive=approvalFileName(t,p);
  if(typeof archive!=='string'||!/^[a-zA-Z0-9_-]+\.json$/.test(archive))fail();
  effects.add(rel(path.join(folder,'approvals',archive)));
  packages.push({platform:t.platform,accountId:t.accountId,accountName:t.accountName,contentHash:p.contentHash,files});
 }
 if(!duplicateOnly)for(const f of ['approval.json','status.json','episode.json'])effects.add(rel(path.join(folder,f)));
 return {version:1,kind:episode.kind==='expert'?'final-expert-platform-package-v1':'final-platform-package-v1',id,language,contentHash:status.contentHash,ctaFree,packages,sourceRefs,allowedEffects:[...effects].sort(),publicationAuthorized:false};
}
