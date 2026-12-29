import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  activeLanguage,
  assertLocalizedLessonSource,
  configuredLanguageCodes,
  configuredLanguages,
  ctaSourceHash,
  generatedVoicePath,
  languageFromCode,
  languageSettings,
  lessonSourceHash,
  withLanguage,
} from "./language-context.mjs";
import { requestedLanguages } from "./bilingual-production.mjs";
import {
  normalizeEpisode,
  readVoiceProfile,
  requireApprovedVoiceProfile,
  reviewDir,
  validateEpisode,
  PROJECT_ROOT,
} from "./lib.mjs";
import { readCtaLab, validateCtaEpisode, pointerRoute } from "./cta-lab.mjs";
import { getPlatformCtaStatus, validatePlatformCtaConfig } from "./platform-cta.mjs";
import { seriesPartWithoutCta, seriesPartEndLine } from "./cta-endings.mjs";
import { prepareExportEpisodes } from "./platform-exports.mjs";
import { normalizeVoiceToken, voiceTranscriptionLanguages, authorizeUzbekPrimarySample } from "./voice-language.mjs";
import { shouldUseWhisperStt, whisperLanguageCode, resolveVoiceTranscriptionTransport } from "./whisper-stt.mjs";
import { alignSpokenTokens, buildHanziReadings, createSpokenMatcher, uzbekSpellingFold } from "./spoken-token-match.mjs";
import { timedNearMiss } from "./gemini-word-recovery.mjs";
import { normToken, findCue } from "./live-event-plan.mjs";
import { FISH_AUDIO_FREE_TTS_MODELS } from "./openrouter-voice.mjs";
import { resolveExpertCandidate, requireExpertVoiceReview } from "./expert-voice.mjs";
import { verifyExpertAudition } from "./expert-audition.mjs";
import { assertExpertSource, expertSourceIdentity } from "./expert-source.mjs";
import { compileExpertShots, EXPERT_STYLE } from "./expert-presentation.mjs";
import { splitExpertLanguages, inspectExpertWeeklyReadiness } from "./today-formats.mjs";
import { enabledVideoPlatforms, reviewVideoPlatforms, zernioTargetAccount, assertZernioPublishingAuthorized, zernioRoute, credentialReadiness } from "./video-credentials.mjs";
import { validateApprovedIntent } from "./zernio-publication-core.mjs";
import { sourceHash } from "./content-attribution.mjs";
import { createServer } from "./mcp-server.mjs";

const calendar = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "content/calendar.json"), "utf8"));
const visualSystem = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "content/visual-system.json"), "utf8"));
const autopilot = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "content/weekly-autopilot.json"), "utf8"));
const ruCta = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "content/cta-lab.json"), "utf8"));
const tgCta = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "content/locales/tg/cta-lab.json"), "utf8"));

test("Uzbek is configured in staged mode without disrupting RU/TJ default production or TG hashes", () => {
  assert.deepEqual(configuredLanguages(), ["ru", "tg", "uz"]);
  assert.deepEqual(configuredLanguageCodes(), ["ru-RU", "tg-TJ", "uz-UZ"]);
  assert.equal(languageFromCode("uz-UZ"), "uz");
  assert.deepEqual(requestedLanguages(), ["ru", "tg"]);
  assert.deepEqual(requestedLanguages("uz"), ["uz"]);

  withLanguage("uz", () => {
    const s = languageSettings();
    assert.equal(activeLanguage(), "uz");
    assert.equal(s.languageCode, "uz-UZ");
    assert.equal(s.contentRoot, path.join(PROJECT_ROOT, "content/locales/uz"));
    assert.equal(generatedVoicePath("demo-lesson"), "generated/uz/demo-lesson");
    assert.equal(generatedVoicePath("speaking-cafe-example"), "generated/promos/speaking-cafe-example/uz");
    assert.equal(reviewDir("demo-lesson"), path.join(PROJECT_ROOT, "review/demo-lesson/uz"));
  });

  // Legacy TG localization binding hash remains intact.
  assert.equal(tgCta.localization.sourceHash, ctaSourceHash(ruCta));
});

test("Uzbek voice profile uses free Fish Audio candidate + fail-closed gate until owner approval", async () => {
  await withLanguage("uz", async () => {
    const profile = await readVoiceProfile();
    assert.equal(profile.locale, "uz-UZ");
    assert.equal(profile.provider, "openrouter-fish-audio");
    assert.equal(profile.transport, "openrouter");
    assert.ok(FISH_AUDIO_FREE_TTS_MODELS.has(profile.ttsModel));
    assert.equal(profile.status, "approved");
    assert.equal(profile.voiceName, "0725e335143c43bd8650b7d858c3badb");
    assert.equal(profile.sampleEpisodeId, "xiang-vs-yao-order-20261211");
    assert.equal(profile.approval?.approvedBy, "owner");
    assert.match(profile.approval?.audioSha256 ?? "", /^[a-f0-9]{64}$/);
    assert.match(profile.approval?.captionsSha256 ?? "", /^[a-f0-9]{64}$/);
    const approvedLessonProfile = await requireApprovedVoiceProfile("demo-lesson");
    assert.equal(approvedLessonProfile.voiceName, "0725e335143c43bd8650b7d858c3badb");
  });

  assert.deepEqual(voiceTranscriptionLanguages({ locale: "uz-UZ" }), ["uz-UZ", "zh-CN"]);
  assert.equal(whisperLanguageCode("uz-UZ"), "uz");
  const existingFile = fileURLToPath(import.meta.url);
  assert.equal(
    shouldUseWhisperStt({ locale: "uz-UZ", env: { HSK_AI_WHISPER_BIN: process.execPath, HSK_AI_WHISPER_MODEL: existingFile } }),
    true,
  );
  assert.equal(
    shouldUseWhisperStt({ locale: "uz-UZ", env: { HSK_AI_WHISPER_BIN: process.execPath, HSK_AI_WHISPER_MODEL: existingFile, HSK_AI_UZ_STT_PROVIDER: "gemini" } }),
    false,
  );
});

test("Uzbek token matching handles Latin apostrophes, Whisper Cyrillic splits, and Hanzi", () => {
  assert.equal(normalizeVoiceToken("O‘zbekiston", "uz-UZ"), normalizeVoiceToken("o'zbekiston", "uz-UZ"));
  assert.equal(findCue([{ text: "Oʻzbek" }, { text: "tili" }], "o‘zbek")?.start, 0);
  assert.equal(normToken("Oʻzbekcha"), "ozbekcha");

  const readings = buildHanziReadings([{ hanzi: "茶", pinyin: "chá" }]);
  const match = createSpokenMatcher({ locale: "uz-UZ", readings });
  const expected = [{ text: "O‘zbekcha", han: false }, { text: "茶", han: true }, { text: "ni", han: false }, { text: "o‘rgan", han: false }];
  const heard = [
    { text: "ўзбекча", startMs: 10, endMs: 400 },
    { text: "茶", startMs: 420, endMs: 700 },
    { text: "ni", startMs: 710, endMs: 850 },
    { text: "o", startMs: 860, endMs: 920 },
    { text: "rgan", startMs: 920, endMs: 1200 },
  ];
  const result = alignSpokenTokens(expected, heard, match);
  assert.equal(result.aligned?.length, 4);
  assert.equal(match("kitob", "daftar"), false);
  // Real Whisper uz-UZ Turkic diacritics & Kazakh-script variants observed on Fish Audio audio.
  assert.equal(match("aytishni", "aytişni"), true);
  assert.equal(uzbekSpellingFold("бұны"), "buni");
  assert.equal(timedNearMiss("javobiga", "javobege"), "letter");
  assert.equal(timedNearMiss("so‘ziga", "sözüge"), "letter");
  assert.equal(timedNearMiss("javobiga", "savoliga"), null);
  assert.equal(timedNearMiss("maktab", "daftar"), null);
  assert.equal(timedNearMiss("ishlash", "eshiti"), null);
});

test("All 4 Uzbek content formats (lesson, ad, series-part, expert) plan and export cleanly in Latin", async () => {
  await withLanguage("uz", async () => {
    const uzLab = await readCtaLab();
    assert.deepEqual(validatePlatformCtaConfig(uzLab), []);
    assert.equal(pointerRoute(uzLab.offer.canonicalRussian, "uz-UZ"), true);
    assert.equal(getPlatformCtaStatus(uzLab, "tiktok").readyForRendering, true);

    // Format 1: Lesson normalization, validation, and 4-platform exports (without TikTok voice call)
    const canonical = { id: "demo-uz", date: "2026-12-10", title: "Demo RU" };
    const { title: _ruTitle, ...canonicalWithoutTitle } = canonical;
    const uzSource = {
      ...canonicalWithoutTitle,
      languageCode: "uz-UZ",
      localization: { language: "uz", sourceEpisodeId: canonical.id, sourceHash: lessonSourceHash(canonical) },
      titleUz: "Choy buyurtma qilish",
      scenes: [
        { id: "hook", kind: "hook", headlineUz: "Xitoy tilida choy", narrationUz: "Xitoycha choy qanday so‘raladi?", durationFrames: 90, cards: [{ hanzi: "茶", pinyin: "chá", meaningUz: "choy" }] },
        { id: "rule", kind: "rule", headlineUz: "Iborasi", narrationUz: "Oddiy qilib 我要喝茶 deng.", durationFrames: 90, cards: [] },
        { id: "cta", kind: "cta", headlineUz: "HSK AI", narration: uzLab.offer.canonicalRussian, durationFrames: 90, cards: [] },
      ],
    };
    assert.doesNotThrow(() => assertLocalizedLessonSource(uzSource, canonical, "uz"));
    normalizeEpisode(uzSource);
    assert.equal(uzSource.title, "Choy buyurtma qilish");
    assert.equal(uzSource.scenes[0].cards[0].meaning, "choy");

    const lessonBase = {
      id: "demo-uz",
      kind: "lesson",
      date: "2026-12-10",
      languageCode: "uz-UZ",
      contentIdentity: { id: "demo-uz", type: "lesson", language: "uz", sourceHash: "a".repeat(64) },
      title: "Choy",
      caption: "Choy buyurtma qilish",
      cta: uzLab.offer.canonicalRussian,
      captionSource: "gemini-word-timestamps",
      voiceProvider: "openrouter-fish-audio",
      voiceProfileId: "uz-test-v1",
      audioSrc: "generated/uz/demo-uz/voice.mp3",
      audioDurationMs: 6000,
      captions: [{ text: "Sinov", startMs: 0, endMs: 500 }],
      hookExperiment: {
        id: "demo-uz-hook-v1",
        formatId: "question",
        hypothesis: "Question hooks in Uzbek hold attention cleanly on lesson starts.",
        primaryMetric: "three-second-hold-rate",
        fallbackMetric: "average-watch-ratio",
        registeredAt: "2026-12-08",
      },
      scenes: [
        { id: "hook", kind: "hook", headline: "Choy", narration: "Xitoycha choy qanday aytiladi?", startMs: 0, durationMs: 2000, endMs: 2000, durationFrames: 60, cards: [] },
        { id: "explain", kind: "explain", headline: "Misol", narration: "茶 — bu choy degani.", startMs: 2000, durationMs: 2000, endMs: 4000, durationFrames: 60, cards: [] },
        { id: "cta", kind: "cta", headline: "HSK AI", narration: uzLab.offer.canonicalRussian, startMs: 4000, durationMs: 2000, endMs: 6000, durationFrames: 60, visualBeats: uzLab.platformVariants.instagram.sceneTemplate.visualBeats, cards: [] },
      ],
    };
    lessonBase.voiceTextHash = "b".repeat(64);
    assert.doesNotThrow(() => validateEpisode(lessonBase));
    assert.equal(validateCtaEpisode(lessonBase, uzLab, { requireRegistration: false }).valid, true);

    // Format 2: Advertisement brand ending
    const adEpisode = {
      ...lessonBase,
      kind: "advertisement",
      contentIdentity: { id: "demo-uz", type: "advertisement", language: "uz", sourceHash: "a".repeat(64) },
      ctaEnding: "advertisement",
      cta: uzLab.contentTypeEndings.endings.advertisement.copy,
      scenes: [
        ...lessonBase.scenes.slice(0, 2),
        { ...uzLab.contentTypeEndings.endings.advertisement.sceneTemplate, narration: uzLab.contentTypeEndings.endings.advertisement.copy, startMs: 4000, endMs: 6000, durationFrames: 60 },
      ],
    };
    assert.equal(validateCtaEpisode(adEpisode, uzLab, { requireRegistration: false }).valid, true);

    // Format 3: CTA-free Series part
    assert.equal(seriesPartWithoutCta(uzLab, { contentType: "series-part", date: "2026-12-10" }), true);
    assert.equal(seriesPartEndLine(uzLab, 1), "1-qism tugadi");
    const seriesEpisode = {
      id: "demo-series-uz",
      kind: "series-part",
      date: "2026-12-10",
      languageCode: "uz-UZ",
      endingPolicy: "no-cta",
      contentIdentity: { id: "demo-series-uz", type: "series-part", language: "uz", sourceHash: "a".repeat(64), series: { id: "cafe-arc", part: 1, totalParts: 2 } },
      title: "Kafeda",
      audioSrc: "generated/uz/demo-series-uz/voice.mp3",
      audioDurationMs: 4000,
      captionSource: "gemini-word-timestamps",
      captions: [{ text: "Qani", startMs: 0, endMs: 400 }],
      scenes: [
        { id: "hook", kind: "hook", headline: "Kafe", narration: "Qani qaysi birini tanlaysiz?", startMs: 0, durationMs: 4000, endMs: 4000, durationFrames: 120, cards: [] },
      ],
    };
    const { episodes: seriesExports, registrations } = prepareExportEpisodes(seriesEpisode, uzLab);
    assert.equal(registrations.length, 0);
    assert.deepEqual(Object.keys(seriesExports), ["instagram", "tiktok"]);

    // Format 4: Expert (Fish Audio Anvarjon approved on UZ across all formats, TJ paused while unselected)
    const split = splitExpertLanguages(PROJECT_ROOT, ["ru", "uz", "tg"]);
    assert.deepEqual(split.active, ["ru", "uz"]);
    assert.deepEqual(split.paused.map((x) => x.language), ["tg"]);
    const uzExpertReadiness = inspectExpertWeeklyReadiness({ root: PROJECT_ROOT, calendar, autopilot }).uz;
    assert.equal(uzExpertReadiness.paused, false);
    assert.equal(uzExpertReadiness.voiceStatus, "approved");

    const primaryUz = await readVoiceProfile();
    const expertUzProfile = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "content/locales/uz/expert-voice-profile.json"), "utf8"));
    const resolved = resolveExpertCandidate(expertUzProfile, primaryUz, "uz");
    assert.equal(resolved.locale, "uz-UZ");
    assert.equal(resolved.voiceName, "0725e335143c43bd8650b7d858c3badb");
    assert.equal(resolved.voiceName, primaryUz.voiceName);
    assert.equal(expertUzProfile.status, "approved");
    assert.equal(expertUzProfile.sampleEpisodeId, "expert-real-conversation");
    assert.equal(expertUzProfile.capabilityEvidence?.configHash, expertUzProfile.configHash);
    assert.equal(expertUzProfile.approval?.approvedBy, "owner");
    assert.match(expertUzProfile.approval?.audioSha256 ?? "", /^[a-f0-9]{64}$/);
    assert.match(expertUzProfile.approval?.captionsSha256 ?? "", /^[a-f0-9]{64}$/);
    assert.equal(resolved.configHash, expertUzProfile.configHash);
    assert.equal(resolved.profileId, expertUzProfile.profileId);
    assert.throws(() => resolveExpertCandidate({ ...expertUzProfile, locale: "tg-TJ" }, { locale: "tg-TJ", voiceName: "Kore", provider: "gemini-api", ttsModel: "gemini-3.8-flash-tts", transcriptionModel: "gemini-3.5-transcribe" }, "tg"), /only for Russian and Uzbek/);

    const expertRow = { id: "expert-uz-demo", order: 1, status: "queued" };
    const expertBrief = { id: "expert-uz-demo", order: 1, closingMode: "practical-conclusion-only" };
    const canonicalExpert = { id: "expert-uz-demo", languageCode: "ru-RU", briefHash: sourceHash(expertBrief) };
    const expertUz = {
      id: "expert-uz-demo",
      kind: "expert",
      date: null,
      languageCode: "uz-UZ",
      motionDesignStyle: EXPERT_STYLE,
      briefHash: canonicalExpert.briefHash,
      localization: { language: "uz", sourceEpisodeId: "expert-uz-demo", sourceHash: sourceHash(canonicalExpert) },
      title: "Xitoy tilida amaliyot",
      captionSource: "gemini-word-timestamps",
      captions: [
        { text: "Tingla", startMs: 50, endMs: 400 },
        { text: "bu", startMs: 450, endMs: 650 },
        { text: "muhim", startMs: 1100, endMs: 1500 },
        { text: "Tekshir", startMs: 2100, endMs: 2500 },
      ],
      scenes: [
        { id: "hook", kind: "hook", headline: "Tingla", narration: "Tingla bu.", startMs: 0, durationMs: 1000, endMs: 1000, durationFrames: 30, expertShots: [{ id: "s1", cueText: "Tingla", assetPath: "lesson-art/expert-uz-demo/shot-1.jpg", focalSubject: "speaker", action: "opening hook" }] },
        { id: "solution", kind: "solution", headline: "Amaliyot", narration: "Bu muhim qoida.", startMs: 1000, durationMs: 1000, endMs: 2000, durationFrames: 30, expertShots: [{ id: "s2", cueText: "muhim", assetPath: "lesson-art/expert-uz-demo/shot-2.jpg", focalSubject: "rule", action: "highlight rule" }] },
        { id: "takeaway", kind: "takeaway", headline: "Tekshir", narration: "Tekshir va eslab qol.", startMs: 2000, durationMs: 1000, endMs: 3000, durationFrames: 30, expertShots: [{ id: "s3", cueText: "Tekshir", assetPath: "lesson-art/expert-uz-demo/shot-3.jpg", focalSubject: "summary", action: "closing takeaway" }] },
      ],
    };
    assert.doesNotThrow(() => assertExpertSource(expertUz, expertRow, expertBrief, "uz", canonicalExpert));
    assert.equal(expertSourceIdentity(expertUz, "uz").language, "uz");
    const shots = compileExpertShots(expertUz, visualSystem.expertPresentation, 30);
    assert.equal(shots.get("solution")[0].assetPath, "lesson-art/expert-uz-demo/shot-2.jpg");
  });
});

test("Only exact Uzbek Instagram/TikTok routes are authorized; other targets fail closed, and MCP exposes uz", async () => {
  assert.deepEqual(enabledVideoPlatforms("uz"), ["instagram", "tiktok"]);
  assert.deepEqual(reviewVideoPlatforms("uz"), ["instagram", "tiktok"]);
  const map=JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT,"content/publication-destinations.json"),"utf8"));
  const env={ZERNIO_UZ_INSTAGRAM_TIKTOK_API_KEY:"fixture-uz-secret"};
  const ids={"instagram":"6b1a511951d03445f9fe0cc4","tiktok":"6b1a4b7460ecbd4e0e077dff"};
  for (const [platform,id] of Object.entries(ids)) {
    const target=zernioTargetAccount("uz",platform,{},id);
    assert.equal(target.accountId,id);
    assert.equal(target.expectedUsername,"@hskai.uz");
    assert.equal(target.credentialGroup,"uz-instagram-tiktok");
    assert.equal(zernioRoute("uz",env,platform).secretName,"ZERNIO_UZ_INSTAGRAM_TIKTOK_API_KEY");
    assert.doesNotThrow(()=>assertZernioPublishingAuthorized("uz",platform,id));
    assert.equal(map.videoDestinations.uz.platforms[platform].weeklyStandingApproval,true);
    assert.throws(()=>zernioRoute("uz",{ZERNIO_RU_API_KEY:"ru",ZERNIO_TG_API_KEY:"tg"},platform),/No Zernio API key/);
    assert.throws(()=>zernioRoute("ru",env,platform),/No Zernio API key/);
    assert.throws(()=>zernioRoute("tg",env,platform),/No Zernio API key/);
    assert.throws(()=>zernioTargetAccount("uz",platform,{},map.videoDestinations.ru.platforms[platform].verifiedAccountId),/exactly match/);
    assert.throws(()=>zernioTargetAccount("uz",platform,{[target.variable]:map.videoDestinations.tg.platforms[platform].verifiedAccountId}),/conflicts/);
    const raw={runId:1234567,language:"uz",platform,mode:"now",accountId:id,videoSha256:"a".repeat(64),postSha256:"b".repeat(64),content:"Xitoy tilini o‘rganing",confirmation:"APPROVE_EXACT_VIDEO_AND_PUBLISH_NOW",shareToFeed:true,isAiGenerated:true,tiktokSettings:{privacy_level:"PUBLIC_TO_EVERYONE",allow_comment:true,allow_duet:false,allow_stitch:false,content_preview_confirmed:true,express_consent_given:true,video_made_with_ai:true,commercialContentType:"none"}};
    assert.equal(validateApprovedIntent(raw,env).target.accountId,id);
    assert.throws(()=>validateApprovedIntent({...raw,confirmation:""},env),/consent/);
  }
  assert.deepEqual(credentialReadiness(env).zernio.groups["uz-instagram-tiktok"],["ZERNIO_UZ_INSTAGRAM_TIKTOK_API_KEY"]);
  assert.doesNotMatch(JSON.stringify(credentialReadiness(env)),/fixture-uz-secret/);
  for (const platform of ["youtube", "facebook", "threads"]) {
    assert.throws(() => zernioTargetAccount("uz", platform), /not an owner-authorized/);
    assert.throws(() => assertZernioPublishingAuthorized("uz", platform), /publishing is disabled/);
  }
  // RU and TJ destinations remain intact.
  assert.deepEqual(enabledVideoPlatforms("ru"), ["instagram", "youtube", "tiktok", "facebook", "threads"]);
  assert.deepEqual(enabledVideoPlatforms("tg"), ["instagram", "youtube", "tiktok", "facebook"]);

  // Uzbek internal review footer is rejected from publication captions.
  assert.throws(
    () =>
      validateApprovedIntent({
        runId: 1234567,
        language: "ru",
        platform: "instagram",
        mode: "now",
        accountId: "6a411e989d9472faae10a430",
        videoSha256: "a".repeat(64),
        postSha256: "b".repeat(64),
        confirmation: "APPROVE_EXACT_VIDEO_AND_PUBLISH_NOW",
        shareToFeed: true,
        isAiGenerated: false,
        content: "Mavzu: Test\nHolat: paket qo‘lda tekshirishga tayyor HSK AI",
      }),
    /internal review labels/,
  );

  const server = createServer();
  try {
    const tools = server._registeredTools;
    assert.ok(tools.prepare_today_video.inputSchema.safeParse({ language: "uz" }).success);
    assert.ok(tools.prepare_video_for_date.inputSchema.safeParse({ date: "2026-12-10", language: "uz" }).success);
    assert.ok(tools.get_promo_plan.inputSchema.safeParse({ id: "speaking-cafe-example", language: "uz" }).success);
    const uzVoice = await tools.get_voice_profile.handler({ language: "uz" });
    assert.equal(uzVoice.structuredContent.profile.locale, "uz-UZ");
    assert.equal(uzVoice.structuredContent.profile.status, "approved");
    // CI does not have the owner's gitignored review/generated media. Verify
    // the approved configuration independently, then assert the real MCP
    // response for the actual local working-copy state (never skip the call).
    const expertProfile = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "content/locales/uz/expert-voice-profile.json"), "utf8"));
    const primary = await withLanguage("uz", () => readVoiceProfile());
    const policy = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "content/creative-formats.json"), "utf8")).expertPolicy;
    assert.equal(expertProfile.status, "approved");
    assert.equal(requireExpertVoiceReview(expertProfile, primary, "uz", expertProfile.sampleEpisodeId, policy).profileId, expertProfile.profileId);
    const workingCopy = path.join(withLanguage("uz", () => reviewDir(expertProfile.sampleEpisodeId)), "episode.json");
    const hadWorkingCopy = fs.existsSync(workingCopy);
    const expertSample = await tools.get_expert_voice_sample.handler({ language: "uz" });
    if (hadWorkingCopy) {
      // Real media is available for verification: fail on any mismatch.
      assert.equal(expertSample.isError ?? false, false, expertSample.content?.[0]?.text);
      assert.equal(expertSample.structuredContent?.audioSha256, expertProfile.approval.audioSha256);
      assert.equal(expertSample.structuredContent?.captionsSha256, expertProfile.approval.captionsSha256);
    } else {
      assert.equal(expertSample.isError, true);
      assert.match(expertSample.content[0].text, /^Expert working copy is missing$/);
      assert.equal(fs.existsSync(workingCopy), false, "read-only lookup must not seed missing media");
    }
    assert.equal(tools.get_expert_voice_sample.inputSchema.safeParse({}).success,false);
    const notAuthorized=await tools.approve_voice_model_for_sample.handler({language:"uz",confirmation:"Tasdiqlayman",ttsModel:uzVoice.structuredContent.profile.ttsModel});
    assert.equal(notAuthorized.isError,true);
    assert.match(notAuthorized.content[0].text,/The pending profile and exact model must match|exactly one existing Uzbek lesson/);
  } finally {
    await server.close();
  }
});



test("Uzbek approved Expert audition verification works on a clean checkout with an isolated fixture and fails closed on missing or changed media", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "uz-expert-audition-"));
  const hash = value => createHash("sha256").update(value).digest("hex");
  const put = (relative, data) => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
  };
  // Synthetic test bytes only; do not create a real voice take, write an
  // approval, modify the committed profile, or call any speech provider.
  const approved = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "content/locales/uz/expert-voice-profile.json"), "utf8"));
  const id = "expert-ci-fixture";
  const review = `review/${id}/uz`;
  const folder = `${review}/gemini-production/2026-12-14T00-00-00-000Z`;
  const audio = "synthetic Uzbek Expert test audio";
  const vtt = "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nSalom\n";
  const profile = {
    ...approved,
    sampleEpisodeId: id,
    sampleAudio: folder + "/voice.mp3",
    sampleCaptions: folder + "/captions.vtt",
    approval: { ...approved.approval, audioSha256: hash(audio), captionsSha256: hash(vtt) },
  };
  const episode = {
    id, kind: "expert", languageCode: "uz-UZ", voiceLocale: "uz-UZ",
    voiceProfileId: profile.profileId, voiceProvider: profile.provider,
    voiceTextHash: hash("Salom\n"), audioSrc: `generated/uz/${id}/voice.mp3`,
    audioSha256: hash(audio), captionSource: "gemini-word-timestamps",
    captions: [{ text: "Salom", startMs: 0, endMs: 1000 }],
    scenes: [{ narration: "Salom" }],
  };
  const metadata = {
    production: true, status: "imported", episodeId: id,
    episodeNarrationHash: episode.voiceTextHash, voiceProfileId: profile.profileId,
    languageCode: profile.locale, provider: profile.provider, ttsModel: profile.ttsModel,
    transcriptionModel: profile.transcriptionModel, voice: profile.voiceName,
    apiTransport: profile.transport, ttsTransport: profile.transport, transcriptionTransport: "whisper",
    captionWordCount: 1, mp3Sha256: hash(audio), captionsSha256: hash(vtt),
  };
  const args = { projectRoot: root, profile, episode, language: "uz" };
  try {
    await assert.rejects(verifyExpertAudition(args), { code: "ENOENT" });
    put(profile.sampleAudio, audio);
    put(profile.sampleCaptions, vtt);
    put(folder + "/metadata.json", metadata);
    put(review + "/gemini-word-timestamps.vtt", vtt);
    put("public/" + episode.audioSrc, audio);
    const sample = await verifyExpertAudition(args);
    assert.equal(sample.sampleAudio, profile.sampleAudio);
    assert.equal(sample.sampleCaptions, profile.sampleCaptions);
    assert.equal(sample.audioSha256, profile.approval.audioSha256);
    assert.equal(sample.captionsSha256, profile.approval.captionsSha256);

    await assert.rejects(verifyExpertAudition({ ...args, language: "tg" }), /Exact imported Expert audition/);
    await assert.rejects(verifyExpertAudition({ ...args, episode: { ...episode, scenes: [{ narration: "Boshqa" }] } }), /source changed/);
    await assert.rejects(verifyExpertAudition({ ...args, profile: { ...profile, approval: { ...profile.approval, audioSha256: hash("wrong approval") } } }), /exactly one hash-verified/);
    put(profile.sampleAudio, "tampered audio");
    await assert.rejects(verifyExpertAudition(args), /exactly one hash-verified/);
    put(profile.sampleAudio, audio);
    put(profile.sampleCaptions, "tampered captions");
    await assert.rejects(verifyExpertAudition(args), /exactly one hash-verified/);
    put(profile.sampleCaptions, vtt);
    fs.unlinkSync(path.join(root, "public", episode.audioSrc));
    await assert.rejects(verifyExpertAudition(args), /exactly one hash-verified/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Uzbek audition is one exact localized lesson, never voice approval or a paid fallback", async()=>{
 const live=await withLanguage("uz",()=>readVoiceProfile());
 const { sampleEpisodeId: _a, sampleAuthorization: _b, sampleAudio: _c, sampleCaptions: _d, sampleAudioSha256: _e, sampleCaptionsSha256: _f, approval: _g, ...rest } = live;
 const profile={...rest,status:"selected-unverified"};
 const episode={id:"uz-sample",languageCode:"uz-UZ",contentIdentity:{id:"uz-sample",type:"lesson",language:"uz"}};
 const input={ttsModel:profile.ttsModel,ownerWording:"fixture explicit sample approval",now:"2026-12-10T00:00:00Z"};
 const next=authorizeUzbekPrimarySample(profile,episode,input);
 assert.equal(profile.status,"selected-unverified");
 assert.equal(next.status,"pending-owner-approval");
 assert.equal(next.sampleEpisodeId,episode.id);
 assert.equal(next.sampleAuthorization.voiceName,profile.voiceName);
 assert.equal(next.approval,undefined);
 for(const bad of [{...episode,languageCode:"ru-RU"},{...episode,contentIdentity:{...episode.contentIdentity,type:"expert"}}, {...episode,contentIdentity:{...episode.contentIdentity,id:"other"}}])assert.throws(()=>authorizeUzbekPrimarySample(profile,bad,input),/localized Uzbek lesson/);
 assert.throws(()=>authorizeUzbekPrimarySample(profile,episode,{...input,ownerWording:""}),/actual owner sample authorization/);
 assert.throws(()=>authorizeUzbekPrimarySample(next,episode,input),/actual owner sample authorization/);
 const present=fileURLToPath(import.meta.url), env={HSK_AI_WHISPER_BIN:process.execPath,HSK_AI_WHISPER_MODEL:present};
 assert.equal(resolveVoiceTranscriptionTransport({locale:"uz-UZ",apiProvider:"openrouter",env}),"whisper");
 assert.throws(()=>resolveVoiceTranscriptionTransport({locale:"uz-UZ",apiProvider:"openrouter",env:{...env,HSK_AI_UZ_STT_PROVIDER:"gemini"}}),/No paid fallback/);
 assert.throws(()=>resolveVoiceTranscriptionTransport({locale:"uz-UZ",apiProvider:"openrouter",env:{HSK_AI_WHISPER_BIN:"/nonexistent-whisper",HSK_AI_WHISPER_MODEL:present}}),/before TTS/);
 assert.equal(resolveVoiceTranscriptionTransport({locale:"tg-TJ",apiProvider:"openrouter",env}),"whisper");
 assert.equal(resolveVoiceTranscriptionTransport({locale:"tg-TJ",apiProvider:"openrouter",env:{...env,HSK_AI_TG_STT_PROVIDER:"gemini"}}),"openrouter");
 assert.deepEqual(autopilot.publishTimes.default.uz,{localTime:"16:00",timezone:"Asia/Tashkent"});
});
