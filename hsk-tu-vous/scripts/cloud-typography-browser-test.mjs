import assert from "node:assert/strict";
import {bundle} from "@remotion/bundler";
import {createRequire} from "node:module";
const {selectComposition,renderStill}=createRequire(import.meta.url)("@remotion/renderer");
import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import crypto from "node:crypto";
import {execFileSync} from "node:child_process";
const browserExecutable=process.env.HSK_REMOTION_BROWSER_EXECUTABLE;
if(!browserExecutable)throw Error("Set exact pinned, already-installed Chrome149.0.7790.0 binary path");
const digest=async file=>crypto.createHash("sha256").update(await fs.readFile(file)).digest("hex");
const sha=await digest(browserExecutable);
const expected=process.platform==="linux"&&process.arch==="x64"?"47e823e3a14b431ffa8dc88f97db6a854cd92e04800c01fc765c16a18d393d72":process.env.KANTENT_TYPOGRAPHY_BROWSER_SHA256;
assert.match(expected??"",/^[a-f0-9]{64}$/,"Supply independently verified official platform browser SHA-256");
assert.equal(sha,expected,"Pinned Chrome binary required");
const browserVersion=execFileSync(browserExecutable,["--version"],{encoding:"utf8",timeout:5000}).trim();
assert.match(browserVersion,/\b149\.0\.7790\.0\b/);
const provenance={browserVersion,browserSha256:sha,platform:process.platform,arch:process.arch,nodeVersion:process.version,
  lockSha256:await digest("package-lock.json"),fixtureSha256:await digest("scripts/fixtures/cloud-typography-composition.tsx"),
  fontLicenses:{inter:await digest("node_modules/@fontsource-variable/inter/LICENSE"),noto:await digest("node_modules/@fontsource-variable/noto-sans-sc/LICENSE")}};
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"kantent-cloud-typography-"));
const outputDir=process.env.KANTENT_TYPOGRAPHY_PREVIEW_DIR;
if(outputDir)await fs.mkdir(outputDir,{recursive:true});
let serveUrl;
try{
  // Copy only the approved public brand mark, never the entire public media tree.
  const publicDir=path.join(tmp,"public");await fs.mkdir(path.join(publicDir,"branding"),{recursive:true});
  await fs.copyFile("public/branding/hsk-ai-logo-1024.png",path.join(publicDir,"branding/hsk-ai-logo-1024.png"));
  serveUrl=await bundle({entryPoint:path.resolve("scripts/fixtures/cloud-typography-composition.tsx"),outDir:path.join(tmp,"bundle"),enableCaching:false,publicDir});
  async function render(props,name){
    const logs=[];
    const onBrowserLog=log=>{const p=log.text.indexOf("KANTENT_CLOUD_TYPOGRAPHY_PROBE ");if(p>=0)logs.push(JSON.parse(log.text.slice(p+"KANTENT_CLOUD_TYPOGRAPHY_PROBE ".length)));};
    const common={serveUrl,browserExecutable,inputProps:props,onBrowserLog,logLevel:"error",timeoutInMilliseconds:30000};
    const composition=await selectComposition({...common,id:"CloudTypographyProbe"});
    const file=path.join(tmp,name+".png");
    await renderStill({...common,composition,frame:30,imageFormat:"png",output:file});
    assert.ok(logs.length>0,"Actual composition probe browser log required");
    const bytes=await fs.readFile(file);
    if(outputDir)await fs.copyFile(file,path.join(outputDir,name+".png"));
    return {metrics:logs.at(-1),sha256:crypto.createHash("sha256").update(bytes).digest("hex")};
  }
  const candidate=await render({candidate:true},"candidate");
  const repeat=await render({candidate:true},"candidate-repeat");
  const baseline=await render({candidate:false},"baseline");
  assert.deepEqual(candidate,repeat,"Candidate deterministic in pinned environment");
  assert.equal(candidate.metrics.orphan,false);
  assert.equal(candidate.metrics.hanzi.size,baseline.metrics.hanzi.size);
  assert.equal(candidate.metrics.pinyin.size,baseline.metrics.pinyin.size);
  assert.equal(candidate.metrics.caption.size,baseline.metrics.caption.size);
  assert.equal(candidate.metrics.caption.weight,baseline.metrics.caption.weight);
  await assert.rejects(render({candidate:true,failFonts:true},"absent-font"),/pinned font face unavailable/);
  const evidence={provenance,candidate,baseline,repeatIdentical:true,missingFontRejected:true};
  console.log(JSON.stringify(evidence,null,2));
  if(outputDir)await fs.writeFile(path.join(outputDir,"metrics.json"),JSON.stringify(evidence,null,2)+"\n");
}finally{await fs.rm(tmp,{recursive:true,force:true});}
