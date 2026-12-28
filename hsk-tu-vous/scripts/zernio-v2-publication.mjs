// V2 adapter, pinned to zernio-node 00eb28d835f21509f713f2bcfc74e9322b4058d4.
// No automatic version fallback, retries, or authorization of publishing.
import {createHash} from "node:crypto";
import {publicationBody,safeSignedUploadUrl} from "./zernio-publication-core.mjs";
import {safeZernioPublicUrl} from "./zernio-local-transfer.mjs";
export const V2_ROOT="https://api.zernio.com/v2";
export function publicationVersion(env=process.env){
 const version=env.ZERNIO_API_VERSION||"v1";
 if(!["v1","v2"].includes(version))throw Error("Unsupported Zernio API version");
 return version;
}
export const publicationApiRoot=version=>version==="v2"?V2_ROOT:"https://zernio.com/api/v1";
export const receiptEndpoint=version=>"Zernio GET /"+version+"/posts/{id}";
const validId=x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
export function uploadKey(context,filename,size){
 if(!context||typeof context!=="string"||!Number.isSafeInteger(size)||size<=0)throw Error("Missing upload identity");
 return "hsk-media-"+createHash("sha256").update(JSON.stringify([context,filename,size])).digest("hex").slice(0,52);
}
export function normalizeV2Account(data,target){
 if(data?.id!==target.accountId||data.platform!==target.platform||data.status!=="connected"||data.platformStatus!=="active"||
 data.isActive===false||data.needsReconnection===true||data.needsReconnect===true||
 typeof data.username!=="string"||data.username.trim().replace(/^@+/,"").toLowerCase()!==String(target.expectedUsername??"").trim().replace(/^@+/,"").toLowerCase())throw Error("V2 account not verified for exact approved target");
 return {accountId:data.id,username:data.username};
}
export function normalizeUpload(data,version){
 if(version==="v2"&&!validId(data?.id))throw Error("Invalid V2 upload ID");
 const result={uploadUrl:safeSignedUploadUrl(data?.uploadUrl),publicUrl:safeZernioPublicUrl(version==="v2"?data?.url:data?.publicUrl)};
 if(version==="v2")result.uploadId=data.id;
 if(data?.expiresIn!==undefined)result.expiresIn=Number(data.expiresIn);
 return result;
}
export async function beginV2Upload(request,token,body,context){
 const {data}=await request(V2_ROOT+"/media/uploads",{method:"POST",token,body,headers:{"Idempotency-Key":uploadKey(context,body.filename,body.size)}});
 return normalizeUpload(data,"v2");
}
export async function completeV2Upload(request,token,upload){
 if(!validId(upload?.uploadId))throw Error("Missing V2 upload ID");
 const url=safeZernioPublicUrl(upload.publicUrl);
 const {data}=await request(V2_ROOT+"/media/uploads/"+encodeURIComponent(upload.uploadId)+"/complete",{method:"POST",token});
 if(data?.id!==upload.uploadId||data.status!=="completed"||safeZernioPublicUrl(data.url)!==url)throw Error("V2 media completion not verified; no post");
 return url;
}
export function v2PublicationBody(approval,publicUrl,coverUrl){
 const body=publicationBody(approval,publicUrl,coverUrl),leg=body.platforms[0];
 if(approval.platform==="instagram"){
  const {instagramThumbnail,...settings}=leg.platformSpecificData;
  leg.platformOptions={...settings,...(instagramThumbnail?{thumbnailUrl:instagramThumbnail}:{})};
  delete leg.platformSpecificData;
 }else if(approval.platform==="youtube"){
  const thumbnail=body.mediaItems[0].thumbnail;
  leg.platformOptions={...leg.platformSpecificData,...(thumbnail?{thumbnailUrl:thumbnail}:{})};
  delete leg.platformSpecificData;
  delete body.mediaItems[0].thumbnail;
 }else if(approval.platform==="tiktok"){
  const t=body.tiktokSettings;
  leg.platformOptions={privacyLevel:t.privacy_level,allowComment:t.allow_comment,allowDuet:t.allow_duet,allowStitch:t.allow_stitch,contentPreviewConfirmed:t.content_preview_confirmed,expressConsentGiven:t.express_consent_given,videoMadeWithAi:t.video_made_with_ai,commercialContentType:t.commercialContentType,...(t.video_cover_image_url?{thumbnailUrl:t.video_cover_image_url}:{})};
  delete body.tiktokSettings;
 }
 return body;
}
export function responsePost(data,version){
 return version==="v2"?data:(data?.post??data);
}
export function assertV2Ticket(meta){
 if(meta?.apiVersion==="v2"&&(!validId(meta.videoUploadId)||!validId(meta.coverUploadId)||meta.videoUploadId===meta.coverUploadId))throw Error("V2 upload ticket missing distinct upload IDs");
 if(meta?.apiVersion!==undefined&&meta.apiVersion!=="v2")throw Error("Unsupported ticket API version");
}
