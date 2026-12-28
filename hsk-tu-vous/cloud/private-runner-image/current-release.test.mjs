import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {fingerprintTree,verifiedDescriptorDigest} from "./current-release.mjs";
test("dependency tree digest is deterministic, contents and symlink target bound",async t=>{
 const root=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),"kantent-current-tree-"));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.writeFile(path.join(root,"a"),"abc");await fs.writeFile(path.join(root,"b"),"abc");await fs.mkdir(path.join(root,"bin"));
 await fs.symlink("../a",path.join(root,"bin/x"));
 const one=await fingerprintTree(root);assert.equal(one.files,2);assert.equal(one.symlinks,1);assert.equal(one.bytes,6);
 assert.deepEqual(await fingerprintTree(root),one);
 await fs.unlink(path.join(root,"bin/x"));await fs.symlink("../b",path.join(root,"bin/x"));assert.notEqual((await fingerprintTree(root)).sha256,one.sha256);
 await fs.writeFile(path.join(root,"a"),"xyz");assert.notEqual((await fingerprintTree(root)).sha256,one.sha256);
});
test("escape link and source link rejected",async t=>{
 const root=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),"kantent-current-link-"));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.writeFile(path.join(root,"a"),"ok");await fs.symlink("a",path.join(root,"x"));
 await assert.rejects(fingerprintTree(root,{links:false}),/forbidden image entry/);
 await fs.unlink(path.join(root,"x"));await fs.symlink("../",path.join(root,"x"));await assert.rejects(fingerprintTree(root),/escapes trust root/);
});
test("verified descriptor SHA binds raw bytes to recomputed actual source/runtime",()=>{
 const actual={version:1,sourceFiles:[{path:"a",bytes:3,sha256:"x"}]};
 const raw=Buffer.from(JSON.stringify(actual)+"\n");
 assert.equal(verifiedDescriptorDigest(raw,actual),createHash("sha256").update(raw).digest("hex"));
 assert.throws(()=>verifiedDescriptorDigest(raw,{...actual,sourceFiles:[]}),/fingerprint mismatch/);
});


