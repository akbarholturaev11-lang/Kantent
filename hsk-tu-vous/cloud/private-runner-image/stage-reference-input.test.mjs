import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
import {stageReference} from "./stage-reference-input.mjs";
import {SOURCE_REVISION,ARCHIVE_REVISION,approvedRelativePath} from "./reference-stage-policy.mjs";
const entries={"package.json":"{}\n","package-lock.json":"{}\n","scripts/render-episode.mjs":"// synthetic\n","src/synthetic.ts":"export const name='test';\n"};
function approved(data=entries){
 return {version:1,sourceRevision:SOURCE_REVISION,archiveRevision:ARCHIVE_REVISION,files:Object.entries(data).map(([p,s])=>({path:p,bytes:Buffer.byteLength(s),gitBlobSha1:createHash("sha1").update("blob "+Buffer.byteLength(s)+"\0").update(s).digest("hex")}))};
}
async function fixture(t){
 const root=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),"kantent-stage-test-"));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const sourceRoot=path.join(root,"archive");await fs.mkdir(sourceRoot);
 for(const [p,s] of Object.entries(entries)){const file=path.join(sourceRoot,p);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,s)}
 return {sourceRoot,destinationRoot:path.join(root,"reference-input"),root};
}
test("exact approved blob metadata produces only SHA256/size staged files",async t=>{
 const f=await fixture(t);await fs.writeFile(path.join(f.sourceRoot,"unapproved.txt"),"never copy");
 const result=await stageReference({...f,approvedGitTree:approved()});assert.equal(result.fileCount,4);
 const manifest=JSON.parse(await fs.readFile(path.join(f.destinationRoot,"approved-files.json"),"utf8"));
 assert.equal(manifest.files.length,4);assert.equal(manifest.archiveRevision,ARCHIVE_REVISION);
 for(const row of manifest.files){const b=await fs.readFile(path.join(f.destinationRoot,"hsk-tu-vous",row.path));assert.equal(row.sha256,createHash("sha256").update(b).digest("hex"));assert.equal(row.bytes,b.length)}
 await assert.rejects(fs.stat(path.join(f.destinationRoot,"hsk-tu-vous","unapproved.txt")),/ENOENT/);
});
test("forbidden traversal, hidden secrets, voice/music/video and duplicate paths fail",async t=>{
 const f=await fixture(t);
 for(const p of ["../x","public/../secret","content/.env","src/a\\b","public/generated/voice.wav","public/music/song.wav","public/clip.mp4","src/private.pem","scripts/.npmrc"])assert.equal(approvedRelativePath(p),false,p);
 assert.equal(approvedRelativePath("public/sfx/live/click.wav"),true);
 const spec=approved();spec.files.push(spec.files[0]);await assert.rejects(stageReference({...f,approvedGitTree:spec}),/duplicate/);
 await assert.rejects(fs.stat(f.destinationRoot),/ENOENT/);
});
test("different blob or archive cannot produce a partial accepted stage",async t=>{
 const f=await fixture(t);const spec=approved();spec.files[0].gitBlobSha1="0".repeat(40);
 await assert.rejects(stageReference({...f,approvedGitTree:spec}),/digest mismatch/);await assert.rejects(fs.stat(f.destinationRoot),/ENOENT/);
 await assert.rejects(stageReference({...f,approvedGitTree:{...approved(),archiveRevision:"a".repeat(40)}}));
});
test("symlinked source file or parent is rejected before copy",async t=>{
 const f=await fixture(t);const outside=path.join(f.root,"outside");await fs.writeFile(outside,entries["src/synthetic.ts"]);await fs.unlink(path.join(f.sourceRoot,"src/synthetic.ts"));await fs.symlink(outside,path.join(f.sourceRoot,"src/synthetic.ts"));
 await assert.rejects(stageReference({...f,approvedGitTree:approved()}),/traverse links/);await assert.rejects(fs.stat(f.destinationRoot),/ENOENT/);
 await fs.rm(path.join(f.sourceRoot,"src"),{recursive:true});const outsideDir=path.join(f.root,"outside-dir");await fs.mkdir(outsideDir);await fs.writeFile(path.join(outsideDir,"synthetic.ts"),entries["src/synthetic.ts"]);await fs.symlink(outsideDir,path.join(f.sourceRoot,"src"));
 await assert.rejects(stageReference({...f,approvedGitTree:approved()}),/symlink in source path/);
});
test("existing destination is never overwritten or deleted",async t=>{
 const f=await fixture(t);await fs.mkdir(f.destinationRoot);await fs.writeFile(path.join(f.destinationRoot,"keep"),"existing");
 await assert.rejects(stageReference({...f,approvedGitTree:approved()}),/EEXIST/);assert.equal(await fs.readFile(path.join(f.destinationRoot,"keep"),"utf8"),"existing");
});


