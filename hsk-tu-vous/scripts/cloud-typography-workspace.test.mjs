import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import {planCloudTypographyWorkspace,claimCloudTypographyWorkspace,validateCloudRenderOptions} from "./cloud-typography-workspace.mjs";
import {renderSharedPlatformVideos} from "./render-platform-videos.mjs";
import {CLOUD_TYPOGRAPHY} from "./cloud-typography.mjs";
const withRoot=async fn=>{
  const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),"kantent-typography-path-")));
  try{await fn(root);}finally{await fs.rm(root,{recursive:true,force:true});}
};
function attempt(root){
  const session=path.join(root,"review",".cloud-typography-v1",crypto.randomBytes(16).toString("hex"));
  return {projectRoot:root,workDir:path.join(session,"work"),outputs:{instagram:path.join(session,"artifacts","instagram.mp4"),youtube:path.join(session,"artifacts","youtube.mp4")},platforms:["instagram","youtube"],renderOptions:["--concurrency","2","--log=error"]};
}
const missing=async file=>assert.rejects(fs.lstat(file),{code:"ENOENT"});
test("new canonical workspace accepted, fresh exclusive claim, exact output paths and private work retained",()=>withRoot(async root=>{
  const request=attempt(root), plan=await planCloudTypographyWorkspace(request);
  await missing(path.join(root,"review")); // planning is read-only
  await assert.rejects(claimCloudTypographyWorkspace({...plan}),/exact validated plan/);
  await missing(path.join(root,"review"));
  assert.deepEqual(plan.renderOptions,["--concurrency=2","--log=error"]);
  const ws=await claimCloudTypographyWorkspace(plan);
  await ws.assertFresh(plan.outputs.instagram);
  await fs.writeFile(plan.outputs.instagram,"synthetic",{flag:"wx"});
  await ws.assertFile(plan.outputs.instagram);
  await assert.rejects(ws.assertFresh(plan.outputs.instagram),/already exists/);
  const alias=path.join(plan.workDir,"hardlink.mp4");await fs.link(plan.outputs.instagram,alias);
  await assert.rejects(ws.assertFile(alias),/exclusive regular/);await fs.unlink(alias);
  const symlink=path.join(plan.workDir,"input-link.mp4");await fs.symlink(plan.outputs.instagram,symlink);
  await assert.rejects(ws.assertFile(symlink),/exclusive regular/);await fs.unlink(symlink);
  await assert.rejects(ws.assertFresh(path.join(plan.artifacts,"unexpected.mp4")),/unknown artifact/);
  await assert.rejects(ws.assertFresh(path.join(root,"other.mp4")),/outside isolated/);
  assert.equal(await fs.readFile(plan.outputs.instagram,"utf8"),"synthetic");
  assert.ok((await fs.lstat(plan.session)).mode&0o700);
  await ws.check();
  await assert.rejects(claimCloudTypographyWorkspace(plan),/already exists|EEXIST/);
  await assert.rejects(planCloudTypographyWorkspace(request),/already exists/);
}));
test("reject standard approved review/package, output alias, traversal, ancestor or work-alias before any write",()=>withRoot(async root=>{
  const r=attempt(root), parent=path.dirname(r.workDir);
  for(const bad of [
    {...r,workDir:path.join(root,"review","approved","work")},
    {...r,workDir:parent},
    {...r,workDir:path.join(root,"review")},
    {...r,workDir:r.workDir+"/../work"},
    {...r,outputs:{...r.outputs,instagram:path.join(root,"review","approved","platforms","instagram.mp4")}},
    {...r,outputs:{...r.outputs,instagram:r.outputs.youtube}},
    {...r,outputs:{...r.outputs,instagram:parent+"/artifacts/../artifacts/instagram.mp4"}},
    {...r,outputs:{...r.outputs,instagram:path.join(r.workDir,"instagram.mp4")}},
    {...r,outputs:{...r.outputs,instagram:parent}},
    {...r,outputs:{...r.outputs,extra:path.join(parent,"artifacts","extra.mp4")}},
    {...r,platforms:["instagram","../escape"]},
    {...r,platforms:["instagram","instagram"]},
    {...r,workDir:"review/.cloud-typography-v1/"+crypto.randomBytes(16).toString("hex")+"/work"}
  ])await assert.rejects(planCloudTypographyWorkspace(bad),/Cloud typography workspace/);
  await missing(path.join(root,"review"));
}));
test("existing output and symlinked root, work, artifact or ancestor fail closed; original bytes unchanged",()=>withRoot(async root=>{
  const target=path.join(root,"approved");await fs.mkdir(target);
  const approved=path.join(target,"instagram.mp4");await fs.writeFile(approved,"approved");
  const r=attempt(root);
  await fs.symlink(target,path.join(root,"review"),"dir");
  await assert.rejects(planCloudTypographyWorkspace(r),/not a real contained directory/);
  await fs.unlink(path.join(root,"review"));await fs.mkdir(path.join(root,"review"));
  const base=path.dirname(path.dirname(r.workDir));await fs.symlink(target,base,"dir");
  await assert.rejects(planCloudTypographyWorkspace(r),/not a real contained directory/);
  await fs.unlink(base);await fs.mkdir(base);
  const session=path.dirname(r.workDir);
  await fs.symlink(target,session,"dir");
  await assert.rejects(planCloudTypographyWorkspace(r),/already exists/);
  await fs.unlink(session);await fs.mkdir(session);await fs.symlink(target,r.workDir,"dir");
  await assert.rejects(planCloudTypographyWorkspace(r),/already exists/);
  await fs.unlink(r.workDir);await fs.symlink(target,path.dirname(r.outputs.instagram),"dir");
  await assert.rejects(planCloudTypographyWorkspace(r),/already exists/);
  await fs.unlink(path.dirname(r.outputs.instagram));await fs.mkdir(path.dirname(r.outputs.instagram));
  await fs.symlink(approved,r.outputs.instagram);
  await assert.rejects(planCloudTypographyWorkspace(r),/already exists/);
  assert.equal(await fs.readFile(approved,"utf8"),"approved");
}));
test("concurrent exclusive attempt accepts exactly one claimant; replaced directory identity rejected",()=>withRoot(async root=>{
  const plan=await planCloudTypographyWorkspace(attempt(root));
  const results=await Promise.allSettled([claimCloudTypographyWorkspace(plan),claimCloudTypographyWorkspace(plan)]);
  assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(results.filter(x=>x.status==="rejected").length,1);
  const ws=results.find(x=>x.status==="fulfilled").value;
  await fs.rename(plan.workDir,path.join(plan.session,"old-work"));await fs.mkdir(plan.workDir);
  await assert.rejects(ws.check(),/directory identity changed/);
}));
test("candidate render options cannot override props, output, overwrite or environment",()=>{
  assert.deepEqual(validateCloudRenderOptions(["--concurrency=2","--log","warn"]),["--concurrency=2","--log=warn"]);
  for(const x of [["--props","/existing.json"],["--overwrite=true"],["--output","/existing.mp4"],["--public-dir","/private"],["--concurrency=100"],["--log=error","--log=info"],["--log"]])
    assert.throws(()=>validateCloudRenderOptions(x),/Cloud typography workspace/);
});
test("actual shared renderer rejects candidate path or production draft before source work or subprocess",async()=>{
  const execute=()=>{throw Error("unexpected subprocess");};
  await assert.rejects(renderSharedPlatformVideos({typographyProfile:CLOUD_TYPOGRAPHY,episodes:{instagram:{}},outputs:{instagram:"/existing.mp4"},workDir:"/unsafe/work",execute}),/Cloud typography workspace/);
  await assert.rejects(renderSharedPlatformVideos({typographyProfile:CLOUD_TYPOGRAPHY,draft:{},episodes:{instagram:{}},outputs:{},workDir:"/unsafe/work",execute}),/explicit live-event review/);
  await assert.rejects(renderSharedPlatformVideos({isolatedTypographyReview:true,episodes:{instagram:{}},outputs:{instagram:"/existing.mp4"},workDir:"/unsafe/work",execute}),/Cloud typography workspace/);
  await assert.rejects(renderSharedPlatformVideos({isolatedTypographyReview:true,draft:{},episodes:{instagram:{}},outputs:{},workDir:"/unsafe/work",execute}),/cannot reuse a draft/);
  await assert.rejects(renderSharedPlatformVideos({isolatedTypographyReview:"yes",episodes:{instagram:{}},execute}),/Invalid historical/);
});
test("source integration uses exclusive writer flags and keeps legacy cleanup",async()=>{
  const source=await fs.readFile(new URL("./render-platform-videos.mjs",import.meta.url),"utf8");
  assert.match(source,/isolated\?\["--overwrite=false"\]:\[\]/);
  // Historical renderer predates separate CTA-free Threads mux path.
  assert.equal([...source.matchAll(/isolated\?"-n":"-y"/gu)].length,1);
  assert.match(source,/COPYFILE_EXCL/);assert.match(source,/flag:"wx"/);
  assert.match(source,/if\(isolated\)await isolated.check\(\);\s*else await fs.rm\(workDir/);
});
