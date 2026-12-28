import {CURRENT_STATIC_SOURCE_FILES} from '../../scripts/current-static-source.mjs';
// Fixed private-image build and runtime verification only. No network or user state.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {createReadStream} from "node:fs";
import {createHash} from "node:crypto";
import path from "node:path";
import {pathToFileURL} from "node:url";
const ROOT="/app/hsk-tu-vous", RELEASE="/opt/kantent/current/release.json";
const chromium=ROOT+"/node_modules/.remotion/chrome-headless-shell/linux64/chrome-headless-shell-linux64/chrome-headless-shell";
const runtime=Object.freeze({
 node:"/usr/local/bin/node",chromium,ffmpeg:"/usr/bin/ffmpeg",ffprobe:"/usr/bin/ffprobe",
 whisperBin:"/opt/kantent/whisper/whisper-cli",whisperModel:"/opt/kantent/whisper/ggml-large-v3-turbo-q5_0.bin",
 hyperframes:{"0.8.107":"/opt/kantent/hyperframes/0.8.107/node_modules/hyperframes/bin/hyperframes.mjs","0.8.148":"/opt/kantent/hyperframes/0.8.148/node_modules/hyperframes/bin/hyperframes.mjs"}
});
const fixedCurrentContent=CURRENT_STATIC_SOURCE_FILES.map(p=>p.slice('content/'.length)).sort();
const fixedRootFiles=["package.json","package-lock.json","remotion.config.ts","tsconfig.json"];
const sourceDirs=["scripts","src",".agents/skills","content","cloud/private-executor","cloud/integrations","cloud/private-runner-image"];
const dependencyRoots=[ROOT+"/node_modules","/opt/kantent/hyperframes/0.8.107/node_modules","/opt/kantent/hyperframes/0.8.148/node_modules","/usr/share/fonts/opentype/noto"];
const runtimePaths=[runtime.node,runtime.chromium,runtime.ffmpeg,runtime.ffprobe,runtime.whisperBin,runtime.whisperModel,...Object.values(runtime.hyperframes),
 "/opt/kantent/hyperframes/0.8.107/package.json","/opt/kantent/hyperframes/0.8.107/package-lock.json",
 "/opt/kantent/hyperframes/0.8.148/package.json","/opt/kantent/hyperframes/0.8.148/package-lock.json"];
const sha256=b=>createHash("sha256").update(b).digest("hex");
function within(root,file){const r=path.relative(root,file);return r!==""&&!r.startsWith(".."+path.sep)&&r!==".."&&!path.isAbsolute(r)}
async function fileDigest(file){
 const stat=await fs.lstat(file);assert.ok(stat.isFile()&&!stat.isSymbolicLink(),"expected trusted regular file");
 let digest;
 if(stat.size<=4*1024**2)digest=sha256(await fs.readFile(file));
 else{const h=createHash("sha256");for await(const b of createReadStream(file))h.update(b);digest=h.digest("hex")}
 return {bytes:stat.size,sha256:digest};
}
async function listTree(root,{links=false}={}){
 assert.equal(await fs.realpath(root),root,"trusted root must not traverse links");
 const dir=await fs.lstat(root);assert.ok(dir.isDirectory()&&!dir.isSymbolicLink());
 const rows=[];
 async function visit(folder,relative=""){
  for(const e of (await fs.readdir(folder,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
   const p=relative?relative+"/"+e.name:e.name, absolute=path.join(folder,e.name);
   assert.ok(!/[\x00-\x1f\x7f]/.test(e.name),"control character in image path");
   if(e.isDirectory())await visit(absolute,p);
   else if(e.isFile())rows.push({kind:"file",path:p,absolute});
   else if(e.isSymbolicLink()&&links){
    const target=await fs.readlink(absolute);assert.ok(!path.isAbsolute(target)&&!/[\x00-\x1f\x7f]/.test(target),"absolute or invalid image symlink");
    assert.ok(within(root,path.resolve(folder,target))&&within(root,await fs.realpath(absolute)),"image dependency symlink escapes trust root");
    rows.push({kind:"link",path:p,target});
   }else throw Error("forbidden image entry: "+p);
   assert.ok(rows.length<=100000,"image tree entry bound exceeded");
  }
 }
 await visit(root);return rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export async function fingerprintTree(root,{links=true}={}){
 const rows=await listTree(path.resolve(root),{links});const hash=createHash("sha256");let bytes=0,files=0,symlinks=0;
 for(let i=0;i<rows.length;i+=8){
  const chunk=await Promise.all(rows.slice(i,i+8).map(async r=>r.kind==="file"?{kind:r.kind,path:r.path,...await fileDigest(r.absolute)}:{kind:r.kind,path:r.path,target:r.target}));
  for(const row of chunk){if(row.kind==="file"){bytes+=row.bytes;files++}else symlinks++;hash.update(JSON.stringify(row)+"\n")}
 }
 return {files,symlinks,bytes,sha256:hash.digest("hex")};
}
async function collectSource(){
 const rows=[];
 for(const dir of sourceDirs){
  const list=await listTree(path.join(ROOT,dir));
  if(dir==="content")assert.deepEqual(list.map(x=>x.path),fixedCurrentContent,"unexpected or missing operational content in image");
  for(const f of list)rows.push({path:dir+"/"+f.path,absolute:f.absolute});
 }
 for(const name of fixedRootFiles)rows.push({path:name,absolute:path.join(ROOT,name)});
 assert.ok(rows.length<=20000,"too many current source files");
 rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 const files=[];for(let i=0;i<rows.length;i+=8)files.push(...await Promise.all(rows.slice(i,i+8).map(async f=>({path:f.path,...await fileDigest(f.absolute)}))));
 return files;
}
async function actualRuntime(){
 const runtimeFiles=[];for(const p of runtimePaths)runtimeFiles.push({path:p,...await fileDigest(p)});
 const pinnedChrome=runtimeFiles.find(f=>f.path===chromium),pinnedWhisper=runtimeFiles.find(f=>f.path===runtime.whisperModel);
 assert.equal(pinnedChrome.sha256,"47e823e3a14b431ffa8dc88f97db6a854cd92e04800c01fc765c16a18d393d72");
 assert.equal(pinnedWhisper.bytes,574041195);assert.equal(pinnedWhisper.sha256,"394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2");
 assert.equal(process.version,"v22.24.0");
 const dependencyTrees=[];for(const p of dependencyRoots)dependencyTrees.push({path:p,...await fingerprintTree(p,{links:true})});
 return {runtimeFiles,dependencyTrees};
}
async function actualRelease(){
 // This file comes from the trusted builder's actual checkout, not MCP data or runtime environment.
 const gitFile='/opt/kantent/current/git-commit';const st=await fs.lstat(gitFile);
 assert.ok(st.isFile()&&!st.isSymbolicLink()&&st.size===41,'invalid pinned Git commit');
 const text=await fs.readFile(gitFile,'utf8');assert.match(text,/^[a-f0-9]{40}\n$/);const releaseCommit=text.trim();
 const sourceFiles=await collectSource();const {runtimeFiles,dependencyTrees}=await actualRuntime();
 return {version:1,kind:"kantent-current",releaseCommit,root:ROOT,sourceFiles,runtimeFiles,dependencyTrees,runtime};
}
export function verifiedDescriptorDigest(raw,actual){
 assert.ok(Buffer.isBuffer(raw)&&raw.length<=8*1024**2,"invalid image descriptor bytes");
 const expected=JSON.parse(raw.toString("utf8"));assert.deepEqual(expected,actual,"current image runtime/source fingerprint mismatch");
 return sha256(raw);
}
export async function verifyCurrentRelease(){
 // Source image only. The authenticated owner snapshot is verified separately by
 // canonical runner; this never reads calendar, accounts, drafts, media or credentials.
 const st=await fs.lstat(RELEASE);assert.ok(st.isFile()&&!st.isSymbolicLink()&&st.size<=8*1024**2,"invalid current release file");
 const raw=await fs.readFile(RELEASE),actual=await actualRelease();
 const sourceRevision=verifiedDescriptorDigest(raw,actual);
 return {sourceRevision,releaseCommit:actual.releaseCommit,root:ROOT,standaloneRuntime:{node:runtime.node,chromium:runtime.chromium,ffmpeg:runtime.ffmpeg,ffprobe:runtime.ffprobe,engines:Object.fromEntries(Object.entries(runtime.hyperframes).map(([version,cli])=>[version,{cli,gsap:'/opt/kantent/hyperframes/'+version+'/node_modules/gsap/dist/gsap.min.js'}]))},runtime:{
  HSK_AI_WHISPER_BIN:runtime.whisperBin,HSK_AI_WHISPER_MODEL:runtime.whisperModel,HSK_REMOTION_BROWSER_EXECUTABLE:runtime.chromium
 }};
}
async function build(){
 const actual=await actualRelease();await fs.mkdir(path.dirname(RELEASE),{recursive:true,mode:0o755});
 const raw=Buffer.from(JSON.stringify(actual)+"\n");assert.ok(raw.length<=8*1024**2);
 await fs.writeFile(RELEASE,raw,{flag:"wx",mode:0o644});
 console.log(JSON.stringify({sourceRevision:sha256(raw),sourceFiles:actual.sourceFiles.length,dependencyTrees:actual.dependencyTrees.length}));
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 if(process.argv.length!==3)throw Error("fixed image proof mode required");
 if(process.argv[2]==="--build-current")await build();
 else if(process.argv[2]==="--probe-dependencies"){const r=await actualRuntime();console.log(JSON.stringify({kind:"synthetic-runtime-probe",runtimeFiles:r.runtimeFiles.length,dependencyTrees:r.dependencyTrees.map(({files,symlinks,bytes})=>({files,symlinks,bytes}))}))}
 else throw Error("unknown image proof mode");
}

