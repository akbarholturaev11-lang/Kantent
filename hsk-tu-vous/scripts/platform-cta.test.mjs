import test from "node:test";
import assert from "node:assert/strict";
import { getActiveCtaCorrections, readCtaLab } from "./cta-lab.mjs";
import { withLanguage } from "./language-context.mjs";
import {
  CTA_PLATFORMS,
  getPlatformCtaStatus,
  preparePlatformCtaDraft,
  validatePlatformCtaConfig,
} from "./platform-cta.mjs";

const lab = await readCtaLab();
const baseEpisode = {
  id: "test-cta-episode",
  cta: lab.offer.canonicalRussian,
  scenes: [
    { id: "hook", kind: "hook", narration: "Начнём урок.", durationFrames: 90 },
    {
      id: "cta",
      kind: "cta",
      narration: lab.offer.canonicalRussian,
      headline: "Approved HSK AI CTA",
      visualBeats: [{ hero: "ПРОФИЛЬ", syncCueText: "Зайди" }],
    },
  ],
  audioSrc: "generated/voice.mp3",
  voiceTextHash: "old-script-hash",
  captions: [{ text: "Попробуй", startMs: 0, endMs: 100 }],
  ctaExperiment: { id: "immutable-instagram-record" },
  publishingStatus: "owner-approved-for-zernio-publishing",
};

test("four video platform entries expose safe CTA states", () => {
  assert.deepEqual(CTA_PLATFORMS, ["instagram", "youtube", "tiktok", "facebook"]);
  assert.deepEqual(validatePlatformCtaConfig(lab), []);
  assert.equal(getPlatformCtaStatus(lab, "instagram").readyForRendering, true);
  const tiktok = getPlatformCtaStatus(lab, "tiktok");
  assert.equal(tiktok.status, "approved");
  assert.equal(tiktok.readyForDraft, true, "Owner-approved AI-install-help CTA may be previewed locally");
  assert.equal(tiktok.readyForRendering, true, "Owner authorization permits a language-specific TikTok CTA render");
  assert.equal(tiktok.copy, lab.platformVariants.tiktok.canonicalRussian);
  assert.equal(tiktok.deliveryMode, "ai-install-guide");
  assert.deepEqual(tiktok.missing, []);
  assert.equal(tiktok.publishingAuthorized, true);
  const youtube = getPlatformCtaStatus(lab, "youtube");
  assert.equal(youtube.status, "approved");
  assert.equal(youtube.readyForDraft, true);
  assert.equal(youtube.readyForRendering, true);
  assert.equal(youtube.copy, lab.offer.canonicalRussian);
  assert.equal(youtube.copySource, "content/cta-lab.json#offer.canonicalRussian");
  assert.equal(youtube.publishingAuthorized, true);
  const facebook = getPlatformCtaStatus(lab, "facebook");
  assert.equal(facebook.status, "approved");
  assert.equal(facebook.readyForRendering, true);
  assert.equal(facebook.copy, lab.offer.canonicalRussian);
  assert.equal(facebook.publishingAuthorized, true);
});

test("Tajik TikTok uses only its translated CTA source and the current rule chain", async () => {
  const tajikLab = await withLanguage("tg", () => readCtaLab());
  const state = getPlatformCtaStatus(tajikLab, "tiktok");
  assert.equal(
    state.copy,
    "Танҳо аз зеҳни сунъие, ки истифода мебаред, пурсед: «Чӣ тавр барномаи HSK AI-ро аз сайти hskai.app насб кунам?»",
  );
  assert.notEqual(state.copy, getPlatformCtaStatus(lab, "tiktok").copy);
  assert.equal(
    state.copySource,
    "content/locales/tg/cta-lab.json#platformVariants.tiktok.canonicalRussian",
  );
  assert.equal(state.readyForRendering, true);
  const activeIds = new Set(
    getActiveCtaCorrections(lab, { formatId: "tiktok-ai-install" })
      .map(({ id }) => id),
  );
  assert.equal(activeIds.has("cta-correction-0012"), false);
  assert.equal(activeIds.has("cta-correction-0013"), false);
  assert.equal(activeIds.has("cta-correction-0014"), false);
  assert.equal(activeIds.has("cta-correction-0015"), false);
  assert.equal(activeIds.has("cta-correction-0016"), false);
  assert.equal(activeIds.has("cta-correction-0018"), true);
  assert.equal(activeIds.has("cta-correction-0020"), true);
});

test("Instagram CTA copy is centrally read from offer and not duplicated", () => {
  const state = getPlatformCtaStatus(lab, "instagram");
  assert.equal(state.copy, lab.offer.canonicalRussian);
  assert.equal(state.copySource, "content/cta-lab.json#offer.canonicalRussian");
  assert.equal(lab.platformVariants.instagram.canonicalRussian, undefined);
  const retained = preparePlatformCtaDraft(baseEpisode, lab, "instagram");
  assert.deepEqual(retained, baseEpisode);
  assert.notEqual(retained, baseEpisode);
});

test("approved TikTok preview uses its own spoken CTA and remains behind the exact publication gate", () => {
  const draft = preparePlatformCtaDraft(baseEpisode, lab, "tiktok");
  assert.equal(draft.ctaPlatform, "tiktok");
  assert.equal(draft.cta, lab.platformVariants.tiktok.canonicalRussian);
  assert.notEqual(draft.cta, lab.offer.canonicalRussian);
  assert.deepEqual(draft.scenes.at(-1).visualBeats, lab.platformVariants.tiktok.sceneTemplate.visualBeats);
  assert.equal(draft.audioSrc, undefined, "Different TikTok narration must invalidate earlier voice");
  assert.equal(draft.voiceTextHash, undefined);
  assert.equal(draft.captionSource, "pending-gemini-generation");
  assert.equal(draft.ctaExperiment, undefined, "TikTok requires a distinct CTA version");
  assert.equal(draft.publishingStatus, "pending-owner-review");
  assert.equal(getPlatformCtaStatus(lab, "tiktok").publishingAuthorized, true);
  assert.equal(baseEpisode.cta, lab.offer.canonicalRussian, "Source remains unchanged");
});

test("YouTube reuses Instagram copy and changes only the two supplied «сюда» screenshot frames", () => {
  const state = getPlatformCtaStatus(lab, "youtube");
  const instagram = lab.platformVariants.instagram.sceneTemplate;
  const youtube = lab.platformVariants.youtube.sceneTemplate;
  assert.equal(state.copy, lab.offer.canonicalRussian);
  assert.equal(lab.platformVariants.youtube.canonicalRussian, undefined);
  assert.equal(youtube.headline, instagram.headline);
  assert.equal(youtube.screenCaption, instagram.screenCaption);
  assert.equal(youtube.durationSec, instagram.durationSec);
  // Owner 2026-12-07: «Жми сюда, сюда и сюда» — beat 1 points at the channel
  // name, beats 2-3 show the supplied screenshots, beat 4 closes on HSK AI.
  for (const index of [0, 1, 4]) assert.deepEqual(youtube.visualBeats[index], instagram.visualBeats[index]);
  for (const index of [2, 3]) {
    const omitFrame = ({ screenImage, screenImageWidthPx, screenImageHeightPx, screenHighlight, ...rest }) => rest;
    assert.deepEqual(omitFrame(youtube.visualBeats[index]), omitFrame(instagram.visualBeats[index]));
  }
  assert.equal(youtube.visualBeats[2].screenImage, "cta/youtube-telegram-profile.jpg");
  assert.equal(youtube.visualBeats[3].screenImage, "cta/youtube-open-link-browser.jpg");
  assert.equal(youtube.visualBeats.filter((beat) => beat.syncCueText === "сюда").length, 3);
  const draft = preparePlatformCtaDraft(baseEpisode, lab, "youtube");
  assert.equal(draft.cta, lab.offer.canonicalRussian);
  assert.equal(draft.ctaPlatform, "youtube");
  assert.equal(draft.scenes.find((scene) => scene.kind === "cta").narration, lab.offer.canonicalRussian);
  assert.equal(draft.audioSrc, baseEpisode.audioSrc);
  assert.equal(draft.voiceTextHash, baseEpisode.voiceTextHash);
  assert.deepEqual(draft.captions, baseEpisode.captions);
  assert.equal(draft.scenes[0].durationFrames, baseEpisode.scenes[0].durationFrames);
  assert.equal(draft.ctaExperiment, undefined);
  assert.equal(draft.publishingStatus, "pending-owner-review");
});

test("Facebook reuses the language offer with a separate cue-synced no-UI ending", () => {
  const draft = preparePlatformCtaDraft(baseEpisode, lab, "facebook");
  const scene = draft.scenes.find((item) => item.kind === "cta");
  assert.equal(draft.cta, lab.offer.canonicalRussian);
  assert.equal(draft.ctaPlatform, "facebook");
  assert.equal(scene.narration, lab.offer.canonicalRussian);
  assert.ok(scene.visualBeats.length > 0);
  assert.ok(scene.visualBeats.every((beat) => beat.syncCueText));
  assert.ok(scene.visualBeats.every((beat) => !beat.screenImage));
  assert.equal(draft.audioSrc, baseEpisode.audioSrc);
  assert.deepEqual(draft.captions, baseEpisode.captions);
  assert.equal(draft.ctaExperiment, undefined, "Facebook needs its own exact CTA registration");
});

test("TikTok keyword auto-DM requires actual verification before approval", () => {
  const staged = structuredClone(lab);
  staged.platformVariants.tiktok = {
    ...staged.platformVariants.tiktok,
    status: "approved",
    deliveryMode: "keyword-dm",
    canonicalRussian: "Тестовый утверждённый текст",
    headline: "TikTok CTA",
    screenCaption: "TikTok",
    editPlan: "Show a correct direct-message action.",
    visualBeats: [{ hero: "HSK" }],
  };
  assert.ok(validatePlatformCtaConfig(staged).some((e) => e.includes("keyword DM")));
  assert.throws(
    () => getPlatformCtaStatus(staged, "tiktok"),
    /keyword DM cannot be approved/,
  );
  staged.platformVariants.tiktok.automationVerified = true;
  assert.deepEqual(validatePlatformCtaConfig(staged), []);
  const cloned = preparePlatformCtaDraft(baseEpisode, staged, "tiktok");
  assert.equal(cloned.cta, "Тестовый утверждённый текст");
  assert.equal(cloned.scenes.find((s) => s.kind === "cta").narration, cloned.cta);
  assert.equal(cloned.scenes[0].narration, baseEpisode.scenes[0].narration);
  assert.equal(baseEpisode.cta, lab.offer.canonicalRussian);
  assert.equal(cloned.ctaExperiment, undefined);
  assert.equal(cloned.audioSrc, undefined);
  assert.equal(cloned.voiceTextHash, undefined);
  assert.equal(cloned.captions, undefined);
  assert.equal(cloned.captionSource, "pending-gemini-generation");
  assert.equal(cloned.publishingStatus, "pending-owner-review");
  assert.equal(cloned.scenes[0].durationFrames, undefined);
});

test("a platform CTA wording change invalidates shared speech and word timings", () => {
  const staged = structuredClone(lab);
  Object.assign(staged.platformVariants.youtube, {
    copySource: "platform",
    canonicalRussian: "Попробуй HSK AI. Зайди в канал, открой описание и скачай приложение с сайта.",
  });
  const draft = preparePlatformCtaDraft(baseEpisode, staged, "youtube");
  assert.equal(draft.audioSrc, undefined);
  assert.equal(draft.voiceTextHash, undefined);
  assert.equal(draft.captions, undefined);
  assert.equal(draft.captionSource, "pending-gemini-generation");
});

test("approved YouTube CTA can render with matching speech artifacts", () => {
  const staged = structuredClone(lab);
  Object.assign(staged.platformVariants.youtube, {
    status: "approved",
    copySource: "platform",
    deliveryMode: "channel-profile-link",
    canonicalRussian: "Тестовый утверждённый YouTube текст",
    headline: "YouTube CTA",
    screenCaption: "Канал",
    editPlan: "Show validated YouTube link path.",
    visualBeats: [{ hero: "Открой канал" }],
  });
  assert.equal(getPlatformCtaStatus(staged, "youtube").readyForDraft, true);
  assert.equal(getPlatformCtaStatus(staged, "youtube").readyForRendering, true);
  assert.equal(getPlatformCtaStatus(staged, "youtube").publishingAuthorized, true);
  const draft = preparePlatformCtaDraft(baseEpisode, staged, "youtube");
  assert.equal(draft.cta, staged.platformVariants.youtube.canonicalRussian);
});

test("changing the Instagram offer without re-registering does not silently reuse old snapshot", () => {
  const altered = structuredClone(lab);
  altered.offer.canonicalRussian = "Other wording";
  assert.throws(
    () => preparePlatformCtaDraft(baseEpisode, altered, "instagram"),
    /Register a new version/,
  );
});

test("unknown platform and incompletely approved variants fail closed", () => {
  assert.throws(() => getPlatformCtaStatus(lab, "telegram"), /Unsupported/);
  const bad = structuredClone(lab);
  bad.platformVariants.youtube.sceneTemplate = null;
  assert.ok(validatePlatformCtaConfig(bad).length > 0);
});

test("RU Threads lesson CTA is source-bound, invalidates mismatched speech and remains staged",async()=>{
 const state=getPlatformCtaStatus(lab,"threads");
 assert.equal(state.readyForDraft,true);
 assert.equal(state.readyForRendering,true);
 assert.equal(state.deliveryMode,"post-text-link");
 assert.equal(state.postUrl,lab.platformVariants.threads.postUrl);
 const draft=preparePlatformCtaDraft(baseEpisode,lab,"threads");
 assert.equal(draft.ctaPlatform,"threads");
 assert.equal(draft.cta,state.copy);
 assert.equal(draft.audioSrc,undefined);
 assert.equal(draft.captions,undefined);
 assert.equal(baseEpisode.audioSrc,"generated/voice.mp3");
 assert.equal(draft.scenes[0].narration,baseEpisode.scenes[0].narration);
 const {validateCtaEpisode}=await import("./cta-lab.mjs");
 assert.equal(validateCtaEpisode(draft,lab,{requireRegistration:false}).valid,true);
 const wrong=structuredClone(draft);wrong.scenes.at(-1).narration="Напиши комментарий";
 assert.equal(validateCtaEpisode(wrong,lab,{requireRegistration:false}).valid,false);
 const tg=await withLanguage("tg",()=>readCtaLab());
 assert.throws(()=>getPlatformCtaStatus(tg,"threads"),/Unsupported/);
 const bad=structuredClone(lab);bad.platformVariants.threads.postUrl="https://example.invalid/";
 assert.match(validatePlatformCtaConfig(bad).join(" "),/exact download URL/);
});

test("Threads uses the existing separate-ending route only for RU lessons and exact post-text link",async()=>{
 const {assertSeparateCtaReview,threadsLessonPostText}=await import("./platform-cta.mjs");
 const source={...baseEpisode,languageCode:"ru-RU",contentIdentity:{type:"lesson"}};
 const draft=preparePlatformCtaDraft(source,lab,"threads");
 assert.equal(assertSeparateCtaReview(draft,"threads",{variant:true}),true);
 assert.equal(threadsLessonPostText(draft,lab),"Учи китайский на реальных жизненных примерах с HSK AI.\n\n"+lab.platformVariants.threads.postUrl);
 assert.throws(()=>assertSeparateCtaReview({...draft,languageCode:"tg-TJ"},"threads"),/RU lesson/);
 assert.throws(()=>assertSeparateCtaReview({...draft,contentIdentity:{type:"expert"}},"threads"),/RU lesson/);
 assert.throws(()=>assertSeparateCtaReview({...draft,ctaEnding:"advertisement"},"threads"),/RU lesson/);
 assert.throws(()=>assertSeparateCtaReview({...draft,ctaPlatform:"tiktok"},"threads",{variant:true}),/RU lesson/);
 assert.throws(()=>threadsLessonPostText({...draft,cta:"different"},lab),/approved wording/);
});

test("Threads shared endings preserve content goals, no lesson link injection",async()=>{
 const {threadsSharedPostText,usesSeparateCtaVoice}=await import("./platform-cta.mjs");
 const base={languageCode:"ru-RU",caption:"Caption",cta:"Ending"};
 assert.equal(threadsSharedPostText({...base,contentIdentity:{type:"advertisement"}}),"Caption\n\nEnding");
 assert.equal(threadsSharedPostText({...base,kind:"expert",cta:undefined}),"Caption");
 assert.throws(()=>threadsSharedPostText({...base,kind:"expert",caption:"https://hskai.app/download"}),/must not be added/);
 assert.throws(()=>threadsSharedPostText({...base,kind:"expert",caption:"a".repeat(501)}),/500/);
 assert.equal(usesSeparateCtaVoice({...base,contentIdentity:{type:"lesson"}},"threads"),true);
 assert.equal(usesSeparateCtaVoice({...base,contentIdentity:{type:"series-part"}},"threads"),false);
});

test("Threads uses the owner's plain download link until source analytics are implemented",()=>{
 assert.equal(lab.platformVariants.threads.postUrl,"https://hskai.app/download");
 const bad=structuredClone(lab);bad.platformVariants.threads.postUrl+="?utm_source=threads";
 assert.match(validatePlatformCtaConfig(bad).join(" "),/exact download URL/);
});

test("Instagram separate verified keyword offer does not alter shared copy",()=>{
 const draft=structuredClone(lab),variant=draft.platformVariants.instagram;
 Object.assign(variant,{copySource:"platform",deliveryMode:"keyword-dm",canonicalRussian:"Напиши HSK в комментариях, и мы отправим ссылку в личные сообщения!",keyword:"HSK",offerId:"hsk-ai-ru-instagram-hsk-dm-v1",automationVerified:true,sceneTemplate:{...variant.sceneTemplate,screenCaption:"HSK → Direct",visualBeats:[{hero:"HSK",actionIcon:"comment",syncCueText:"комментариях"},{hero:"DIRECT",actionIcon:"direct-message",syncCueText:"личные сообщения"}]}});
 assert.deepEqual(validatePlatformCtaConfig(draft),[]);
 assert.equal(getPlatformCtaStatus(draft,"instagram").copy,variant.canonicalRussian);
 for(const platform of ["youtube","facebook","tiktok","threads"])
  assert.equal(getPlatformCtaStatus(draft,platform).copy,getPlatformCtaStatus(lab,platform).copy);
 variant.automationVerified=false;assert.match(validatePlatformCtaConfig(draft).join(" "),/automation is verified/);
});

test("explicit isolated Instagram candidate preserves active offer and non-Instagram routes",()=>{
 const state=getPlatformCtaStatus(lab,"instagram",{reviewOnly:true});
 assert.equal(state.readyForDraft,true);
 assert.equal(state.readyForRendering,false);
 assert.equal(getPlatformCtaStatus(lab,"instagram").copy,lab.offer.canonicalRussian);
 const root={...baseEpisode,languageCode:"ru-RU",contentIdentity:{type:"lesson"},audioSha256:"a".repeat(64)};
 const candidate=preparePlatformCtaDraft(root,lab,"instagram",{reviewOnly:true});
 assert.equal(candidate.ctaReviewOnly,true);
 assert.equal(candidate.ctaPlatform,"instagram");
 assert.equal(candidate.audioSrc,undefined);
 assert.equal(candidate.audioSha256,undefined);
 assert.equal(root.audioSrc,"generated/voice.mp3");
 assert.equal(candidate.scenes[0].narration,root.scenes[0].narration);
 for(const platform of ["youtube","facebook","tiktok","threads"]){
  const next=preparePlatformCtaDraft(root,lab,platform);
  assert.equal(next.cta,getPlatformCtaStatus(lab,platform).copy);
  if(["tiktok","threads"].includes(platform)){
   assert.equal(next.audioSrc,undefined);assert.equal(next.audioSha256,undefined);
   assert.equal(next.voiceTextHash,undefined);assert.equal(next.captions,undefined);
  }else assert.equal(next.audioSha256,root.audioSha256);
 }
 assert.throws(()=>preparePlatformCtaDraft({...root,kind:"expert"},lab,"instagram",{reviewOnly:true}),/review-only lesson/);
});
test("same-ID TJ Instagram rename unlocks isolated candidate, not active publication",async()=>{
 const tg=await withLanguage("tg",()=>readCtaLab());
 const state=getPlatformCtaStatus(tg,"instagram",{reviewOnly:true});
 assert.equal(state.readyForDraft,true);
 assert.equal(state.readyForRendering,false);
 assert.equal(state.publishingAuthorized,false);
 assert.equal(getPlatformCtaStatus(tg,"instagram").copy,tg.offer.canonicalRussian);
 const root={...baseEpisode,languageCode:"tg-TJ",contentIdentity:{type:"lesson"}};
 const candidate=preparePlatformCtaDraft(root,tg,"instagram",{reviewOnly:true});
 assert.equal(candidate.ctaReviewOnly,true);
 assert.equal(candidate.cta,tg.platformVariants.instagram.reviewVariant.canonicalRussian);
});

test("isolated Instagram candidate cannot bypass account or review-only authorization",async()=>{
 const {validateCtaEpisode}=await import("./cta-lab.mjs");
 const root={...baseEpisode,languageCode:"ru-RU",contentIdentity:{type:"lesson"}};
 const candidate=preparePlatformCtaDraft(root,lab,"instagram",{reviewOnly:true});
 assert.equal(validateCtaEpisode(candidate,lab,{requireRegistration:false}).valid,true);
 for(const change of [{destinationVerified:false},{publishingAuthorized:true},{automationVerified:false}]){
  const altered=structuredClone(lab);Object.assign(altered.platformVariants.instagram.reviewVariant,change);
  assert.equal(validateCtaEpisode(candidate,altered,{requireRegistration:false}).valid,false);
 }
});

test("RU/TJ shared private-message candidate has one creative source and separate account evidence",async()=>{
 for(const locale of ["ru","tg"]){
  const selected=await withLanguage(locale,()=>readCtaLab());
  const source={...baseEpisode,languageCode:locale==="ru"?"ru-RU":"tg-TJ",contentIdentity:{type:"lesson"}};
  const ig=getPlatformCtaStatus(selected,"instagram",{reviewOnly:true}),fb=getPlatformCtaStatus(selected,"facebook",{reviewOnly:true});
  assert.equal(ig.readyForDraft,true);assert.equal(fb.readyForDraft,true);
  assert.equal(ig.copy,fb.copy);assert.equal(ig.copySource,fb.copySource);
  assert.equal(ig.mediaOwner,fb.mediaOwner);
  assert.notEqual(ig.accountEvidence.accountId,fb.accountEvidence.accountId);
  assert.notEqual(ig.accountEvidence.automationId,fb.accountEvidence.automationId);
  assert.notEqual(ig.accountEvidence.downloadUrl,fb.accountEvidence.downloadUrl);
  assert.equal(ig.deliveryVerified,true);assert.equal(fb.deliveryVerified,false);
  assert.equal(ig.deliveryEvidence,"provider-observed");
  assert.equal(fb.deliveryAccepted,true);assert.equal(fb.deliveryEvidence,"owner-confirmation");
  assert.equal(fb.accountEvidence.sent,0);
  assert.equal(fb.accountEvidence.linkClicks,null);
  const stale=structuredClone(selected);
  stale.platformVariants.instagram.reviewVariant.destinations.facebook.ownerDeliveryConfirmation.automationId="0".repeat(24);
  assert.equal(getPlatformCtaStatus(stale,"facebook",{reviewOnly:true}).deliveryAccepted,false);
  assert.equal(fb.readyForRendering,false);assert.equal(fb.publishingAuthorized,false);
  assert.deepEqual(preparePlatformCtaDraft(source,selected,"instagram",{reviewOnly:true}),preparePlatformCtaDraft(source,selected,"facebook",{reviewOnly:true}));
  const bad=structuredClone(selected);bad.platformVariants.instagram.reviewVariant.destinations.facebook.active=false;
  assert.equal(getPlatformCtaStatus(bad,"facebook",{reviewOnly:true}).readyForDraft,false);
  assert.equal(getPlatformCtaStatus(bad,"instagram",{reviewOnly:true}).readyForDraft,false);
  const mismatch=structuredClone(selected);
  mismatch.platformVariants.instagram.reviewVariant.destinations.facebook.accountId=ig.accountEvidence.accountId;
  assert.equal(getPlatformCtaStatus(mismatch,"facebook",{reviewOnly:true}).readyForDraft,false);
  assert.equal(getPlatformCtaStatus(selected,"facebook").copy,selected.offer.canonicalRussian);
 }
});

test("TJ shared keyword CTA uses owner-approved conversational words and exact ordered cues", async()=>{
 const tg=await withLanguage("tg",()=>readCtaLab());
 const shared=tg.platformVariants.instagram.reviewVariant;
 assert.equal(shared.canonicalRussian,"Дар комментария «HSK» навис, ссылкаи барномаро ба личка мефиристем!");
 assert.deepEqual(shared.sceneTemplate.visualBeats.map(b=>b.syncCueText),["комментария","личка"]);
 assert.equal(shared.sceneTemplate.screenCaption,"HSK → личка");
 assert.equal(tg.platformVariants.facebook.reviewVariant.source,"platformVariants.instagram.reviewVariant");
});

test("unified comment CTA (2026-12-14+) disables legacy shared DM and separate voices while preparing IG/YT/TT/FB and no-CTA Threads", async()=>{
 const {sharedPrivateMessageProductionEnabled,threadsNoCtaPostText,usesSeparateCtaVoice}=await import("./platform-cta.mjs");
 for (const [lang, code, expectedCopy, expectedWord] of [
   ["ru", "ru-RU", "Напиши «HSK» в комментариях — отправлю ссылку.", "ссылку"],
   ["tg", "tg-TJ", "Дар комментария «HSK» навис — ссылкаро мефиристам.", "ссылкаро"],
   ["uz", "uz-UZ", "Kommentga «HSK» deb yoz — havolani tashlab beraman.", "havolani"],
 ]) {
   const currentLab = await withLanguage(lang, () => readCtaLab());
   const unifiedBase = {
     id: `unified-test-${lang}`,
     date: "2026-12-14",
     languageCode: code,
     title: "HSK 1",
     caption: "Учи китайский каждый день",
     hashtags: ["#китайский"],
     contentIdentity: { type: "lesson", language: lang },
     audioSrc: "generated/voice.mp3",
     audioSha256: "a".repeat(64),
     audioDurationMs: 12000,
     voiceTextHash: "b".repeat(64),
     captionSource: "gemini-word-timestamps",
     captions: [
       { text: "Урок", startMs: 0, endMs: 5000 },
       { text: "HSK", startMs: 8000, endMs: 11800 },
     ],
     cta: expectedCopy,
     ctaMode: "unified-comment-hsk",
     ctaPlatform: "instagram",
     scenes: [
       { id: "hook", kind: "hook", durationFrames: 120, durationSec: 4, narration: "Привет" },
       { id: "lesson", kind: "lesson", durationFrames: 120, durationSec: 4, narration: "Слово" },
       { id: "cta", kind: "cta", durationFrames: 120, durationSec: 4, narration: expectedCopy, headline: "H", screenCaption: "S", editPlan: "E", visualBeats: currentLab.contentTypeEndings.unifiedCommentCta.sceneTemplate.visualBeats },
     ],
   };
   assert.ok(expectedCopy.includes(expectedWord));
   assert.equal(sharedPrivateMessageProductionEnabled(currentLab, unifiedBase), false);
   assert.equal(usesSeparateCtaVoice(unifiedBase, "tiktok", currentLab), false);
   assert.equal(usesSeparateCtaVoice(unifiedBase, "threads", currentLab), false);
   for (const p of ["instagram", "youtube", "tiktok", "facebook"]) {
     const variant = preparePlatformCtaDraft(unifiedBase, currentLab, p);
     assert.equal(variant.cta, expectedCopy);
     assert.equal(variant.ctaPlatform, p);
     assert.equal(variant.ctaMode, "unified-comment-hsk");
     assert.equal(variant.audioSha256, unifiedBase.audioSha256);
     assert.equal(variant.captions.length, 2);
   }
   if (lang === "ru") {
     const threads = preparePlatformCtaDraft(unifiedBase, currentLab, "threads");
     assert.equal(threads.endingPolicy, "no-cta");
     assert.equal(threads.threadsNoVideoCta, true);
     assert.equal(threads.ctaMode, "unified-comment-hsk");
     assert.equal(threads.cta, undefined);
     assert.equal(threads.scenes.length, 2);
     assert.equal(threads.audioTrimAfterFrames, 240);
     assert.equal(threads.audioDurationMs, 8000);
     assert.deepEqual(threads.captions, [{ text: "Урок", startMs: 0, endMs: 5000 }]);
     const postBody = threadsNoCtaPostText(threads, currentLab);
     assert.ok(postBody.includes("https://hskai.app/download"));
     assert.ok(postBody.includes("сайте"));
   }
 }
});
