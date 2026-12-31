/**
 * ONLY runs from owner-confirmed GitHub workflow_dispatch, never from render CI.
 * Presign + PUT + POST + readback. No unapproved social action.
 * Usage: node scripts/zernio-approved-publish.mjs /path/to/approved-review-artifact
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { zernioRoute } from "./video-credentials.mjs";
import {
  validateApprovedIntent,selectApprovedArtifact,publicationBody,assertCoverBytes,
  deterministicPostKey,safeSignedUploadUrl,parseZernioPostReply,artifactAbsolutePath,finalCoverDelivery,
} from "./zernio-publication-core.mjs";

import {publicationVersion,publicationApiRoot,receiptEndpoint,normalizeV2Account,beginV2Upload,completeV2Upload,v2PublicationBody,responsePost} from "./zernio-v2-publication.mjs";

export const API_ROOT = "https://zernio.com/api/v1";
const self = fileURLToPath(import.meta.url);

function responseAccountId(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") return String(value._id ?? value.id ?? "");
  return "";
}


export function requestEnv(env) {
  let details;
  try { details = JSON.parse(env.APPROVED_POST_JSON ?? ""); }
  catch { throw Error("Invalid approved_post_json: it must be valid JSON."); }
  if (!details || typeof details !== "object" || Array.isArray(details))
    throw Error("approved_post_json must be one JSON object.");
  if (Object.keys(details).some(key => !["content","title","visibility","madeForKids",
    "containsSyntheticMedia","shareToFeed","isAiGenerated","tiktokSettings","scheduledFor","coverSha256","coverBytes","faceReview","externalFootage"].includes(key)))
    throw Error("approved_post_json has unsupported fields.");
  return {
    runId: env.APPROVED_RUN_ID, language: env.APPROVED_LANGUAGE,
    platform: env.APPROVED_PLATFORM, mode: env.APPROVED_MODE,
    videoSha256: env.APPROVED_VIDEO_SHA256, postSha256: env.APPROVED_POST_SHA256,
    confirmation: env.APPROVAL_CONFIRMATION, content: details.content,
    title: details.title, visibility: details.visibility,
    madeForKids: details.madeForKids,
    containsSyntheticMedia: details.containsSyntheticMedia,
    shareToFeed: details.shareToFeed,
    isAiGenerated: details.isAiGenerated,
    tiktokSettings: details.tiktokSettings, coverSha256: details.coverSha256, coverBytes: details.coverBytes,
    ...(details.faceReview !== undefined ? { faceReview: details.faceReview } : {}),
    ...(details.externalFootage !== undefined ? { externalFootage: details.externalFootage } : {}),
    scheduledFor: details.scheduledFor ?? "", accountId: env.APPROVED_ACCOUNT_ID,
  };
}

export async function jsonRequest(url, {method = "GET",token,body,headers = {}} = {}) {
  const response=await fetch(url,{method,
    headers:{Accept:"application/json", ...(body ? {"Content-Type":"application/json"}:{}),
      ...(token ? {Authorization:"Bearer "+token}:{}),...headers},
    ...(body?{body:JSON.stringify(body)}:{}),
    redirect:"error",signal:AbortSignal.timeout(120000)});
  let data;
  try{data=await response.json();}catch{throw Error("API returned non-JSON response (HTTP "+response.status+").");}
  if(!response.ok) throw Error("API request failed (HTTP "+response.status+"). Check provider logs; do not retry posting blindly.");
  return {status:response.status,data};
}

export async function verifyReviewOrigin(runId, expectedCommit, token) {
  if(!token)throw Error("GitHub read-only workflow token missing.");
  const url="https://api.github.com/repos/akbarholturaev11-lang/Kantent/actions/runs/"+runId;
  const {data}=await jsonRequest(url,{token,headers:{"X-GitHub-Api-Version":"2022-11-28"}});
  if(data?.repository?.full_name!=="akbarholturaev11-lang/Kantent" ||
      data?.path!==".github/workflows/video-review.yml" ||
      data?.head_branch!=="main" || !["workflow_dispatch","schedule"].includes(data?.event) ||
      data?.conclusion!=="success" || data?.head_sha!==expectedCommit) {
    throw Error("Review media not produced by successful owner-eligible video-review workflow on trusted main; refuse post.");
  }
  return {sourceRunId:Number(runId),sourceCommit:data.head_sha,sourceUrl:data.html_url};
}

export function normalizeUsername(value) {
  return String(value ?? "").trim().replace(/^@+/, "").toLocaleLowerCase("en-US");
}

export function exactCaptionFromPostPreview(postBytes) {
  const preview=postBytes.toString("utf8");
  const metadataStart=/\n\n(?:Тема|Мавзӯъ|Mavzu):/u.exec(preview);
  if(!metadataStart)throw Error("Post preview is missing its internal topic marker; refuse to guess the public caption.");
  const caption=preview.slice(0,metadataStart.index);
  if(!caption || caption!==caption.trim())throw Error("Post preview has an empty or malformed public caption.");
  return caption;
}

export async function verifyAccount(token,target,version="v1") {
  if(version==="v2"){const {data}=await jsonRequest(publicationApiRoot(version)+"/accounts/"+encodeURIComponent(target.accountId),{token});return normalizeV2Account(data,target);}
  const {data}=await jsonRequest(API_ROOT+"/accounts?platform="+encodeURIComponent(target.platform),{token});
  const accounts=data?.accounts;
  if(!Array.isArray(accounts))throw Error("Zernio did not return a valid social account list.");
  const matches=accounts.filter(a=>(a._id??a.id)===target.accountId && a.platform===target.platform);
  const entry=matches[0];
  const states=[entry?.status,entry?.platformStatus].filter(v=>v!=null);
  if(matches.length!==1 || entry.isActive===false || entry.needsReconnection===true || entry.needsReconnect===true ||
      states.some(s=>!["connected","active"].includes(s)) || (entry.isActive!==true && !states.length)) {
    throw Error("Zernio credential does not have an active connection to the exact approved language/platform account.");
  }
  if(normalizeUsername(entry.username)!==normalizeUsername(target.expectedUsername))
    throw Error("Connected Zernio username does not match the canonical language/platform account map; refuse cross-language posting.");
  return {accountId:target.accountId,username:entry.username??null};
}

// Zernio documents that only the Business-app API delivers the cover without
// stitching an extra frame into the exact reviewed MP4. Fail closed if the
// live connection flavor is unknown or changes; account type is not API flavor.
export async function verifyTikTokCoverConnection(token,target) {
  const {data}=await jsonRequest(API_ROOT+"/accounts/"+encodeURIComponent(target.accountId),{token});
  const entry=data?.account??data?.data??data;
  if((entry?._id??entry?.id)!==target.accountId || entry?.platform!=="tiktok" ||
     normalizeUsername(entry?.username)!==normalizeUsername(target.expectedUsername) ||
     entry?.isActive!==true || entry?.needsReconnection===true ||
     entry?.metadata?.apiFlavor!=="business")
    throw Error("TikTok exact-cover delivery requires a verified active Business-app API connection; refuse provider frame stitching.");
  return {apiFlavor:"business",coverMode:"separate-image-no-stitch"};
}

export async function verifyTikTokCreatorSettings(token, target, settings) {
  const {data}=await jsonRequest(API_ROOT+"/accounts/"+encodeURIComponent(target.accountId)+"/tiktok/creator-info?mediaType=video",{token});
  if(!Array.isArray(data?.privacyLevels) || !data?.postingLimits?.interactionSettings ||
      !Array.isArray(data?.commercialContentTypes))
    throw Error("TikTok creator info is incomplete; refuse upload until the current creator settings can be verified.");
  if(!data.privacyLevels.some(level=>level?.value===settings.privacy_level))
    throw Error("Approved TikTok privacy level is not currently allowed for this creator account.");
  for(const key of ["allow_comment","allow_duet","allow_stitch"]) {
    const capability=data.postingLimits.interactionSettings[key];
    if(!capability || typeof capability.enabled!=="boolean" || typeof settings[key]!=="boolean")
      throw Error("TikTok creator info is missing the current "+key+" capability.");
    if(settings[key]===true && capability.enabled!==true)
      throw Error("Approved TikTok "+key+" setting is not currently allowed for this creator account.");
  }
  if(!data.commercialContentTypes.some(type=>type?.value===settings.commercialContentType))
    throw Error("Approved TikTok commercial disclosure is not currently allowed for this creator account.");
  return {
    privacyLevel:settings.privacy_level,
    interactionSettings:Object.fromEntries(["allow_comment","allow_duet","allow_stitch"]
      .map(key=>[key,settings[key]])),
    commercialContentType:settings.commercialContentType,
  };
}

async function uploadExactVideo(token,video,episodeId,language,platform,version,context) {
  const bytes=await fs.readFile(video);
  if(bytes.length<8000 || bytes.length>350*1024*1024)
    throw Error("MP4 must be 8 KB to 350 MB for protected GitHub runner upload.");
  const filename=[episodeId,language,platform,"approved"].join("-")+".mp4";
  const body={filename,contentType:"video/mp4",size:bytes.length};
  const data=version==="v2"?await beginV2Upload(jsonRequest,token,body,context):(await jsonRequest(API_ROOT+"/media/presign",{method:"POST",token,body})).data;
  const uploadUrl=safeSignedUploadUrl(data?.uploadUrl);
  if(!/^https:\/\/media\.zernio\.com\//.test(data?.publicUrl??""))
    throw Error("Zernio did not return an expected HTTPS media URL.");
  const result=await fetch(uploadUrl,{method:"PUT",headers:{"Content-Type":"video/mp4"},
    body:bytes,signal:AbortSignal.timeout(10*60*1000)});
  if(!result.ok)throw Error("Presigned Zernio media PUT failed (HTTP "+result.status+"). No post was created.");
  return version==="v2"?await completeV2Upload(jsonRequest,token,data):data.publicUrl;
}

async function uploadExactCover(token, bytes, approval, episodeId,version,context) {
  assertCoverBytes(bytes, approval);
  const body={filename:[episodeId,approval.language,approval.platform,"cover.jpg"].join("-"),contentType:"image/jpeg",size:bytes.length};
  const data=version==="v2"?await beginV2Upload(jsonRequest,token,body,context):(await jsonRequest(API_ROOT+"/media/presign",{method:"POST",token,body})).data;
  const uploadUrl=safeSignedUploadUrl(data?.uploadUrl);
  if(!/^https:\/\/media\.zernio\.com\//.test(data?.publicUrl??"")) throw Error("Unexpected cover URL.");
  const result=await fetch(uploadUrl,{method:"PUT",headers:{"Content-Type":"image/jpeg"},body:bytes,signal:AbortSignal.timeout(120000)});
  if(!result.ok)throw Error("Cover upload failed; no post was created.");
  if(version==="v2")await completeV2Upload(jsonRequest,token,data);
  const remote=await fetch(data.publicUrl,{signal:AbortSignal.timeout(120000)});
  if(!remote.ok || new URL(remote.url).hostname!=="media.zernio.com")throw Error("Cover readback failed; no post was created.");
  assertCoverBytes(Buffer.from(await remote.arrayBuffer()), approval);
  return data.publicUrl;
}

export async function writeReceipt(value,env=process.env) {
  const receiptDir=env.PUBLICATION_RECEIPT_DIR || "/tmp/hsk-zernio-receipt";
  await fs.mkdir(receiptDir,{recursive:true});
  await fs.writeFile(path.join(receiptDir,"receipt.json"),JSON.stringify(value,null,2)+"\n");
}

export async function executeApprovedPublication(root,env=process.env) {
  if(env.GITHUB_EVENT_NAME!=="workflow_dispatch" || env.GITHUB_REPOSITORY!=="akbarholturaev11-lang/Kantent" ||
     env.GITHUB_REF!=="refs/heads/main" || env.GITHUB_ACTOR!=="akbarholturaev11-lang") {
    throw Error("Only explicitly dispatched owner action on trusted default branch may publish.");
  }
  const version=publicationVersion(env),api=publicationApiRoot(version);
  const approval=validateApprovedIntent(requestEnv(env),env);
  const manifest=JSON.parse(await fs.readFile(path.join(root,"manifest.json"),"utf8"));
  const chosen=selectApprovedArtifact(manifest,approval);
  const expectedVideo=artifactAbsolutePath(root,chosen.videoRel);
  const expectedPost=artifactAbsolutePath(root,chosen.postRel);
  const [videoBytes,postBytes]=await Promise.all([fs.readFile(expectedVideo),fs.readFile(expectedPost)]);
  if(!chosen.coverRel) throw Error("New video publication requires the exact reviewed cover; regenerate/review the package first.");
  const coverBytes=await fs.readFile(artifactAbsolutePath(root,chosen.coverRel));
  assertCoverBytes(coverBytes,approval);
  const videoHash=createHash("sha256").update(videoBytes).digest("hex");
  const postHash=createHash("sha256").update(postBytes).digest("hex");
  if(videoHash!==approval.videoSha256 || postHash!==approval.postSha256)
    throw Error("Owner hash mismatch after downloading GitHub artifact; stop before network or uploading.");
  if(exactCaptionFromPostPreview(postBytes)!==approval.content)
    throw Error("Approved caption does not exactly match the public caption in the downloaded post preview.");
  if(videoBytes.length<8000)throw Error("Missing real MP4.");
  const origin=await verifyReviewOrigin(approval.runId,manifest.sourceCommit,env.GITHUB_TOKEN);
  const zernio=zernioRoute(approval.language,env,approval.platform,approval.target.accountId);
  const account=await verifyAccount(zernio.secret,{...approval.target,platform:approval.platform},version);
  const verifiedTikTokCover=approval.platform==="tiktok" ? await verifyTikTokCoverConnection(zernio.secret,approval.target) : null;
  const verifiedTikTokSettings=approval.platform==="tiktok"
    ? await verifyTikTokCreatorSettings(zernio.secret,approval.target,approval.settings.tiktokSettings)
    : null;
  const idempotencyKey=deterministicPostKey(manifest,approval);
  const approvalRecordedAt=new Date().toISOString();
  const safeReceipt={
    sourceType:"github-review-artifact",
    episodeId:manifest.episodeId, sourceRunId:origin.sourceRunId,
    sourceCommit:manifest.sourceCommit,sourceUrl:origin.sourceUrl,
    publishRunId:String(env.GITHUB_RUN_ID ?? ""),
    language:approval.language,platform:approval.platform,accountId:approval.target.accountId,
    connectedUsername:account.username,videoSha256:approval.videoSha256,
    postPreviewSha256:approval.postSha256,
    ...(coverBytes ? {coverSha256:approval.coverSha256,coverDelivery:"validated-not-submitted"} : {}),
    approvedCaptionSha256:createHash("sha256").update(approval.content).digest("hex"),
    ...(verifiedTikTokSettings?{verifiedTikTokSettings}:{}),
    ...(verifiedTikTokCover?{verifiedTikTokCover}:{}),
    approvedMode:approval.mode,approvedSchedule:approval.scheduledFor||null,
    ...(approval.scheduledFor?{scheduledTimezone:"Asia/Shanghai"}:{}),
    approvedPlatformSettings:approval.settings,
    ...(approval.platform==="instagram"?{likeViewCountVisibility:{
      requested:"hidden",status:"manual_action_required",
    }}:{}),
    approvalConfirmed:approval.ownerExplicitlyConfirmed,approvalRecordedAt,
    idempotencyKey,
    state:"validated-owner-approval-awaiting-upload",
  };
  await writeReceipt(safeReceipt,env);
  const publicUrl=await uploadExactVideo(zernio.secret,expectedVideo,manifest.episodeId,approval.language,approval.platform,version,String(env.GITHUB_RUN_ID)+"-"+idempotencyKey);
  // This is the only social POST. Owner has supplied exact video and text hashes,
  // target, platform policy and mode, and typed a mode-specific confirmation.
  const coverUrl=coverBytes ? await uploadExactCover(zernio.secret,coverBytes,approval,manifest.episodeId,version,String(env.GITHUB_RUN_ID)+"-"+idempotencyKey) : undefined;
  await writeReceipt({...safeReceipt,state:"media-uploaded-post-not-created",coverDelivery:"uploaded-not-submitted"},env);
  const payload=version==="v2"?v2PublicationBody(approval,publicUrl,coverUrl):publicationBody(approval,publicUrl,coverUrl);
  await writeReceipt({...safeReceipt,state:"post-request-started-needs-reconciliation",coverDelivery:"submission-outcome-unknown"},env);
  const created=await jsonRequest(api+"/posts",{
    method:"POST",token:zernio.secret,
    headers:{"Idempotency-Key":idempotencyKey},
    body:payload,
  });
  const createdPost=responsePost(created.data,version);
  const rawId=createdPost?._id??createdPost?.id??null;
  if(!/^[a-f0-9]{24}$/.test(rawId??""))
    throw Error("Zernio create response did not return a real post ID. Check Zernio before retrying.");
  await writeReceipt({...safeReceipt,state:"post-created-awaiting-verification",coverDelivery:finalCoverDelivery(approval.platform),
    postId:rawId,zernioPostId:rawId,reportedStatus:createdPost?.status??null},env);
  // A 2xx or transient `publishing` response is not completion; verify this exact
  // post/account with GET until the approved mode reaches a terminal state.
  const stopAt=Date.now()+120_000;
  let fromGet,readbackStatus="unknown";
  while(true){
    const readback=await jsonRequest(api+"/posts/"+encodeURIComponent(rawId),{token:zernio.secret});
    fromGet=responsePost(readback.data,version);
    const platforms=Array.isArray(fromGet?.platforms)?fromGet.platforms:[];
    const entry=platforms.find(item=>item?.platform===approval.platform)??null;
    if((fromGet?.id??fromGet?._id)!==rawId||platforms.length!==1||responseAccountId(entry?.accountId)!==approval.target.accountId)
      throw Error("Zernio GET readback did not prove the exact target account; do not retry or repost.");
    readbackStatus=fromGet?.status??entry?.status??"unknown";
    const expectedStatus=approval.mode==="draft"?readbackStatus==="draft"
      :approval.mode==="scheduled"?["scheduled","pending_approval"].includes(readbackStatus)
        :readbackStatus==="published";
    if(expectedStatus||["failed","partial","rejected","canceled","cancelled"].includes(readbackStatus))break;
    if(Date.now()>=stopAt)break;
    await delay(5_000);
  }
  const validated=parseZernioPostReply({post:{...fromGet,status:fromGet?.status??readbackStatus}},approval);
  const receipt={...safeReceipt,coverDelivery:finalCoverDelivery(approval.platform),state:validated.status,postId:validated.postId,
    zernioPostId:validated.zernioPostId,platformPostId:validated.platformPostId,
    platformPostUrl:validated.platformPostUrl,publishedAt:validated.publishedAt,
    scheduledFor:validated.scheduledFor,platformStatus:validated.platformStatus,
    resultVerifiedBy:receiptEndpoint(version),updatedAt:new Date().toISOString()};
  await writeReceipt(receipt,env);
  console.log("Zernio readback verified: "+receipt.language+"/"+receipt.platform+
    " status="+receipt.state+" postId="+receipt.postId);
  return receipt;
}

if(process.argv[1] && path.resolve(process.argv[1])===self){
  const root=process.argv[2];
  if(!root || !path.isAbsolute(root))throw Error("Usage: node scripts/zernio-approved-publish.mjs /absolute/review-artifact-directory");
  executeApprovedPublication(root).catch(e=>{
    console.error("ZERNIO_APPROVAL_PIPELINE_BLOCKED: "+String(e.message||"error").slice(0,450));
    process.exitCode=1;
  });
}
