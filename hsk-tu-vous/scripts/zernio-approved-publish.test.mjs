/** No network/credentials: mock the complete approved Zernio API flow. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
import {executeApprovedPublication,verifyTikTokCoverConnection,verifyAccount} from "./zernio-approved-publish.mjs";

const ROOT="akbarholturaev11-lang/Kantent";
const ID="6a411e989d9472faae10a430";
const POST_ID="6ab31e989d9472faae10a4af";
const SOURCE="a".repeat(40);

function response(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});}

for(const version of ["v1","v2"])test("owner-approved "+version+" draft runs upload -> auth-free PUT -> completion if V2 -> one post -> status readback",async()=>{
  const api=version==="v2"?"/v2":"/api/v1",uploadPath=api+(version==="v2"?"/media/uploads":"/media/presign");
  const accountPath=api+"/accounts"+(version==="v2"?"/"+ID:"");
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),"hsk-zernio-mock-"));
  const oldFetch=globalThis.fetch;
  try{
    const dir=path.join(temp,"source");
    const itemDir=path.join(dir,"ru","instagram");
    await fs.mkdir(itemDir,{recursive:true});
    const fakeVideo=Buffer.alloc(12000,7),postText="Reviewed proposed post\n\nТема: Example lesson\nПлатформа: instagram\nСтатус: package ready for manual review HSK AI\n";
    const videoHash=createHash("sha256").update(fakeVideo).digest("hex");
    const postHash=createHash("sha256").update(postText).digest("hex");
    const cover=Buffer.from([255,216,255,192,0,11,8,7,128,4,56,1,1,17,0,255,217]);
    const coverSha256=createHash("sha256").update(cover).digest("hex");
    await fs.writeFile(path.join(itemDir,"cover.jpg"),cover);
    await fs.writeFile(path.join(itemDir,"video.mp4"),fakeVideo);
    await fs.writeFile(path.join(itemDir,"post.md"),postText);
    await fs.writeFile(path.join(dir,"manifest.json"),JSON.stringify({
      schemaVersion:1,episodeId:"er-vs-liang-cafe-20261026",sourceCommit:SOURCE,
      state:"rendered-pending-owner-approval",published:false,publicationAuthorized:false,
      languages:{ru:{instagram:{
        video:"ru/instagram/video.mp4",sha256:videoHash,postSha256:postHash,cover:"ru/instagram/cover.jpg",coverSha256,
        contentHash:"b".repeat(64),ctaExperimentId:"approved-cta-1"
      }}}
    }));
    const calls=[];
    globalThis.fetch=async(url,options={})=>{
      const pathname=new URL(url).pathname, method=options.method??"GET";
      calls.push({pathname,method,auth:options.headers?.Authorization??null,
        ...(method==="POST"&&pathname===api+"/posts"?{body:JSON.parse(options.body),idempotency:options.headers?.["Idempotency-Key"]}: {})});
      if(pathname==="/repos/akbarholturaev11-lang/Kantent/actions/runs/40552075736")
        return response({repository:{full_name:ROOT},path:".github/workflows/video-review.yml",
          head_branch:"main",event:"workflow_dispatch",conclusion:"success",
          head_sha:SOURCE,html_url:"https://github.com/akbarholturaev11-lang/Kantent/actions/runs/40552075736"});
      if(pathname===accountPath)
        return response(version==="v2"?{id:ID,platform:"instagram",username:"hskai.app",status:"connected",platformStatus:"active"}:{accounts:[{_id:ID,platform:"instagram",username:"hskai.app",isActive:true}]});
      if(pathname===uploadPath && JSON.parse(options.body).contentType==="image/jpeg")
        return response({uploadUrl:"https://example.r2.cloudflarestorage.com/temp/cover.jpg?X-Amz-Signature=mock",
          ...(version==="v2"?{id:"cover-upload",url:"https://media.zernio.com/temp/cover.jpg",expiresIn:600}:{publicUrl:"https://media.zernio.com/temp/cover.jpg"})});
      if(pathname==="/temp/cover.jpg" && method==="PUT")return new Response("",{status:200});
      if(pathname==="/temp/cover.jpg" && method==="GET"){
        const result=new Response(cover,{status:200,headers:{"Content-Type":"image/jpeg"}});
        Object.defineProperty(result,"url",{value:String(url)});return result;
      }
      if(pathname===uploadPath)
        return response({uploadUrl:"https://example.r2.cloudflarestorage.com/temp/lesson.mp4?X-Amz-Signature=mock",
          ...(version==="v2"?{id:"video-upload",url:"https://media.zernio.com/temp/lesson.mp4",expiresIn:600}:{publicUrl:"https://media.zernio.com/temp/lesson.mp4"})});
      if(pathname==="/temp/lesson.mp4"&&method==="PUT")return new Response("",{status:200});
      if(pathname===api+"/media/uploads/video-upload/complete")return response({id:"video-upload",status:"completed",url:"https://media.zernio.com/temp/lesson.mp4"});
      if(pathname===api+"/media/uploads/cover-upload/complete")return response({id:"cover-upload",status:"completed",url:"https://media.zernio.com/temp/cover.jpg"});
    const post={...(version==="v2"?{id:POST_ID}:{_id:POST_ID}),status:"draft",platforms:[{platform:"instagram",accountId:ID,
      platformPostId:"17900000000000000",platformPostUrl:"https://www.instagram.com/reel/example/"}]};
      if(pathname===api+"/posts"&&method==="POST")return response(version==="v2"?post:{post},201);
      if(pathname===api+"/posts/"+POST_ID)return response(version==="v2"?post:{post});
      throw Error("unexpected fetch "+method+" "+url);
    };
    const env={
      GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_REPOSITORY:ROOT,
      GITHUB_REF:"refs/heads/main",GITHUB_ACTOR:"akbarholturaev11-lang",
      GITHUB_TOKEN:"mock-gh-token", ZERNIO_API_KEY:"mock-zernio-key",ZERNIO_API_VERSION:version,
      ZERNIO_RU_INSTAGRAM_ACCOUNT_ID:ID,
      APPROVED_RUN_ID:"40552075736",APPROVED_LANGUAGE:"ru",APPROVED_PLATFORM:"instagram",
      APPROVED_MODE:"draft",APPROVED_ACCOUNT_ID:ID,
      APPROVED_VIDEO_SHA256:videoHash,APPROVED_POST_SHA256:postHash,
      APPROVED_POST_JSON:JSON.stringify({content:"Reviewed proposed post",shareToFeed:true,isAiGenerated:true,coverSha256,coverBytes:cover.length}),
      APPROVAL_CONFIRMATION:"SAVE_EXACT_VIDEO_AS_DRAFT",
      PUBLICATION_RECEIPT_DIR:path.join(temp,"receipt"),
    };
    const result=await executeApprovedPublication(dir,env);
    assert.equal(result.state,"draft");assert.equal(result.postId,POST_ID);
    assert.equal(result.zernioPostId,POST_ID);assert.equal(result.platformPostId,"17900000000000000");
    assert.deepEqual(calls.map(c=>c.method+" "+c.pathname),[
      "GET /repos/akbarholturaev11-lang/Kantent/actions/runs/40552075736",
      "GET "+accountPath,"POST "+uploadPath,"PUT /temp/lesson.mp4",
      ...(version==="v2"?["POST /v2/media/uploads/video-upload/complete"]:[]),
      "POST "+uploadPath,"PUT /temp/cover.jpg",
      ...(version==="v2"?["POST /v2/media/uploads/cover-upload/complete"]:[]),
      "GET /temp/cover.jpg","POST "+api+"/posts","GET "+api+"/posts/"+POST_ID,
    ]);
    const postCall=calls.find(c=>c.pathname===api+"/posts"&&c.method==="POST");
    assert.ok(calls.filter(c=>c.method==="PUT").every(c=>c.auth===null),"R2 PUT never receives API auth");
    assert.equal(postCall.body.isDraft,true);
    assert.equal(postCall.body.publishNow,undefined);
    assert.equal(postCall.body.platforms[0].accountId,ID);
    const settings=version==="v2"?postCall.body.platforms[0].platformOptions:postCall.body.platforms[0].platformSpecificData;
    assert.equal(settings.isAiGenerated,true);
    assert.equal(settings[version==="v2"?"thumbnailUrl":"instagramThumbnail"],"https://media.zernio.com/temp/cover.jpg");
    assert.match(postCall.idempotency,/^hsk-[0-9a-f]{56}$/);
    const receipt=JSON.parse(await fs.readFile(path.join(temp,"receipt","receipt.json"),"utf8"));
    assert.equal(JSON.stringify(receipt).includes("mock-zernio-key"),false);
    assert.equal(receipt.zernioPostId,POST_ID);assert.equal(receipt.platformPostId,"17900000000000000");
    assert.equal(receipt.resultVerifiedBy,"Zernio GET /"+version+"/posts/{id}");
    assert.equal(receipt.coverSha256,coverSha256);
    assert.equal(receipt.coverDelivery,"submitted-not-platform-verified");
    // Missing/changed cover approval is blocked before any network request.
    calls.length=0;
    await assert.rejects(executeApprovedPublication(dir,{...env,APPROVED_POST_JSON:JSON.stringify({content:"Reviewed proposed post",shareToFeed:true,isAiGenerated:true})}),/cover hash/);
    assert.equal(calls.length,0);
    const changed=Buffer.from(cover);changed[8]=0;
    await fs.writeFile(path.join(itemDir,"cover.jpg"),changed);
    await assert.rejects(executeApprovedPublication(dir,env),/exact approved JPEG/);
    assert.equal(calls.length,0);
    await fs.writeFile(path.join(itemDir,"cover.jpg"),cover);
    // A wrong owner hash is blocked before any network request, upload, or draft.
    calls.length=0;
    await assert.rejects(executeApprovedPublication(dir,{...env,APPROVED_VIDEO_SHA256:"0".repeat(64)}),/hashes do not match/);
    assert.equal(calls.length,0);
    // A wrong social account cannot use RU credentials to upload to TG.
    await assert.rejects(executeApprovedPublication(dir,{...env,APPROVED_ACCOUNT_ID:"6ae0f16205fd6f5357f8503d"}),/exactly match/);
    assert.equal(calls.length,0);
    await assert.rejects(executeApprovedPublication(dir,{...env,GITHUB_ACTOR:"unauthorized-user"}),/owner/);
    assert.equal(calls.length,0);
  }finally{
    globalThis.fetch=oldFetch;
    await fs.rm(temp,{recursive:true,force:true});
  }
});

test("TikTok custom cover requires the live Business API flavor, not the account type",async()=>{
 const before=globalThis.fetch;
 const target={accountId:ID,expectedUsername:"@example",platform:"tiktok"};
 const account={_id:ID,username:"example",platform:"tiktok",isActive:true,tiktokAccountType:"personal",metadata:{apiFlavor:"business"}};
 try{
  globalThis.fetch=async()=>response({account});
  assert.deepEqual(await verifyTikTokCoverConnection("test",target),{apiFlavor:"business",coverMode:"separate-image-no-stitch"});
  for(const changes of [{metadata:{apiFlavor:"standard"}},{metadata:{}},{isActive:false},{needsReconnection:true},{username:"different"}]){
   globalThis.fetch=async()=>response({account:{...account,...changes}});
   await assert.rejects(verifyTikTokCoverConnection("test",target),/Business-app/);
  }
 }finally{globalThis.fetch=before;}
});

test("connection flags fail closed even with a stale connected status",async()=>{
 const before=globalThis.fetch;
 const target={platform:"instagram",accountId:ID,expectedUsername:"test"};
 const ok={id:ID,platform:"instagram",username:"test",isActive:true,status:"connected",platformStatus:"active"};
 try{
  for(const changes of [{isActive:false},{needsReconnection:true},{needsReconnect:true},{platformStatus:"disconnected"},{status:"error"}]){
   const bad={...ok,...changes};
   for(const v of ["v1","v2"]){
    globalThis.fetch=async()=>response(v==="v1"?{accounts:[bad]}:bad);
    await assert.rejects(verifyAccount("synthetic",target,v),/active connection|not verified/);
   }
  }
  globalThis.fetch=async()=>response({accounts:[ok,ok]});
  await assert.rejects(verifyAccount("synthetic",target),/active connection/);
 }finally{globalThis.fetch=before;}
});
