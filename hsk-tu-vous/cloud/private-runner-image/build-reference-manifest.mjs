// Build-time only. No fetching, generic command execution or private-sample handling.
// The staging manifest must be independently approved and bound to the exact archive.
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import assert from "node:assert/strict";
const root="/opt/kantent/reference", source=path.join(root,"hsk-tu-vous");
const input="/opt/kantent/reference-input/approved-files.json";
const sourceRevision="7a594c92e4e16d5ad056b58297da35a607328e49";
const archiveRevision="ec6afce3cc5255449b31fd53db58bdc82e830613";
const sha=/^[0-9a-f]{64}$/;
function validPath(p){
 return typeof p==="string"&&(/^(?:src|scripts|content|public)(?:\/|$)/.test(p)||["package.json","package-lock.json","remotion.config.ts","tsconfig.json","eslint.config.mjs"].includes(p))&&p.length<=380&&!p.startsWith("/")&&!p.includes("\\")&&p.split("/").every(x=>x&&x!=="."&&x!==".."&&!x.startsWith(".env"))&&
 !/(^|\/)(?:\.git|\.ssh|node_modules|review|out|\.cta-voice-cache)(?:\/|$)|(^|\/)public\/generated(?:\/|$)|\.(?:mp4|mov|webm|mkv|pem|key|p12)$/i.test(p);
}
async function digest(file){
 const stat=await fs.lstat(file);assert.ok(stat.isFile()&&!stat.isSymbolicLink(),"non-regular file");
 const h=createHash("sha256");for await(const b of createReadStream(file))h.update(b);
 return {bytes:stat.size,sha256:h.digest("hex")};
}
async function walk(dir,relative=""){
 const out=[];
 for(const item of await fs.readdir(dir,{withFileTypes:true})){
   const rel=relative?relative+"/"+item.name:item.name;
   if(item.isDirectory()){assert.ok(validPath(rel),"forbidden staged directory");out.push(...await walk(path.join(dir,item.name),rel));}
   else{assert.ok(item.isFile()&&validPath(rel),"forbidden staged entry");out.push(rel)}
 }
 return out;
}
async function verifyAssets(){
 const manifestStat=await fs.lstat(input);assert.ok(manifestStat.isFile()&&manifestStat.size<=5*1024**2,"invalid approved manifest");
 const spec=JSON.parse(await fs.readFile(input,"utf8"));
 assert.equal(spec.version,1);assert.equal(spec.sourceRevision,sourceRevision);assert.equal(spec.archiveRevision,archiveRevision);
 assert.ok(Array.isArray(spec.files)&&spec.files.length>0&&spec.files.length<=20000);
 const actualPaths=await walk(source); // reject all links/forbidden entries before any asset is read
 const seen=new Set();let bytes=0;
 for(const item of spec.files){
  assert.ok(validPath(item.path)&&!seen.has(item.path),"invalid/duplicate asset");seen.add(item.path);
  assert.ok(Number.isSafeInteger(item.bytes)&&item.bytes>=0&&sha.test(item.sha256));
  bytes+=item.bytes;assert.ok(bytes<=2*1024**3,"approved reference exceeds 2 GiB");
  const found=await digest(path.join(source,item.path));assert.deepEqual(found,{bytes:item.bytes,sha256:item.sha256});
 }
 for(const p of ["package.json","package-lock.json","scripts/render-episode.mjs"])assert.ok(seen.has(p),"reference required source missing");
 assert.deepEqual(actualPaths.sort(),[...seen].sort(),"unapproved staged entries");
 const files=[...spec.files].sort((a,b)=>a.path.localeCompare(b.path)).map(({path,bytes,sha256})=>({path,bytes,sha256}));
 await fs.writeFile(path.join(root,"assets.json"),JSON.stringify({version:1,files})+"\n",{flag:"wx"});
}
async function release(){
 const assetsManifestSha256=(await digest(path.join(root,"assets.json"))).sha256;
 const paths=[
 "/usr/local/bin/node",
 "/usr/bin/ffmpeg","/usr/bin/ffprobe",
 "/app/hsk-tu-vous/node_modules/.remotion/chrome-headless-shell/linux64/chrome-headless-shell-linux64/chrome-headless-shell",
 "/opt/kantent/whisper/whisper-cli","/opt/kantent/whisper/ggml-large-v3-turbo-q5_0.bin",
 "/opt/kantent/reference/hsk-tu-vous/package-lock.json","/app/hsk-tu-vous/package-lock.json",
 ...["serve","render-reference","reference-qametrics","reference-manifest","build-proof"].map(s=>"/app/hsk-tu-vous/cloud/private-executor/"+s+".mjs")
 ];
 const runtimeFiles=[];for(const file of paths)runtimeFiles.push({path:file,...await digest(file)});
 await fs.writeFile(path.join(root,"release.json"),JSON.stringify({version:1,sourceRevision,archiveRevision,assetsManifestSha256,runtimeFiles})+"\n",{flag:"wx"});
}
if(process.argv.length!==3)throw Error("fixed manifest build mode required");
if(process.argv[2]==="verify-assets")await verifyAssets();
else if(process.argv[2]==="release")await release();
else throw Error("unknown manifest build mode");

