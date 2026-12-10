import fs from "node:fs";
import {pathToFileURL} from "node:url";
import {ZERNIO_SECRET_NAMES} from "./video-credentials.mjs";

const destinations = JSON.parse(fs.readFileSync(new URL("../content/publication-destinations.json", import.meta.url), "utf8"));
const supported = new Set(["instagram","facebook","tiktok","youtube","threads"]);
const dmPlatforms = new Set(["instagram","facebook","tiktok"]);

// UZ is inbox-only here; do not modify video-publishing permissions.
const uzRoutes = [
  {language:"uz",platform:"instagram",account:"@hskai.uz",verifiedAccountId:"6b1a511951d03445f9fe0cc4",credentialGroup:"uz-primary"},
  {language:"uz",platform:"tiktok",account:"@hskai.uz",verifiedAccountId:"6b1a4b7460ecbd4e0e077dff",credentialGroup:"uz-primary"},
];
const secretNames = {...ZERNIO_SECRET_NAMES,"uz-primary":["ZERNIO_UZ_API_KEY"]};

export function routes(config = destinations) {
  const items = [];
  for (const [language, locale] of Object.entries(config.videoDestinations ?? {})) {
    for (const [platform, dest] of Object.entries(locale.platforms ?? {})) {
      if (supported.has(platform) && dest.ownerAuthorized === true)
        items.push({...dest,language,platform});
    }
  }
  for (const [platform,dest] of Object.entries(config.expertDuplicateDestinations?.platforms ?? {})) {
    if (supported.has(platform) && dest.ownerAuthorized === true)
      items.push({...dest,language:config.expertDuplicateDestinations.language,platform});
  }
  items.push(...uzRoutes);
  const ids = new Set();
  for (const item of items) {
    if (!/^[a-f0-9]{24}$/.test(item.verifiedAccountId) || !secretNames[item.credentialGroup] || ids.has(item.verifiedAccountId))
      throw new Error("invalid or duplicate inbox route");
    ids.add(item.verifiedAccountId);
  }
  return items;
}

export function resolveKey(group, env) {
  const keys = (secretNames[group] ?? []).map(n=>env[n]?.trim()).filter(Boolean);
  if (!keys.length) return {status:"missing-key"};
  if (new Set(keys).size !== 1) return {status:"conflicting-keys"};
  return {status:"ready",key:keys[0]};
}

export async function getJson(path, query, key, fetcher = fetch) {
  const url = new URL("https://zernio.com/api/v1/" + path);
  for (const [name,value] of Object.entries(query)) url.searchParams.set(name,String(value));
  try {
    const response = await fetcher(url,{method:"GET",headers:{Authorization:"Bearer "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
    if (!response.ok) return {status:"http-"+response.status};
    const data = await response.json();
    return {status:"ok",data};
  } catch { return {status:"transport-or-json-error"}; }
}

export function summarizePage(response,accountId) {
  if (response.status !== "ok") return {status:response.status};
  const d = response.data;
  if (!d || !Array.isArray(d.data) || !d.meta || !Number.isInteger(d.meta.accountsQueried) || !Number.isInteger(d.meta.accountsFailed))
    return {status:"unverified-schema"};
  if (d.meta.accountsSkipped?.length || d.meta.accountsFailed > 0 || d.meta.accountsQueried !== 1)
    return {status:"coverage-unverified",queried:d.meta.accountsQueried,failed:d.meta.accountsFailed,skipped:d.meta.accountsSkipped?.length ?? 0};
  if (d.data.some(x=>x.accountId !== accountId)) return {status:"account-mismatch"};
  return {status:"sample-ok",sampleCount:d.data.length,hasMore:d.pagination?.hasMore === true};
}
const normalize = x=>String(x??"").trim().replace(/^@/,"").toLowerCase();

export async function probe(route, env = process.env, fetcher = fetch) {
  const out = {language:route.language,platform:route.platform,account:route.account,group:route.credentialGroup};
  const auth=resolveKey(route.credentialGroup,env);
  if (auth.status !== "ready") return {...out,status:auth.status};
  const accountId=route.verifiedAccountId;
  const accounts=await getJson("accounts",{platform:route.platform},auth.key,fetcher);
  if (accounts.status!=="ok") return {...out,status:accounts.status};
  const entry=accounts.data?.accounts?.find(x=>(x._id??x.id)===accountId && x.platform===route.platform);
  const status=entry?.status??entry?.platformStatus;
  if (!entry || normalize(entry.username)!==normalize(route.account) ||
      ["disconnected","needs_reconnection","error"].includes(status) ||
      !(entry.isActive===true || ["connected","active","healthy"].includes(status)))
    return {...out,status:"account-unverified"};
  const query={accountId,platform:route.platform,limit:1};
  const comments=summarizePage(await getJson("inbox/comments",query,auth.key,fetcher),accountId);
  // Skip further calls for this connection on rate limit.
  const dm=dmPlatforms.has(route.platform)
    ? (comments.status==="http-429"?{status:"rate-limited"}:summarizePage(await getJson("inbox/conversations",query,auth.key,fetcher),accountId))
    : {status:"not-supported"};
  return {...out,status:comments.status==="sample-ok"&&["sample-ok","not-supported"].includes(dm.status)?"sample-ok":"partial",comments,dm};
}

export async function main(env=process.env,fetcher=fetch) {
  const results=[];
  const limited=new Set();
  for (const route of routes()) {
    if(limited.has(route.credentialGroup)){
      results.push({language:route.language,platform:route.platform,account:route.account,group:route.credentialGroup,status:"rate-limited"});
      continue;
    }
    const result=await probe(route,env,fetcher);
    results.push(result);
    if([result.status,result.comments?.status,result.dm?.status].includes("http-429")) limited.add(route.credentialGroup);
  }
  return {mode:"read-only-first-page",results};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const report=await main();
    console.log(JSON.stringify(report,null,2));
    if(report.results.some(r=>r.status!=="sample-ok")) process.exitCode=1;
  } catch { console.error("Inbox probe failed safely"); process.exitCode=1; }
}
