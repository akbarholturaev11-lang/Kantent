// Explicit offline staging from an already authorized immutable checkout.
// No network, no generic command execution, no recursive source copy.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {constants,createWriteStream} from "node:fs";
import {createHash} from "node:crypto";
import {Transform} from "node:stream";
import {pipeline} from "node:stream/promises";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {SOURCE_REVISION,ARCHIVE_REVISION,REQUIRED_SOURCE_FILES,MAX_ASSET_COUNT,MAX_ASSET_BYTES,approvedRelativePath} from "./reference-stage-policy.mjs";
const gitSha=/^[0-9a-f]{40}$/;
export async function stageReference({sourceRoot,destinationRoot,approvedGitTree}){
 const root=path.resolve(sourceRoot),dest=path.resolve(destinationRoot);
 assert.equal(await fs.realpath(root),root,"source root must be a real non-symlink directory");
 assert.ok((await fs.lstat(root)).isDirectory(),"source must be a directory");
 assert.equal(approvedGitTree?.version,1);
 assert.equal(approvedGitTree.sourceRevision,SOURCE_REVISION);
 assert.equal(approvedGitTree.archiveRevision,ARCHIVE_REVISION);
 const {files}=approvedGitTree;assert.ok(Array.isArray(files)&&files.length>0&&files.length<=MAX_ASSET_COUNT);
 const seen=new Set();let totalBytes=0;
 for(const item of files){
  assert.ok(approvedRelativePath(item?.path)&&!seen.has(item.path),"invalid or duplicate approved path");
  seen.add(item.path);assert.ok(Number.isSafeInteger(item.bytes)&&item.bytes>=0&&gitSha.test(item.gitBlobSha1),"invalid approved blob metadata");
  totalBytes+=item.bytes;assert.ok(totalBytes<=MAX_ASSET_BYTES,"approved assets too large");
 }
 for(const p of REQUIRED_SOURCE_FILES)assert.ok(seen.has(p),"required archived source missing: "+p);
 // Output must be a newly created dedicated directory; never replace an existing stage.
 assert.ok(!dest.startsWith(root+path.sep)&&root!==dest,"cannot stage into source tree");
 assert.equal(await fs.realpath(path.dirname(dest)),path.dirname(dest),"destination parent must be real");
 await fs.mkdir(dest,{mode:0o700});
 try{
  const staged=path.join(dest,"hsk-tu-vous");await fs.mkdir(staged,{mode:0o755});
  const result=[];
  for(const item of [...files].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)){
   const parts=item.path.split("/");let dir=root;
   for(const part of parts.slice(0,-1)){dir=path.join(dir,part);const st=await fs.lstat(dir);assert.ok(st.isDirectory()&&!st.isSymbolicLink(),"non-directory or symlink in source path");}
   const from=path.join(root,item.path),to=path.join(staged,item.path);
   assert.equal(await fs.realpath(from),from,"source path must not traverse links");
   const handle=await fs.open(from,constants.O_RDONLY|constants.O_NOFOLLOW);
   try{
    const st=await handle.stat();assert.ok(st.isFile()&&st.size===item.bytes,"source size/file mismatch");
    const sha1=createHash("sha1").update("blob "+item.bytes+"\0"),sha256=createHash("sha256");
    let count=0;
    const stream=new Transform({transform(chunk,_encoding,next){
      count+=chunk.length;if(count>item.bytes)return next(Error("source changed while staging"));
      sha1.update(chunk);sha256.update(chunk);next(null,chunk);
    }});
    await fs.mkdir(path.dirname(to),{recursive:true,mode:0o755});
    await pipeline(handle.createReadStream({autoClose:false}),stream,createWriteStream(to,{flags:"wx",mode:0o644}));
    assert.equal(count,item.bytes,"source length changed");
    assert.equal(sha1.digest("hex"),item.gitBlobSha1,"Git blob digest mismatch");
    result.push({path:item.path,bytes:count,sha256:sha256.digest("hex")});
   }finally{await handle.close()}
  }
  const manifest={version:1,sourceRevision:SOURCE_REVISION,archiveRevision:ARCHIVE_REVISION,files:result};
  await fs.writeFile(path.join(dest,"approved-files.json"),JSON.stringify(manifest)+"\n",{flag:"wx",mode:0o644});
  return {fileCount:result.length,totalBytes};
 }catch(error){
  // Only this invocation's newly created staging directory is expendable.
  await fs.rm(dest,{recursive:true,force:true});throw error;
 }
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 if(process.argv.length!==4)throw Error("Usage: node stage-reference-input.mjs <independently-approved-git-tree.json> <existing-authorized-archive-project-root>");
 const input=path.resolve(process.argv[2]);
 const st=await fs.lstat(input);assert.ok(st.isFile()&&!st.isSymbolicLink()&&st.size<=5*1024**2,"invalid approved Git tree list");
 const approvedGitTree=JSON.parse(await fs.readFile(input,"utf8"));
 const destinationRoot=path.join(path.dirname(fileURLToPath(import.meta.url)),"reference-input");
 const receipt=await stageReference({sourceRoot:process.argv[3],destinationRoot,approvedGitTree});
 console.log(JSON.stringify({...receipt,sourceRevision:SOURCE_REVISION,archiveRevision:ARCHIVE_REVISION,approvedManifest:"reference-input/approved-files.json"}));
}

