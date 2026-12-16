import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../content/",import.meta.url));
const news=JSON.parse(fs.readFileSync(root+"telegram-agent.json","utf8"));
const routes=JSON.parse(fs.readFileSync(root+"publication-destinations.json","utf8"));

test("three-day agent and original Telegram authorization are preserved",()=>{
  assert.equal(news.schedule.automationId,"6b229d443bcc8191a63682727b8c9010");
  assert.equal(routes.newsPhotoDestinations.externalScheduledTaskId,news.schedule.automationId);
  assert.ok(news.socialNewsDistribution.scheduleOwner.includes(news.schedule.automationId));
  assert.equal(news.schedule.everyDays,3);
  assert.equal(news.schedule.timezone,"Asia/Shanghai");
  assert.equal(news.schedule.startLocalTime,"18:00");
  assert.equal(news.source.repository,"akbarholturaev11-lang/HSK-AI-Bot");
  assert.equal(news.source.branch,"main");
  assert.equal(news.source.lookbackDays,3);
  assert.equal(news.channel.account,"@hskaiapp");
  assert.equal(news.channel.accountId,"6ae1661bf80a20df8f31158e");
  assert.equal(news.channel.allowVideo,false);
  assert.equal(news.output.noApprovalNeeded,true);
  assert.equal(news.output.image.ratio,"4:3");
  assert.equal(news.output.image.required,true);
  assert.equal(news.output.image.mediaHosting.fileRequirements.mustBeGenuineBinary,true);
});

test("static photo news preserves the four originals and the three Dec 10 additions",()=>{
  const d=news.socialNewsDistribution;
  assert.equal(d.postType,"photo-feed-post");
  assert.equal(d.perPostOwnerApprovalRequired,false);
  const expected=[
    ["telegram","tg","@hskaiapp","6ae1661bf80a20df8f31158e","tiktok-telegram"],
    ["instagram","ru","@hskai.app","6a411e989d9472faae10a430","ru-primary"],
    ["instagram","tg","@hskai.tj","6ae0f16205fd6f5357f8503d","tg-primary"],
    ["facebook","tg","Akbarholturaev","6ae161de384955d3b3ff194b","tiktok-facebook"],
    ["instagram","uz","@hskai.uz","6b1a511951d03445f9fe0cc4","uz-instagram-tiktok"],
    ["facebook","ru","HSK AI","6b145428ebb2edc0b5789da6","ru-facebook-threads"],
    ["threads","ru","@hskai.app","6b0e4c4607c1f06a91c319ed","ru-facebook-threads"],
  ];
  const targets=routes.newsPhotoDestinations.targets;
  assert.equal(targets.length,expected.length);
  assert.equal(d.destinations.length,6);
  for(const [platform,language,account,id,group] of expected){
    const t=targets.filter(x=>x.platform===platform&&x.language===language);
    assert.equal(t.length,1);
    assert.equal(t[0].account,account);
    assert.equal(t[0].verifiedAccountId,id);
    assert.equal(t[0].credentialGroup,group);
    assert.equal(t[0].photoWithCaption,true);
    if(platform!=="telegram"){
      const detail=d.destinations.find(x=>x.platform===platform&&x.languageCode===language);
      assert.equal(detail?.account,account);
      assert.equal(detail?.accountId,id);
      assert.equal(detail?.credentialGroup,group);
      assert.equal(routes.videoDestinations[language].platforms[platform].verifiedAccountId,id);
    }
  }
  assert.equal(targets.filter(x=>x.platform==="facebook"&&x.language==="ru").length,1);
  assert.deepEqual(d.expandedOwnerAuthorization,routes.newsPhotoDestinations.expandedOwnerAuthorization);
  assert.equal(d.expandedOwnerAuthorization.date,"2026-12-10");
  assert.equal(targets.filter(x=>/tiktok|youtube/.test(x.platform)).length,0);
});

test("video scheduling and static-news authorization remain separately scoped",()=>{
  assert.equal(routes.videoDestinations.ru.platforms.facebook.zernioPublishingAuthorized,true);
  assert.equal(routes.videoDestinations.ru.platforms.facebook.weeklyStandingApproval,true);
  assert.equal(routes.videoDestinations.tg.platforms.facebook.zernioPublishingAuthorized,true);
  assert.equal(routes.videoDestinations.tg.platforms.tiktok.account,"@hskai.tj");
  assert.equal(routes.videoDestinations.tg.platforms.tiktok.verifiedAccountId,"6ae16064ecf91092adba7d68");
  assert.equal(routes.videoDestinations.ru.platforms.instagram.account,"@hskai.app");
  assert.equal(routes.videoDestinations.tg.platforms.instagram.account,"@hskai.tj");
  assert.equal(news.socialNewsDistribution.videoPolicy.includes("owner-approval gates"),true);
  assert.equal(routes.newsPhotoDestinations.excluded.some(x=>x.includes("video")),true);
  // Dec 13 weekly VIDEO approval is independent of Dec 10 photo news.
  for(const platform of ["instagram","tiktok"])assert.equal(routes.videoDestinations.uz.platforms[platform].weeklyStandingApproval,true);
});

test("Threads static news is Russian only under the Dec 10 task authorization",()=>{
 assert.equal(routes.videoDestinations.ru.platforms.threads.zernioPublishingAuthorized,true);
 assert.equal(routes.videoDestinations.ru.platforms.threads.weeklyStandingApproval,true);
 assert.equal(routes.videoDestinations.tg.platforms.threads,undefined);
 assert.deepEqual(routes.newsPhotoDestinations.targets.filter(x=>x.platform==="threads").map(x=>x.language),["ru"]);
});

test("website-first handoff preserves exact public release identity and locale",()=>{
  const policy=news.source.websiteFirst;
  assert.equal(policy.mode,"website-first");
  assert.equal(policy.origin,"https://hskai.app");
  assert.deepEqual(policy.newsIndexes,{ru:"/ru/news/",uz:"/uz/news/",tg:"/tj/news/"});
  assert.deepEqual(policy.localePathCodes,{ru:"ru",uz:"uz",tg:"tj"});
  assert.equal(policy.catalogPath,"localization/public_site/content.py");
  assert.equal(policy.catalogName,"PUBLIC_RELEASES");
  assert.match(policy.eligibility,/hsk-ai-google-play-first-public-release-66/);
  assert.match(policy.eligibility,/matching live localized article/);
  assert.equal(policy.articlePathTemplate,"/{locale}/news/{date}-{id}/");
  assert.equal(policy.minorReleaseNotes,"/release-notes/");
  assert.match(policy.activationGate,/Do not merge/);
  assert.match(policy.eligibility,/major/);
  assert.match(policy.readback,/HTTP 200/);
  assert.match(policy.readback,/self canonical/);
  assert.match(policy.readback,/noindex/);
  assert.match(policy.dedupe,/pre-cutover|old pre-cutover/);
  assert.match(policy.failure,/fail closed/);
  assert.match(policy.caption,/No link to English notes/);
  assert.match(routes.newsPhotoDestinations.delivery,/source.websiteFirst/);
  assert.deepEqual(routes.newsPhotoDestinations.targets.filter(t=>t.language==="uz").map(t=>t.platform),["instagram"]);
});

test("approved short acquisition mapping is staged without changing live CTA or news routes",()=>{
  const policy=routes.shortSocialAcquisition;
  assert.equal(policy.status,"staged-not-live");
  assert.equal(policy.origin,"https://hskai.app");
  assert.deepEqual(policy.platformPaths,{instagram:"insta",tiktok:"tiktok",youtube:"yt",facebook:"fb",threads:"threads",telegram:"tg"});
  assert.deepEqual(policy.languageSuffixes,{ru:"",tg:"/tj",uz:"/uz"});
  assert.equal(policy.professionalSuffix,"/pro");
  assert.deepEqual(policy.professionalPlatforms,["instagram","tiktok"]);
  const aliases=[];
  for(const [platform,path] of Object.entries(policy.platformPaths)){
    for(const suffix of Object.values(policy.languageSuffixes)){
      aliases.push("/"+path+suffix);
      if(policy.professionalPlatforms.includes(platform))aliases.push("/"+path+suffix+policy.professionalSuffix);
    }
  }
  assert.equal(new Set(aliases).size,24);
  for(const path of ["/insta","/insta/tj","/insta/uz","/insta/pro","/tiktok/tj/pro","/threads","/tg/tj"])assert.ok(aliases.includes(path));
  assert.ok(aliases.every(path=>!path.includes("/ru")));
  assert.match(policy.activationGate,/existing URLs/);
  assert.match(policy.activationGate,/actual delivery again/);
  assert.match(policy.newsLinks,/localized article URL/);
  assert.equal(routes.newsPhotoDestinations.targets.length,7);
});

test("pre-cutover Play posts block duplicate news on six exact destinations only",()=>{
  const {dedupe,priorPublications}=news.source.websiteFirst;
  assert.match(dedupe,/priorPublications/);
  assert.match(dedupe,/if uncertain, skip/);
  const receipts=new Map(priorPublications.map(p=>[p.accountId,p]));
  assert.equal(receipts.size,6);
  assert.equal(priorPublications.length,receipts.size);
  const hosts={telegram:"t.me",instagram:"www.instagram.com",facebook:"www.facebook.com",threads:"www.threads.com"};
  const urls=new Set();
  for(const {platform,language,verifiedAccountId} of routes.newsPhotoDestinations.targets){
    const receipt=receipts.get(verifiedAccountId);
    if(platform==="facebook" && language==="ru"){
      assert.equal(receipt,undefined); // Unknown, not a send instruction.
      continue;
    }
    assert.equal(receipt.releaseId,"hsk-ai-google-play-first-public-release-66");
    assert.equal(new Date(receipt.publishedAt).toISOString().slice(0,10),"2026-12-10");
    const url=new URL(receipt.postUrl);
    assert.equal(url.origin,"https://"+hosts[platform]);
    assert.ok(url.pathname.length>1);
    urls.add(url.href);
  }
  assert.equal(urls.size,receipts.size);
});
