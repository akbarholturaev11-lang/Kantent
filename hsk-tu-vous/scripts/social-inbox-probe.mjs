import fs from "node:fs";
import {pathToFileURL} from "node:url";
import {ZERNIO_SECRET_NAMES} from "./video-credentials.mjs";

const destinations = JSON.parse(fs.readFileSync(new URL("../content/publication-destinations.json", import.meta.url), "utf8"));
const supported = new Set(["instagram","facebook","tiktok","youtube","threads"]);
const dmPlatforms = new Set(["instagram","facebook"]);

// All routes and credentials, including UZ, come from the canonical PR #115 registry.
const secretNames = ZERNIO_SECRET_NAMES;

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
  const url = new URL("https://api.zernio.com/v2/" + path);
  for (const [name,value] of Object.entries(query)) url.searchParams.set(name,String(value));
  try {
    const response = await fetcher(url,{method:"GET",headers:{Authorization:"Bearer "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
    if (!response.ok) return {status:"http-"+response.status};
    const data = await response.json();
    return {status:"ok",data};
  } catch { return {status:"transport-or-json-error"}; }
}

export function summarizePage(response,accountId,platform) {
  if (response.status !== "ok") return {status:response.status};
  const d = response.data;
  if (!d || !Array.isArray(d.data) || !d.meta || !Number.isInteger(d.meta.accountsQueried) || !Number.isInteger(d.meta.accountsFailed)||!Array.isArray(d.meta.failedAccounts)||typeof d.pagination?.hasMore!=="boolean")
    return {status:"unverified-schema"};
  if (d.meta.accountsSkipped?.length || d.meta.failedAccounts.length || d.meta.accountsFailed > 0 || d.meta.accountsQueried !== 1)
    return {status:"coverage-unverified",queried:d.meta.accountsQueried,failed:d.meta.accountsFailed,skipped:d.meta.accountsSkipped?.length ?? 0};
  if (d.data.some(x=>x.accountId !== accountId || (platform!==undefined&&x.platform!==platform))) return {status:"account-mismatch"};
  return {status:"sample-ok",sampleCount:d.data.length,hasMore:d.pagination?.hasMore === true};
}
const normalize = x=>String(x??"").trim().replace(/^@/,"").toLowerCase();

export async function probe(route, env = process.env, fetcher = fetch) {
  const out = {language:route.language,platform:route.platform,account:route.account,group:route.credentialGroup};
  const auth=resolveKey(route.credentialGroup,env);
  if (auth.status !== "ready") return {...out,status:auth.status};
  const accountId=route.verifiedAccountId;
  const accounts=await getJson("accounts/"+encodeURIComponent(accountId),{},auth.key,fetcher);
  if (accounts.status!=="ok") return {...out,status:accounts.status};
  const entry=accounts.data?.id===accountId&&accounts.data?.platform===route.platform?accounts.data:null;
  const status=entry?.status;
  if (!entry || normalize(entry.username)!==normalize(route.account) ||
      status!=="connected" || entry.platformStatus!=="active")
    return {...out,status:"account-unverified"};
  const query={accountId,platform:route.platform,limit:1};
  const comments=summarizePage(await getJson("comments/posts",{...query,minComments:1,sort:"created-desc"},auth.key,fetcher),accountId,route.platform);
  // Skip further calls for this connection on rate limit.
  const dm=dmPlatforms.has(route.platform)
    ? (comments.status==="http-429"?{status:"rate-limited"}:summarizePage(await getJson("conversations",{...query,status:"active",folder:"inbox",sort:"last-message-desc"},auth.key,fetcher),accountId,route.platform))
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
