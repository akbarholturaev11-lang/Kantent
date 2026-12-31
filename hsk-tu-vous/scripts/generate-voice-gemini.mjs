import fs from "node:fs/promises";
import {assertToneContrastClaims} from "./tone-contrast-claims.mjs";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  atomicWriteFile, atomicWriteJson, findReusableVoiceCheckpoint, findUnresumableSavedTakes,
  isValidWavBuffer, matchesRecordedAudioHash, matchesRecordedWavChunk, measureWavQuality, sha256,
} from "./voice-checkpoint.mjs";
import { assertNotPreviouslyPublished } from "./published-evidence.mjs";
import { hasCurrentImportedVoice } from "./voice-import-state.mjs";
import { requireSystemMediaTools } from "./media-duration.mjs";
import { buildRecoveryPlan, selectRecoveredBlocks, mergeRecoveredBlocks, dedupeSameWordBlocks, selectTimedSubstitution } from "./gemini-word-recovery.mjs";
import { createContinuousTtsChunks } from "./continuous-tts-plan.mjs";
import { saveCtaVoice, extractCtaWav, findCtaVoiceForTake } from "./cta-voice-cache.mjs";
import { offsetAnnotations, parseSilences, planSttWindows, windowsTouching } from "./stt-windows.mjs";
import { resolveVoiceTranscriptionTransport, transcribeWithWhisper, whisperLanguageCode } from "./whisper-stt.mjs";
import { redactCredentials, requireGeminiKeySlots, withGeminiKeyFailover } from "./video-credentials.mjs";
import {
  resolveVoiceApi, requireOpenRouterKey, synthesizeOpenRouterWav, FISH_AUDIO_FREE_TTS_MODELS,
  transcribeOpenRouter, transcribeUntilAligned, TranscriptionResponseError, openRouterLanguage,
  OPENROUTER_TTS_MAX_ATTEMPTS, STT_ATTEMPTS_PER_RUN,
} from "./openrouter-voice.mjs";
import { isPreConnectFailure, isUnansweredRequest, openRouterBackupKey, resumedRecoveryTransport, withOpenRouterBackup } from "./voice-transport-backup.mjs";
import { OWNER_SPAN_EXCEPTIONS_FILE, ownerSpanException, validateOwnerSpanExceptions } from "./owner-span-exception.mjs";
import {
  alignSpokenTokens, buildErhuaBigrams, buildHanziReadings, collectHanziPinyinPairs, createSpokenMatcher,
  dropErhua, simplifiedHan,
} from "./spoken-token-match.mjs";
import { requireFreshGitMain } from "./git-freshness.mjs";
import { privateVoiceBrokerClient } from "./private-voice-broker-client.mjs";
import { canonicalSpokenTtsText } from "./voice-provider-pronunciation.mjs";
import { importVoiceArtifacts } from "./import-voice.mjs";
import { validateLessonPresentation } from "./lesson-presentation-policy.mjs";
import {assertLessonArtReviewed} from "./review-lesson-art.mjs";
import {expertVoiceProfilePath,assertExpertTransport,assertNoExpertSampleRepurchase} from "./expert-voice.mjs";
import {assertExpertMediaUnposted} from "./expert-format.mjs";
import { languageEnvironment, languageFromCode, languageSettings } from "./language-context.mjs";
import {assertSeparateCtaReview} from "./platform-cta.mjs";
import {assertReviewMediaMutable} from "./publication-ledger.mjs";
import {recordProviderUsage} from "./ai-usage.mjs";
import {assertActive} from "./ai-operations.mjs";
import {activeLanguage} from "./language-context.mjs";
import {
  assertReusableVoiceMetadata,
  assertVoiceEpisodeLanguage,
  normalizeVoiceToken,
  voiceTranscriptionLanguages,
} from "./voice-language.mjs";
import {
  PROJECT_ROOT,
  assertSeparateCtaReviewBase,
  narrationHash,
  normalizeEpisode,
  readJson,
  writeJson,
  writeStatus,
  getEpisode,
  readStatus,
  requireApprovedVoiceProfile,
  requireCurrentCta,
  reviewDir,
  validateEpisode,
} from "./lib.mjs";

const PRIVATE_VOICE = privateVoiceBrokerClient({workspace:PROJECT_ROOT});
const API_ROOT = "https://generativelanguage.googleapis.com";
const API_REVISION = "2026-05-20";
// Owner decision 2026-11-08 after listening to the bi-comparison RU/TG A/B:
// one exact unchanged narration take per language is the DEFAULT (fewer
// requests, no scene-joint stretching, steadier Tajik accent).
// HSK_AI_TTS_MODE=scene keeps the older per-scene takes on explicit request.
const TTS_MODE_SETTING = (process.env.HSK_AI_TTS_MODE ?? "one-take").trim() || "one-take";
if (!["one-take", "scene"].includes(TTS_MODE_SETTING))
  throw new Error("HSK_AI_TTS_MODE must be one-take (default) or scene.");
const ONE_TAKE = TTS_MODE_SETTING === "one-take";
const EPISODE_ID = process.argv[2];
const CLI_OPTIONS = process.argv.slice(3);
let PLATFORM;
let RESUME_FOLDER_NAME;
// Explicit owner decision after listening: buy a new paid take even though a
// saved take of the same narration exists. Never chosen automatically.
let NEW_TAKE = false;
// Explicit owner decision for one saved take: replace ONLY its separate ending
// chunk with the kept, verified CTA of earlier videos (owner 2026-11-17, TG
// "HSK AI-ро" voiced as "айро"). The saved lesson body is kept; the rejected
// ending is preserved as evidence.
let REPLACE_CTA_OWNER_WORDS;
for (let index = 0; index < CLI_OPTIONS.length; index += 1) {
  const option = CLI_OPTIONS[index];
  if (option === "--platform" && !PLATFORM) {
    PLATFORM = CLI_OPTIONS[++index];
  } else if (option === "--resume" && !RESUME_FOLDER_NAME) {
    RESUME_FOLDER_NAME = CLI_OPTIONS[++index];
  } else if (option === "--new-take" && !NEW_TAKE) {
    NEW_TAKE = true;
  } else if (option === "--replace-cta" && !REPLACE_CTA_OWNER_WORDS) {
    REPLACE_CTA_OWNER_WORDS = CLI_OPTIONS[++index]?.trim();
    if (!REPLACE_CTA_OWNER_WORDS) throw new Error("--replace-cta needs the owner's approval words.");
  } else {
    throw new Error('Use [--platform tiktok] [--resume <generation-folder> [--replace-cta "<owner words>"] | --new-take].');
  }
}
if(PRIVATE_VOICE&&(NEW_TAKE||PLATFORM||REPLACE_CTA_OWNER_WORDS||!ONE_TAKE))throw Error("Private voice broker only supports the exact original base one-take or verified resume; owner new-take/platform generation needs a separate verified policy.");
if (NEW_TAKE && RESUME_FOLDER_NAME) throw new Error("--new-take and --resume are mutually exclusive.");
if (REPLACE_CTA_OWNER_WORDS && (!RESUME_FOLDER_NAME || PLATFORM))
  throw new Error("--replace-cta needs --resume <generation-folder> of a lesson take (not a platform ending).");

function requireEpisodeId(value) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value ?? "")) {
    throw new Error(
      "Foydalanish: npm run content:voice -- <episode-ID> [--resume <generation-folder> | --new-take]",
    );
  }
  return value;
}

async function loadVoiceEnvironment(profile) {
  if(PRIVATE_VOICE){
    PRIVATE_VOICE.assertProfile(profile,EPISODE_ID,profile.locale);
    const apiProvider=profile.transport??resolveVoiceApi(process.env);
    if(apiProvider!==PRIVATE_VOICE.context.take.transport||!["openrouter","gemini-direct"].includes(apiProvider))throw Error("Private voice exact transport mismatch.");
    assertExpertTransport(profile,apiProvider);
    const transcriptionTransport=resolveVoiceTranscriptionTransport({locale:profile.locale,apiProvider});
    if(["ru-RU","uz-UZ"].includes(profile.locale)&&transcriptionTransport!=="whisper")throw Error("Private RU/UZ voice requires verified local Whisper before any TTS; no remote fallback.");
    if(profile.locale==="tg-TJ"&&transcriptionTransport!==apiProvider)throw Error("Private Tajik voice preserves the existing verified Gemini word-timestamp route via OpenRouter; no silent Whisper substitute.");
    return {provider:profile.provider,apiProvider,apiKey:PRIVATE_VOICE.apiKey,credentialState:apiProvider==="gemini-direct"?{slots:[{name:"private",secret:PRIVATE_VOICE.apiKey}],index:0}:null,openRouterBackupKey:null,ttsTransport:apiProvider,transcriptionTransport,
      fallbackEvents:[],completedTtsChunks:0,ttsRequestCount:0,ttsModel:profile.ttsModel,voice:profile.voiceName,transcribeModel:profile.transcriptionModel,style:profile.spokenStyle||"",mp3BitrateKbps:profile.mp3BitrateKbps,sampleRateHz:profile.sampleRateHz,channels:profile.channels};
  }
  const provider = resolveVoiceApi(process.env);
  if (typeof process.loadEnvFile === "function" &&
      (!process.env.OPENROUTER_API_KEY || !process.env.GEMINI_API_KEY)) {
    try {
      process.loadEnvFile(path.join(PROJECT_ROOT, ".env.local"));
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
  const apiProvider = profile?.transport ? profile.transport : resolveVoiceApi(process.env);
  assertExpertTransport(profile, apiProvider);
  const transcriptionTransport=resolveVoiceTranscriptionTransport({locale:profile.locale,apiProvider});
  let apiKey;
  let credentialState = null;
  if (apiProvider === "openrouter") {
    apiKey = requireOpenRouterKey(process.env);
  } else {
    if (process.env.HSK_AI_ALLOW_GEMINI_API !== "true") {
      throw new Error("Direct Gemini API requires HSK_AI_ALLOW_GEMINI_API=true.");
    }
    const slots = requireGeminiKeySlots(process.env);
    credentialState = { slots, index: 0 };
    apiKey = slots[0].secret;
  }
  // Owner-enabled Gemini Direct -> OpenRouter backup (PR #56, extended 2027-01-01 to
  // Gemini API Expert profiles with explicit backupTransport: "openrouter"). Never a
  // Google key rotation on quota; only a separate, explicitly enabled transport.
  const allowExpertOpenRouterBackup =
    profile.scope === "expert" &&
    profile.provider === "gemini-api" &&
    apiProvider === "gemini-direct" &&
    profile.backupTransport === "openrouter";
  const backupKey =
    profile.provider === "openrouter-fish-audio" ||
    (profile.scope === "expert" && !allowExpertOpenRouterBackup)
      ? null
      : openRouterBackupKey(process.env, apiProvider);
  return {
    provider: profile.provider,
    apiProvider, apiKey, credentialState,
    openRouterBackupKey: backupKey,
    ttsTransport: apiProvider,
    transcriptionTransport,
    fallbackEvents: [],
    completedTtsChunks: 0,
    ttsRequestCount: 0,
    ttsModel: profile.ttsModel,
    voice: profile.voiceName,
    transcribeModel: profile.transcriptionModel,
    style: profile.spokenStyle || "",
    mp3BitrateKbps: profile.mp3BitrateKbps,
    sampleRateHz: profile.sampleRateHz,
    channels: profile.channels,
  };
}

async function requestJson(url, options, label, { maxAttempts = 4, onAttempt } = {}) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    assertActive(PROJECT_ROOT,activeLanguage());
    onAttempt?.();
    let response;
    try {
      response = await (PRIVATE_VOICE?PRIVATE_VOICE.fetch:fetch)(url, {
        ...options,
        signal: options.signal ?? AbortSignal.timeout(120_000),
      });
    } catch (error) {
      // Only a failure BEFORE the connection exists is retried here: the
      // request never reached Google. Anything later is not repeated blindly.
      if (!isPreConnectFailure(error) || attempt >= maxAttempts) throw error;
      const delayMs = 2000 * 2 ** (attempt - 1);
      console.warn(`${label} could not connect to Google; retrying in ${delayMs / 1000}s (${attempt}/${maxAttempts - 1}).`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }
    const text = await response.text();
    let data = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`${label}: Gemini returned a non-JSON response.`);
      }
    }
    if(label==="Gemini speech generation"||label==="Gemini word transcription")
      recordProviderUsage(PROJECT_ROOT,{id:EPISODE_ID,language:activeLanguage(),stage:label==="Gemini speech generation"?"tts":"stt",
        provider:"gemini-direct",status:response.status,usage:data.usageMetadata??data.usage});
    if (response.ok) return { data, headers: response.headers };

    const detail = data?.error?.message;
    // A per-day Free Tier cap cannot reset within this run. Do not waste
    // retries or rotate accounts against the provider's daily quota.
    if (response.status === 429 && /requests per day|per-day quota/i.test(detail ?? "")) {
      throw new Error(`${label} blocked by Gemini's daily quota (HTTP 429)${detail ? `: ${detail}` : ""}`);
    }
    const retryable = response.status === 429 || response.status >= 500;
    if (retryable && attempt < maxAttempts) {
      // A 429 may specify when the model's per-minute bucket resets.
      // Honor that period rather than retrying at 2/4/8 seconds.
      const retrySeconds = Number(detail?.match(/retry in\s+(\d+(?:\.\d+)?)\s*s/i)?.[1]);
      const delayMs = response.status === 429
        ? Math.min(90_000, Math.max(20_000, Number.isFinite(retrySeconds) && retrySeconds > 0
          ? Math.ceil(retrySeconds * 1000) + 1500
          : 20_000 * attempt))
        : 1000 * 2 ** attempt;
      console.warn(
        `${label} returned HTTP ${response.status}; retrying in ${delayMs / 1000}s (${attempt}/${maxAttempts - 1}).`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }
    throw new Error(
      `${label} failed (HTTP ${response.status})${detail ? `: ${detail}` : ""}`,
    );
  }
  throw new Error(`${label} failed after ${maxAttempts} attempts.`);
}

function getAudioData(interaction) {
  const blocks = (interaction.steps ?? [])
    .filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((block) => block.type === "audio" && block.data);
  const encoded = interaction.output_audio?.data ?? blocks.at(-1)?.data;
  if (!encoded) throw new Error("Gemini TTS javobida audio topilmadi.");
  return Buffer.from(encoded, "base64");
}

function getWordAnnotations(interaction) {
  return (interaction.steps ?? [])
    .flatMap((step) => step.content ?? [])
    .flatMap((content) => content.annotations ?? [])
    .filter(
      (annotation) =>
        annotation.type === "word_info" &&
        typeof annotation.text === "string" &&
        annotation.start_offset !== undefined &&
        annotation.end_offset !== undefined,
    );
}

function parseOffsetMs(offset) {
  if (typeof offset === "number" && Number.isFinite(offset)) {
    return Math.round(offset * 1000);
  }
  if (typeof offset === "string") {
    const match = offset.match(/^(-?\d+(?:\.\d+)?)s$/);
    if (match) return Math.round(Number(match[1]) * 1000);
  }
  throw new Error(`Gemini word timestamp format not recognized: ${offset}`);
}

const wordTokenPattern = /[\p{L}\p{M}\p{N}]+(?:[-‐‑‒–—][\p{L}\p{M}\p{N}]+)*/gu;
function tokenRegexForLocale(locale) {
  return locale === "uz-UZ"
    ? /[\p{L}\p{M}\p{N}]+(?:[-‐‑‒–—'‘’ʻʼ][\p{L}\p{M}\p{N}]+)*/gu
    : wordTokenPattern;
}

function tokenParts(value) {
  return tokenPartsDetailed(value).map((part) => part.text);
}

/**
 * Normalized spoken tokens of one written/recognized word, each marked with
 * whether it came from a Hanzi (Mandarin) or the locale script. A mixed word
 * such as the Tajik "一点儿ро" (Hanzi + object suffix, real 2026-11-11 TG
 * take) is split at the script boundary instead of being one opaque token.
 */
function tokenPartsDetailed(value) {
  const pattern = tokenRegexForLocale(typeof voiceProfile !== "undefined" ? voiceProfile?.locale : undefined);
  return (value.match(pattern) ?? []).flatMap((token) => {
    const runs = token.match(/\p{Script=Han}+|[^\p{Script=Han}]+/gu) ?? [];
    if (runs.length < 2) return singleScriptParts(token);
    return runs.flatMap((run) => singleScriptParts(run.replace(/^[-‐‑‒–—]+|[-‐‑‒–—]+$/gu, "")));
  });
}

function singleScriptParts(value) {
  const pattern = tokenRegexForLocale(voiceProfile.locale);
  const transcriptionAliases = {
    ...(voiceProfile.locale === "ru-RU" || voiceProfile.locale === "tg-TJ"
      ? {
          цай: "цзай",
          тя: "цзя",
          我: "во",
          想: "сян",
          喝: "хэ",
          茶: "ча",
          要: "яо",
          一: "и",
          杯: "бэй",
          水: "шуй",
        }
      : {}),
    ...(voiceProfile.locale === "uz-UZ"
      ? {
          eyay: "ai",
          eyiay: "ai",
          eyayni: "ai'ni",
          eyiayni: "ai'ni",
          "нұқта": "nuqta",
          nukta: "nuqta",
          ap: "app",
          poydalanayotgan: "foydalanayotgan",
          "ловасыны": "ilovasini",
          lovasini: "ilovasini",
          ...(EPISODE_ID === "xiang-vs-yao-order-20261211"
            ? {
                // Verified by listening to the saved Anvarjon #2 take; Whisper -l uz
                // wrote phonetic/assimilated variants on the intact spoken audio.
                kaffee: "kafe",
                chai: "choy",
                ichkiniz: "ichgingiz",
                siang: "xiang",
                şan: "xiang",
                diysizmi: "deysizmi",
                istag: "istak",
                tanlau: "tanlov",
                talaub: "tanlov",
                hhe: "he",
                ichkin: "ichgim",
                kelyapti: "keldi",
                "xalı": "hali",
                xali: "hali",
                istaginizi: "istagingizni",
                "alışingizi": "olishingizni",
                alishingizi: "olishingizni",
                ingizdi: "ingizni",
                aycih: "aytish",
                talaab: "tanlab",
                talla: "tanlab",
                buurgan: "bolgan",
                bolsaniz: "bolsangiz",
                "bo'sangiz": "bo'lsangiz",
                bilanxan: "bilanham",
                "büyrtma": "buyurtma",
                beri: "bera",
                olas: "olasiz",
                satuucu: "sotuvchi",
                nizni: "ngizni",
                "kütuyabti": "kutyapti",
                kutuyabti: "kutyapti",
                o: "wo",
                oyao: "woyao",
                ebay: "yibei",
                shuay: "shui",
                ibeishuoy: "yibeishui",
                manga: "menga",
                istagyan: "stakan",
                su: "suv",
                mulayim: "muloyim",
                mungun: "mumkin",
                "mughımı": "muhimi",
                mughimi: "muhimi",
                muqimi: "muhimi",
                nimaani: "nimani",
                hoqlayotkannizni: "hohlayotganingizni",
                xoqlayotkan: "xohlayotgani",
                ayt: "ayta",
                oolish: "olish",
                snapcor: "sinabkor",
                "büyrge": "buyerga",
                buyrge: "buyerga",
                bas: "bos",
                xar: "har",
                "künü": "kuni",
                xtoytilini: "xitoytilini",
                hitay: "xitoy",
              }
            : {}),
        }
      : {}),
    ...(voiceProfile.locale === "tg-TJ"
      ? {
          二: "эр",
          两: "лян",
          兩: "лян",
          十: "ши",
          第: "ди",
          ...(EPISODE_ID === "er-vs-liang-cafe-20261026"
            ? {
                亮: "лян",
                量: "лян",
                мехоҳи: "мехоҳӣ",
                дигари: "дигаре",
                чи: "чӣ",
                руи: "рӯйи",
                руйи: "рӯйи",
                кон: "кун",
              }
            : {}),
          // Owner-confirmed TG playback on 2026-11-11: this exact CTA suffix
          // “-ро” was rendered as Arabic “را” by OpenRouter; keep the alias
          // scoped to this episode and preserve the provider's actual timing.
          ...(EPISODE_ID === "youdianr-vs-yidianr-price-20261111" ? { "را": "ро" } : {}),
          // Both spellings of "counting" are standard Tajik; OpenRouter STT
          // (2026-11-23) consistently writes "шумордани". Scoped to this lesson.
          ...(EPISODE_ID === "ticket-counter-zhang-20261128" ? { шумурдани: "шумордани" } : {}),
        }
      : {}),
  };
  return (value.match(pattern) ?? []).flatMap((token) => {
    const normalized = normalizeVoiceToken(token, voiceProfile.locale);
    const locale = (text) => ({ text, han: false });
    // OpenRouter may spell the owner-confirmed Tajik brand phrase “AI-ро” as
    // one Cyrillic/Latin token (“Айро”/“Airo”). Split only the recognized
    // token into its authored acronym and suffix; all parts retain the same
    // provider-measured interval, with no syllable times inferred.
    if (
      voiceProfile.locale === "tg-TJ" &&
      /^(?:айро|airo)$/u.test(normalized)
    ) {
      return ["ai", "ро"].map(locale);
    }
    if (
      voiceProfile.locale === "tg-TJ" &&
      /^hsk[-‐‑‒–—]?ai[-‐‑‒–—]?ро$/u.test(normalized)
    ) {
      return ["hsk", "ai", "ро"].map(locale);
    }
    if (
      voiceProfile.locale === "tg-TJ" &&
      /^ai[-‐‑‒–—]?ро$/u.test(normalized)
    ) {
      return ["ai", "ро"].map(locale);
    }
    // Mandarin transcripts may time each Hanzi syllable separately even when
    // the written narration has no spaces. Keep the source phrase as one
    // caption word while aligning its characters against those timed units.
    // Traditional forms fold to the lesson's simplified Hanzi, and an
    // author-verified erhua 儿 (有点儿 yǒudiǎnr) is not a separate syllable.
    if (/^\p{Script=Han}+$/u.test(normalized)) {
      return dropErhua(Array.from(normalized, simplifiedHan), erhuaBigrams()).map((character) =>
        ({ text: transcriptionAliases[character] ?? character, han: true }));
    }
    return [locale(transcriptionAliases[normalized] ?? normalized)];
  });
}

function spokenParts(token) {
  if (typeof voiceProfile !== "undefined" && voiceProfile?.locale === "uz-UZ") {
    if (token === "hskai") return ["hsk", "ai"];
    return [token];
  }
  if (token === "hsk") return ["эйч", "эс", "кей"];
  if (token === "ai") return ["эй", "ай"];
  // Real RU one-take window 2026-11-08: "Попробуй HSKAI." for "HSK AI".
  if (token === "hskai") return ["эйч", "эс", "кей", "эй", "ай"];
  if (token === "сюэсяо") return ["сюэ", "сяо"];
  return [token];
}

function sourceWords(text) {
  const matches = [...text.matchAll(tokenRegexForLocale(voiceProfile.locale))];
  return matches.map((match, index) => {
    const end =
      index + 1 < matches.length ? matches[index + 1].index : text.length;
    const gap = text.slice(match.index + match[0].length, end);
    const punctuation = gap.match(/^[»”"']*([,.!?;:…])/u)?.[1] ?? "";
    const parts = tokenPartsDetailed(match[0]);
    return {
      display: `${match[0]}${punctuation}`,
      normalized: parts.map((part) => part.text),
      han: parts.map((part) => part.han),
    };
  });
}

function flattenExpected(words) {
  return words.flatMap((word, wordIndex) => {
    const prev = words[wordIndex - 1];
    if (typeof voiceProfile !== "undefined" && voiceProfile?.locale === "uz-UZ" &&
        prev?.normalized?.[0] === "hskai" && word.normalized?.[0] === "app") {
      return [
        { text: "nuqta", wordIndex, han: false },
        { text: "app", wordIndex, han: false },
      ];
    }
    return word.normalized.flatMap((token, partIndex) =>
      spokenParts(token).map((text) => ({ text, wordIndex, han: word.han[partIndex] })),
    );
  });
}

function flattenRecognized(annotations, audioDurationMs, timingRepairs) {
  let previousStartMs = -1;
  let previousEndMs = -1;
  let lastHan = null;
  return annotations.flatMap((annotation, index) => {
    const rawStartMs = parseOffsetMs(
      annotation.start_offset ?? annotation.startOffset,
    );
    const rawEndMs = parseOffsetMs(annotation.end_offset ?? annotation.endOffset);
    if (
      rawStartMs < 0 ||
      rawEndMs < 0 ||
      rawStartMs > audioDurationMs + 100 ||
      rawEndMs > audioDurationMs + 100
    ) {
      throw new Error("Gemini returned an invalid word timing.");
    }
    let startMs = rawStartMs;
    if (rawStartMs < previousStartMs) {
      const correctionMs = previousStartMs - rawStartMs;
      if (correctionMs <= 250) {
        startMs = previousStartMs;
        timingRepairs.push({ index, field: "start", correctionMs });
      } else if (
        previousEndMs >= 0 &&
        rawEndMs >= previousEndMs &&
        rawEndMs - previousEndMs <= 250
      ) {
        startMs = previousEndMs;
        timingRepairs.push({
          index,
          field: "start",
          correctionMs: startMs - rawStartMs,
          reason: "repaired-from-adjacent-word-boundary",
        });
      } else {
        throw new Error("Gemini word timings moved backwards by more than 250 ms.");
      }
    }
    let endMs = rawEndMs;
    if (endMs <= startMs) {
      const correctionMs = startMs + 1 - endMs;
      if (correctionMs > 250)
        throw new Error("Gemini returned a word ending before its start by more than 250 ms.");
      endMs = startMs + 1;
      timingRepairs.push({ index, field: "end", correctionMs });
    }
    if (endMs > audioDurationMs + 100)
      throw new Error("Gemini word timing ends after the generated audio.");
    previousStartMs = startMs;
    previousEndMs = endMs;
    // A recognizer may time an erhua 儿 as its own word right after 点/这:
    // it belongs to the previous syllable, so it is not a spoken token.
    const parts = tokenPartsDetailed(annotation.text);
    const erhuaAlone = parts.length === 1 && parts[0].text === "儿" && lastHan !== null &&
      erhuaBigrams().has(lastHan + "儿");
    const finalHan = String(annotation.text).match(/(\p{Script=Han})[^\p{L}\p{N}]*$/u)?.[1];
    lastHan = finalHan ? simplifiedHan(finalHan) : null;
    if (erhuaAlone) return [];
    const tokens = parts.map((part) => part.text);
    const expanded = (
      typeof voiceProfile !== "undefined" &&
      voiceProfile?.locale === "uz-UZ" &&
      tokens[0] === "app" &&
      index > 0 &&
      tokenParts(annotations[index - 1]?.text ?? "")[0] === "hskai"
    )
      ? ["nuqta", ...tokens]
      : tokens;
    return expanded.flatMap((token) =>
      spokenParts(token).map((text) => ({
        text,
        startMs,
        endMs: Math.max(endMs, startMs + 1),
      })),
    );
  });
}

function alignWords(text, annotations, audioDurationMs) {
  const words = sourceWords(text);
  const expected = flattenExpected(words);
  const timingRepairs = [];
  const recognized = flattenRecognized(annotations, audioDurationMs, timingRepairs);
  // V-10/V-11: accept only position-aligned spellings of the SAME spoken word
  // (Tajik long-vowel marks, split compounds, verified Hanzi readings).
  const spoken = alignSpokenTokens(expected, recognized, spokenMatch());
  if (spoken.aligned) return captionsFromAligned(words, expected, spoken.aligned, audioDurationMs, timingRepairs);
  const mismatches = [];
  if (expected.length !== recognized.length) {
    mismatches.push({
      kind: "token-count",
      expected: expected.length,
      recognized: recognized.length,
    });
  }
  const limit = Math.min(expected.length, recognized.length);
  for (let index = 0; index < limit; index += 1) {
    if (expected[index].text !== recognized[index].text) {
      mismatches.push({
        kind: "token",
        index,
        expected: expected[index].text,
        recognized: recognized[index].text,
      });
    }
  }
  if (mismatches.length) return { mismatches, timingRepairs };
  return captionsFromAligned(words, expected, recognized, audioDurationMs, timingRepairs);
}

// Hanzi readings and erhua come only from author-verified {hanzi, pinyin}
// pairs: this episode first, then every lesson source in the repository.
let cachedSpokenMatch;
let cachedErhuaBigrams;
function erhuaBigrams() {
  return (cachedErhuaBigrams ??= buildErhuaBigrams(verifiedHanziPairs()));
}

function spokenMatch() {
  if (cachedSpokenMatch) return cachedSpokenMatch;
  cachedSpokenMatch = createSpokenMatcher({ locale: voiceProfile.locale, readings: buildHanziReadings(verifiedHanziPairs()) });
  return cachedSpokenMatch;
}

let cachedPairs;
function verifiedHanziPairs() {
  if (cachedPairs) return cachedPairs;
  const pairs = collectHanziPinyinPairs(episode);
  const dirs = [
    path.join(PROJECT_ROOT, "content", "episodes"),
    path.join(PROJECT_ROOT, "content", "live-events"),
  ];
  try {
    for (const locale of readdirSync(path.join(PROJECT_ROOT, "content", "locales")))
      dirs.push(path.join(PROJECT_ROOT, "content", "locales", locale, "episodes"));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  for (const dir of dirs) {
    let files = [];
    try { files = readdirSync(dir).filter((name) => name.endsWith(".json")); }
    catch (error) { if (error?.code !== "ENOENT") throw error; }
    for (const file of files) collectHanziPinyinPairs(JSON.parse(readFileSync(path.join(dir, file), "utf8")), pairs);
  }
  cachedPairs = pairs;
  return cachedPairs;
}

function captionsFromAligned(words, expected, recognized, audioDurationMs, timingRepairs) {
  const captions = words.map((word, wordIndex) => {
    const parts = recognized.filter(
      (part, index) => expected[index].wordIndex === wordIndex,
    );
    return {
      text: word.display,
      startMs: Math.min(...parts.map((part) => part.startMs)),
      endMs: Math.max(...parts.map((part) => part.endMs)),
    };
  });
  let previousStartMs = -1;
  for (const caption of captions) {
    if (
      caption.startMs < previousStartMs ||
      caption.endMs <= caption.startMs ||
      caption.endMs > audioDurationMs + 100
    ) {
      throw new Error(
        "Gemini word timings are outside the audio or out of order.",
      );
    }
    previousStartMs = caption.startMs;
  }
  return { captions, mismatches: [], timingRepairs };
}

function vttTime(ms) {
  const value = Math.max(0, Math.round(ms));
  const hours = Math.floor(value / 3_600_000);
  const minutes = Math.floor((value % 3_600_000) / 60_000);
  const seconds = Math.floor((value % 60_000) / 1000);
  const milliseconds = value % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(milliseconds).padStart(3, "0")}`;
}

function writeVtt(captions) {
  return `WEBVTT\n\n${captions
    .map(
      (caption) =>
        `${vttTime(caption.startMs)} --> ${vttTime(caption.endMs)}\n${caption.text}`,
    )
    .join("\n\n")}\n`;
}

async function resolveFfmpegRuntime() {
  const bundledDir = path.join(
    PROJECT_ROOT,
    "node_modules",
    `@remotion/compositor-${process.platform}-${process.arch}`,
  );
  const bundled = {
    directory: bundledDir,
    ffmpegPath: path.join(bundledDir, "ffmpeg"),
    ffprobePath: path.join(bundledDir, "ffprobe"),
  };
  try {
    await Promise.all([
      fs.access(bundled.ffmpegPath),
      fs.access(bundled.ffprobePath),
    ]);
    const env = { ...process.env };
    if (process.platform === "darwin") {
      env.DYLD_LIBRARY_PATH = [bundledDir, env.DYLD_LIBRARY_PATH]
        .filter(Boolean)
        .join(path.delimiter);
    }
    return { ...bundled, env };
  } catch {
    for (const command of ["ffmpeg", "ffprobe"]) {
      try {
        execFileSync(command, ["-version"], { stdio: "ignore" });
      } catch {
        throw new Error(
          "MP3 conversion requires FFmpeg and FFprobe. Install them or install the project dependencies, which include Remotion's local runtime.",
        );
      }
    }
    return {
      ffmpegPath: "ffmpeg",
      ffprobePath: "ffprobe",
      env: process.env,
    };
  }
}

function audioDurationMs(filePath, runtime) {
  const output = execFileSync(
    runtime.ffprobePath,
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration:stream=codec_type,codec_name",
      "-of",
      "json",
      filePath,
    ],
    { encoding: "utf8", env: runtime.env, stdio: ["ignore", "pipe", "pipe"] },
  );
  const probe = JSON.parse(output);
  if (
    !(probe.streams ?? []).some(
      (stream) => stream.codec_type === "audio" && stream.codec_name === "mp3",
    )
  ) {
    throw new Error("The generated file does not contain an MP3 audio stream.");
  }
  const durationSec = Number(probe.format?.duration);
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    throw new Error("FFprobe could not read the generated MP3 duration.");
  }
  return Math.round(durationSec * 1000);
}

function mediaDurationMs(filePath, runtime) {
  const output = execFileSync(
    runtime.ffprobePath,
    ["-v", "error", "-show_entries", "format=duration", "-of", "json", filePath],
    { encoding: "utf8", env: runtime.env, stdio: ["ignore", "pipe", "pipe"] },
  );
  const durationSec = Number(JSON.parse(output).format?.duration);
  if (!Number.isFinite(durationSec) || durationSec <= 0)
    throw new Error("FFprobe could not read an audio segment duration.");
  return Math.round(durationSec * 1000);
}

function audioMimeType(filePath) {
  return path.extname(filePath).toLowerCase() === ".wav"
    ? "audio/wav"
    : "audio/mpeg";
}

function createTtsChunks(episode, maxCharacters = 12000) {
  const chunks = [];
  let scenes = [];
  let text = "";
  for (const scene of episode.scenes) {
    const narration = scene.narration.trim();
    const pieces = [];
    for (const sentence of narration.split(/(?<=[.!?…])\s+/u)) {
      if (sentence.length <= maxCharacters) {
        pieces.push(sentence);
        continue;
      }
      let phrase = "";
      for (const word of sentence.match(/\S+\s*/gu) ?? []) {
        if (phrase && phrase.length + word.length > maxCharacters) {
          pieces.push(phrase.trim());
          phrase = "";
        }
        phrase += word;
      }
      if (phrase.trim()) pieces.push(phrase.trim());
    }
    for (const piece of pieces) {
      // Honor authored scene boundaries as the original production contract
      // says: short scene audio is easier to transcribe in RU+Mandarin/TJ+Mandarin.
      // Do not concatenate unrelated scenes into one long ASR request.
      if (text && (!scenes.includes(scene.id) || text.length + 1 + piece.length > maxCharacters)) {
        chunks.push({ text, sceneIds: scenes });
        scenes = [];
        text = "";
      }
      if (!scenes.includes(scene.id)) scenes.push(scene.id);
      text = text ? `${text} ${piece}` : piece;
    }
  }
  if (text) chunks.push({ text, sceneIds: scenes });
  return chunks;
}

/** OpenRouter key for the current transport: primary key or the opt-in backup. */
function openRouterKeyFor(config) {
  return config.apiProvider === "openrouter" ? config.apiKey : config.openRouterBackupKey;
}

function synthesizeWithOpenRouter(config, text) {
  assertActive(PROJECT_ROOT,activeLanguage());
  const speed = voiceProfile.locale === "uz-UZ" && FISH_AUDIO_FREE_TTS_MODELS.has(config.ttsModel)
    ? 1.12
    : undefined;
  return synthesizeOpenRouterWav({
    apiKey: openRouterKeyFor(config),
    ...(PRIVATE_VOICE?{fetchImpl:PRIVATE_VOICE.fetch}:{}),
    model: config.ttsModel,
    voice: config.voice,
    text,
    style: config.style,
    sampleRateHz: config.sampleRateHz,
    channels: config.channels,
    speed,
    onAttempt: () => { config.ttsRequestCount += 1; },
    onUsage: report=>recordProviderUsage(PROJECT_ROOT,{id:EPISODE_ID,language:activeLanguage(),stage:"tts",provider:"openrouter",...report}),
  });
}

function formatUzbekWhisperPrompt(text) {
  return String(text ?? "").replace(/\bhskai\.app\b/giu, "HSK AI nuqta app");
}

async function generateTtsWav(config, rawText) {
  const isFish = FISH_AUDIO_FREE_TTS_MODELS.has(config.ttsModel);
  const text = canonicalSpokenTtsText(rawText,voiceProfile.locale,isFish);
  // Primary OpenRouter, or a take that already switched to the recorded
  // backup. Completed chunks are never regenerated.
  if (config.ttsTransport === "openrouter") return synthesizeWithOpenRouter(config, text);
  const content = [{ type: "text", text }];
  if (config.style) {
    content[0].annotations = [
      { type: "speech_metadata", style: config.style },
    ];
  }
  // Rotate credentials only if this standalone TTS call fails. Do not
  // regenerate a successful take or change provider, model, voice or cues.
  // A quota/5xx failure may switch to the opt-in OpenRouter backup ONLY
  // before this take has any saved Direct chunk: one video, one TTS vendor.
  const tts = await withOpenRouterBackup({
    stage: "tts",
    enabled: Boolean(config.openRouterBackupKey),
    allowFallback: config.completedTtsChunks === 0,
    backup: () => synthesizeWithOpenRouter(config, text),
    onFallback: (event) => {
      config.ttsTransport = "openrouter";
      if (config.transcriptionTransport !== "whisper") {
        config.transcriptionTransport = "openrouter";
      }
      config.fallbackEvents.push(event);
      console.warn("VOICE_TRANSPORT_FALLBACK " + JSON.stringify(event));
    },
    primary: () => withGeminiKeyFailover(
    config.credentialState,
    (apiKey) => requestJson(
      `${API_ROOT}/v1beta/interactions`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
          "Api-Revision": API_REVISION,
        },
        body: JSON.stringify({
          model: config.ttsModel,
          input: [{ type: "user_input", content }],
          response_format: { type: "audio" },
          generation_config: { speech_config: [{ voice: config.voice }] },
        }),
      },
      "Gemini speech generation",
      {
        maxAttempts: ONE_TAKE ? 2 : 4,
        onAttempt: () => {
          if (ONE_TAKE && config.ttsRequestCount >= 2)
            throw new Error("One-take TTS limit of two HTTP attempts reached; original audio remains preserved.");
          config.ttsRequestCount += 1;
        },
      },
    ),
    ),
  });
  // The backup already returned a complete WAV from the same model/voice.
  if (config.ttsTransport === "openrouter") return tts;
  config.apiKey = config.credentialState.slots[config.credentialState.index].secret;
  const wav = getAudioData(tts.data);
  if (
    wav.subarray(0, 4).toString("ascii") !== "RIFF" ||
    wav.subarray(8, 12).toString("ascii") !== "WAVE"
  ) {
    throw new Error("Gemini TTS response was not a WAV file.");
  }
  return wav;
}

async function uploadForTranscription(apiKey, filePath, displayName) {
  const bytes = await fs.readFile(filePath);
  const mimeType = audioMimeType(filePath);
  const start = await requestJson(
    `${API_ROOT}/upload/v1beta/files`,
    {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(bytes.length),
        "X-Goog-Upload-Header-Content-Type": mimeType,
        "Content-Type": "application/json",
        "Api-Revision": API_REVISION,
      },
      body: JSON.stringify({ file: { display_name: displayName } }),
    },
    "Gemini file upload initialization",
  );
  const uploadUrl = start.headers.get("x-goog-upload-url");
  const uploadOrigin = uploadUrl ? new URL(uploadUrl) : undefined;
  if (
    !uploadOrigin ||
    uploadOrigin.protocol !== "https:" ||
    !uploadOrigin.hostname.endsWith(".googleapis.com")
  ) {
    throw new Error("Gemini did not return a secure resumable upload URL.");
  }
  const finalized = await requestJson(
    uploadUrl,
    {
      method: "POST",
      headers: {
        "Content-Length": String(bytes.length),
        "X-Goog-Upload-Offset": "0",
        "X-Goog-Upload-Command": "upload, finalize",
        "Content-Type": mimeType,
      },
      body: bytes,
    },
    "Gemini audio upload",
  );
  const file = finalized.data.file ?? finalized.data;
  if (!/^files\/[a-z0-9-]+$/.test(file?.name ?? "") || !file?.uri) {
    throw new Error(
      "Gemini file upload did not return a valid file reference.",
    );
  }
  return { name: file.name, uri: file.uri };
}

async function deleteGeminiFile(apiKey, name) {
  const response = await fetch(`${API_ROOT}/v1beta/${name}`, {
    method: "DELETE",
    headers: {
      "x-goog-api-key": apiKey,
      "Api-Revision": API_REVISION,
    },
  });
  if (!response.ok) {
    const body = await response.text();
    let detail = "";
    try {
      detail = JSON.parse(body)?.error?.message ?? "";
    } catch {
      // Keep cleanup errors concise and never log request credentials.
    }
    throw new Error(
      `Gemini file cleanup failed (HTTP ${response.status})${detail ? `: ${detail}` : ""}`,
    );
  }
}


/**
 * The normal multi-language transcript is always attempted first. If it omits
 * speech, only transcribe the exact audible gap between the adjacent
 * *provider-timed* verified words. Never guess missing word timestamps.
 * The same approved Gemini Transcribe model is used for every recovery clip.
 */
function timedBlocks(annotations, durationMs) {
  // V8-01 (real 2026-11-03 zhuozi and 2026-11-08 bi-comparison RU takes): use
  // the SAME provider-timing policy as flattenRecognized(). A zero-length word
  // (e.g. "и" 7.100s→7.100s) gets a 1 ms end when the inversion is ≤250 ms,
  // instead of aborting the whole Mandarin gap recovery. Larger inversions and
  // times outside the audio are never used; no timestamp is invented.
  // V9-01 (real TG one-take 2026-11-09: 他 10.30 s → 0.40 s in one window
  // pass): ONE impossible provider word used to abort the whole recovery. It is
  // now dropped as untimed, so its span becomes a gap that is re-recognized
  // from a clip or stays unconfirmed (fail closed at the exact-token gate).
  const blocks = [];
  annotations.forEach((word, annotationIndex) => {
    const startMs = parseOffsetMs(word.startOffset ?? word.start_offset);
    let endMs = parseOffsetMs(word.endOffset ?? word.end_offset);
    const outside = startMs < 0 || startMs > durationMs + 100 || endMs > durationMs + 100;
    const inverted = endMs <= startMs && (startMs + 1 - endMs > 250 || startMs + 1 > durationMs + 100);
    if (outside || inverted) {
      console.warn("GEMINI_UNTIMED_WORD_DROPPED " + JSON.stringify({ text: word.text, startMs, endMs, reason: outside ? "outside-audio" : "inverted" }));
      return;
    }
    if (endMs <= startMs) endMs = startMs + 1;
    blocks.push({
      tokens: tokenParts(word.text).flatMap(spokenParts),
      text: word.text,
      startMs, endMs, annotationIndex,
    });
  });
  return blocks;
}

/** Direct Gemini word transcription of one saved audio file with explicit hints. */
async function transcribeDirectAudio(filePath, languageCodes, displayName, config) {
  if(PRIVATE_VOICE){
    const data=await PRIVATE_VOICE.transcribeGemini({model:config.transcribeModel,audioPath:filePath,parentWav:wavPath,languageCodes});
    recordProviderUsage(PROJECT_ROOT,{id:EPISODE_ID,language:activeLanguage(),stage:"stt",provider:"gemini-direct",status:200,usage:data.usageMetadata??data.usage});
    return getWordAnnotations(data).map(w=>({text:w.text,startOffset:w.start_offset,endOffset:w.end_offset}));
  }
  const uploaded = await withGeminiKeyFailover(config.credentialState, (apiKey) =>
    uploadForTranscription(apiKey, filePath, displayName));
  config.apiKey = config.credentialState.slots[config.credentialState.index].secret;
  let response;
  try {
    response = await requestJson(
      API_ROOT + "/v1beta/interactions",
      { method: "POST", headers: {
        "x-goog-api-key": config.apiKey, "Content-Type": "application/json",
        "Api-Revision": API_REVISION,
      }, body: JSON.stringify({
        model: config.transcribeModel,
        input: [{ type: "audio", uri: uploaded.uri, mime_type: audioMimeType(filePath) }],
        generation_config: { transcription_config: {
          language_codes: languageCodes,
          mode: { type: "verbatim", timestamp_granularities: ["word"] },
        } },
      }) }, "Gemini word transcription");
  } finally {
    // A failed cleanup must not discard a transcription that was already paid
    // for (real 2026-11-16 RU run: the region flipped between the answer and
    // the DELETE). Uploaded files expire on their own; a transcription error
    // still propagates from the try block unchanged.
    try {
      await deleteGeminiFile(config.apiKey, uploaded.name);
    } catch (cleanupError) {
      console.warn("GEMINI_FILE_CLEANUP_SKIPPED " + JSON.stringify({ error: safeErrorMessage(cleanupError) }));
    }
  }
  return getWordAnnotations(response.data).map((w) => ({
    text: w.text, startOffset: w.start_offset, endOffset: w.end_offset,
  }));
}

const pad2 = (value) => String(value).padStart(2, "0");

/** Exact WAV cut of saved audio; offsets are never inferred or expanded. */
function cutWavClip(sourcePath, startMs, endMs, clipPath, ffmpegRuntime) {
  // -ss after -i ensures an accurate cut.
  execFileSync(ffmpegRuntime.ffmpegPath, [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
    "-i", sourcePath, "-ss", (startMs / 1000).toFixed(3),
    "-t", ((endMs - startMs) / 1000).toFixed(3),
    "-map", "0:a:0", "-ac", "1", "-ar", String(config.sampleRateHz),
    "-c:a", "pcm_s16le", clipPath,
  ], { env: ffmpegRuntime.env, stdio: ["ignore", "pipe", "pipe"] });
  const actualMs = mediaDurationMs(clipPath, ffmpegRuntime);
  if (actualMs <= 0) throw new Error("Gemini STT clip was empty.");
  return actualMs;
}

/** Measured silences of saved audio (ffmpeg silencedetect, -35 dB, ≥0.25 s). */
function measureSilences(sourcePath, ffmpegRuntime) {
  const result = spawnSync(ffmpegRuntime.ffmpegPath, [
    "-hide_banner", "-nostdin", "-i", sourcePath,
    "-af", "silencedetect=noise=-35dB:d=0.25", "-f", "null", "-",
  ], { env: ffmpegRuntime.env, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) throw new Error("ffmpeg silence detection failed.");
  return parseSilences(result.stderr);
}

/**
 * One saved audio file -> provider word annotations. Gemini Direct with the
 * given hints (opt-in OpenRouter backup on quota/5xx/unreachable), or the
 * OpenRouter transport with the first code as its single ISO hint. Same saved audio
 * either way; speech is never regenerated here.
 */
async function transcribeSavedAudio(filePath, languageCodes, displayName, { stage, chunk, allowBackup = true, prompt = "", ffmpegRuntime = null }) {
  if (config.transcriptionTransport === "whisper") {
    const lang = whisperLanguageCode(languageCodes[0]);
    const res = await transcribeWithWhisper({
      audioPath: filePath,
      language: lang,
      prompt,
      dtw: lang !== "zh",
      ffmpegRuntime,
    });
    return { annotations: res.wordAnnotations, provider: "whisper", languageCodes: [lang] };
  }
  const openRouterHint = openRouterLanguage(languageCodes[0]);
  // A clip in which OpenRouter heard no words is an empty answer, exactly like
  // Direct's empty annotation list: callers already handle it (it is not cached,
  // and a bare span moves on to its context clip). Real 2026-11-16 RU take: the
  // 0.5 s "比" span threw here and its ±0.7 s context clip was never requested.
  const openRouter = async () => {
    try {
      assertActive(PROJECT_ROOT,activeLanguage());
      return (await transcribeOpenRouter({
        apiKey: openRouterKeyFor(config), model: config.transcribeModel, audioPath: filePath,
        ...(PRIVATE_VOICE?{fetchImpl:(url,options)=>PRIVATE_VOICE.fetch(url,options,{audioPath:filePath,parentWav:wavPath})}:{}),
        language: openRouterHint,
        onUsage: report=>recordProviderUsage(PROJECT_ROOT,{id:EPISODE_ID,language:activeLanguage(),stage:"stt",provider:"openrouter",...report}),
      })).wordAnnotations;
    } catch (error) {
      if (error instanceof TranscriptionResponseError && error.emptyResult === true) return [];
      throw error;
    }
  };
  if (config.transcriptionTransport === "openrouter")
    return { annotations: await openRouter(), provider: "openrouter", languageCodes: openRouterHint ? [openRouterHint] : [] };
  let provider = "gemini-direct";
  const annotations = await withOpenRouterBackup({
    stage,
    enabled: allowBackup && Boolean(config.openRouterBackupKey),
    backup: async () => { provider = "openrouter"; return openRouter(); },
    onFallback: (event) => {
      config.transcriptionTransport = "openrouter";
      config.fallbackEvents.push({ ...event, chunk });
      if (metadata) {
        metadata.transcriptionTransport = config.transcriptionTransport;
        metadata.fallbackEvents = config.fallbackEvents;
      }
      console.warn("VOICE_TRANSPORT_FALLBACK " + JSON.stringify(event));
    },
    primary: () => transcribeDirectAudio(filePath, languageCodes, displayName, config),
  });
  return { annotations, provider,
    languageCodes: provider === "openrouter" ? (openRouterHint ? [openRouterHint] : []) : languageCodes };
}

/**
 * A provider response for one exact clip is paid for once: it is saved and
 * reused by later attempts and resumed runs (key = exact bounds + hints).
 * Empty responses are not cached, so they may be requested again.
 * A backup (OpenRouter) answer is reused while STT runs on the backup; once
 * Gemini Direct is available again the same clip is asked once on Direct
 * WITHOUT a second backup call, and the backup answer is kept beside it as
 * extra evidence (`alternates`) for the strict recovery selection.
 */
async function cachedClipTranscription(cachePath, key, request) {
  const alternatePath = cachePath.replace(/\.json$/, ".openrouter.json");
  const readRecord = async (file) => {
    try {
      const saved = await readJson(file);
      return saved?.key === key && Array.isArray(saved.annotations) && saved.annotations.length ? saved : null;
    } catch (error) {
      if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
      return null;
    }
  };
  const withAlternates = async (record) => {
    const alternate = record.provider === "openrouter" ? null : await readRecord(alternatePath);
    return alternate ? { ...record, alternates: [alternate.annotations] } : record;
  };
  const saved = await readRecord(cachePath);
  if (saved && (saved.provider !== "openrouter" || config.transcriptionTransport === "openrouter") &&
      (config.transcriptionTransport !== "whisper" || saved.provider === "whisper"))
    return withAlternates(saved);
  let result;
  try {
    result = await request({ allowBackup: !saved });
  } catch (error) {
    if (saved) {
      // Visible, so a failed re-ask is never mistaken for new evidence.
      console.warn("GEMINI_CLIP_REASK_FAILED_KEPT_SAVED " + JSON.stringify({
        key, savedProvider: saved.provider, error: safeErrorMessage(error) }));
      return saved;
    }
    throw error;
  }
  const record = { key, ...result, model: config.transcribeModel, savedAt: new Date().toISOString() };
  if (!record.annotations?.length) return saved ?? record;
  if (saved && record.provider !== saved.provider)
    await fs.writeFile(alternatePath, JSON.stringify(saved, null, 2) + "\n");
  await fs.writeFile(cachePath, JSON.stringify(record, null, 2) + "\n");
  return withAlternates(record);
}

async function recoverActualWordClips({
  chunkText, originalAnnotations, audioPath, durationMs, outputDir,
  chunkNumber, ffmpegRuntime, transcriptionLanguages,
  windows = [{ startMs: 0, endMs: durationMs }],
}) {
  const words = sourceWords(chunkText);
  const expected = flattenExpected(words).map((entry) => ({
    text: entry.text,
    language: entry.han ? "zh" : "locale",
  }));
  const match = spokenMatch();
  const chunk = Number(chunkNumber);
  const directory = path.join(outputDir, "recovery-diagnostic", "chunk-" + chunkNumber);
  await fs.mkdir(directory, { recursive: true });
  const byTime = (a, b) => a.startMs - b.startMs || a.endMs - b.endMs;
  const originalPassBlocks = timedBlocks(originalAnnotations, durationMs).sort(byTime);
  const blocks = [...originalPassBlocks];
  const focusedTranscriptSources = [];
  // A focused provider pass can resolve repeated-phrase timing collisions in
  // the broad window transcripts. Use it only when the saved record explicitly
  // binds the approved model, provider word times, and SHA of this exact take.
  for (const name of (await fs.readdir(directory)).filter((item) =>
    item.startsWith("focus-") && item.endsWith(".json"))) {
    let record;
    try { record = await readJson(path.join(directory, name)); }
    catch (error) { if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error; continue; }
    const clipStartMs = record?.clipStartMs;
    const clipEndMs = record?.clipEndMs;
    const clipDurationMs = record?.actualClipDurationMs ?? clipEndMs - clipStartMs;
    if (record?.alignmentEvidence !== true || record.sourceAudioSha256 !== metadata.wavSha256 ||
        !["gemini-direct", "openrouter", "whisper"].includes(record.provider) ||
        record.model !== config.transcribeModel || !Array.isArray(record.annotations) || !record.annotations.length ||
        !Number.isFinite(clipStartMs) || !Number.isFinite(clipEndMs) || clipStartMs < 0 ||
        clipEndMs <= clipStartMs || clipEndMs > durationMs + 100 ||
        !Number.isFinite(clipDurationMs) || clipDurationMs <= 0 || clipDurationMs > clipEndMs - clipStartMs + 100)
      continue;
    const focused = timedBlocks(record.annotations, clipDurationMs).map((block) => ({
      ...block,
      startMs: block.startMs + clipStartMs,
      endMs: block.endMs + clipStartMs,
    }));
    if (!focused.length) continue;
    blocks.push(...focused);
    focusedTranscriptSources.push({ file: name, provider: record.provider,
      languageCodes: record.languageCodes ?? [], clipStartMs, clipEndMs, wordCount: focused.length });
  }
  blocks.sort(byTime);
  blocks.splice(0, blocks.length, ...dedupeSameWordBlocks(blocks));
  const chunkMandarinPhrases = [...new Set(
    (chunkText.match(/\p{Script=Han}+/gu) ?? []).map((p) => Array.from(p, simplifiedHan).join("")),
  )];
  const joinPromptTokens = (list) => list.reduce((out, tok) => {
    const s = String(tok ?? "");
    if (!s) return out;
    if (!out) return s;
    return (/\p{Script=Han}$/u.test(out) && /^\p{Script=Han}/u.test(s)) ? out + s : `${out} ${s}`;
  }, "");
  const whisperPromptFor = (hints, tokens = [], { from, to, padTokens = 0 } = {}) => {
    const code = whisperLanguageCode(hints[0]);
    if (code === "zh") {
      const gapHanzi = Array.from(tokens.filter((t) => /\p{Script=Han}/u.test(t)).join(""), simplifiedHan).join("");
      const exactLenPhrases = gapHanzi
        ? chunkMandarinPhrases.filter((p) => p.length === tokens.length && [...gapHanzi].every((ch) => p.includes(ch)))
        : [];
      const matchingPhrases = exactLenPhrases.length
        ? exactLenPhrases
        : (gapHanzi ? chunkMandarinPhrases.filter((p) => p.includes(gapHanzi) || [...gapHanzi].every((ch) => p.includes(ch))) : []);
      const vocab = matchingPhrases.length ? matchingPhrases : (gapHanzi ? [gapHanzi] : chunkMandarinPhrases);
      return vocab.length ? `以下是普通话的句子：${vocab.join("，")}。` : "";
    }
    if (padTokens > 0 && Number.isInteger(from) && Number.isInteger(to)) {
      const ctx = expected.slice(Math.max(0, from - padTokens), Math.min(expected.length, to + padTokens)).map((x) => x.text);
      return joinPromptTokens(ctx);
    }
    return joinPromptTokens(tokens);
  };
  let plan = buildRecoveryPlan(expected, blocks, durationMs, { match });
  // X-10 (real 2026-11-08 runs): a mixed-hint pass drops one language — RU
  // lost every Mandarin sentence, TG chunk 2 kept only the Mandarin. One
  // single-hint pass per language that is still MISSING, only over the
  // silence-bounded windows that contain a gap, over the SAME saved audio.
  // The strict DP then selects one time-ordered exact cover. Direct only:
  // On OpenRouter each pass sends its single ISO hint.
  const languagePasses = [];
  if (plan.gaps.length && transcriptionLanguages.length > 1 && config.transcriptionTransport !== "whisper") {
    const codesFor = (gap) => gap.language === "zh" ? [transcriptionLanguages.at(-1)]
      : gap.language === "locale" ? [transcriptionLanguages[0]] : transcriptionLanguages;
    for (const windowIndex of windowsTouching(windows, plan.gaps)) {
      const window = windows[windowIndex];
      const gapsHere = plan.gaps.filter((gap) => gap.startMs < window.endMs && gap.endMs > window.startMs);
      for (const code of [...new Set(gapsHere.flatMap(codesFor))]) {
        const name = `window-${pad2(windowIndex + 1)}-${code}`;
        try {
          const record = await cachedClipTranscription(path.join(directory, name + ".json"),
            `${window.startMs}-${window.endMs}-${code}`, async ({ allowBackup }) => {
              const clipPath = path.join(directory, `window-${pad2(windowIndex + 1)}.wav`);
              cutWavClip(audioPath, window.startMs, window.endMs, clipPath, ffmpegRuntime);
              return transcribeSavedAudio(clipPath, [code],
                `hsk-language-pass-${EPISODE_ID}-${chunkNumber}-${windowIndex + 1}-${code}`,
                { stage: "stt-language-pass", chunk, allowBackup });
            });
          for (const annotations of [record.annotations, ...(record.alternates ?? [])])
            blocks.push(...timedBlocks(offsetAnnotations(annotations, window.startMs), durationMs));
          languagePasses.push({ window: windowIndex + 1, languageCode: code, provider: record.provider, words: record.annotations.length });
        } catch (error) {
          languagePasses.push({ window: windowIndex + 1, languageCode: code, error: safeErrorMessage(error) });
        }
      }
    }
    await fs.writeFile(path.join(directory, "language-passes.json"),
      JSON.stringify({ sourceAudio: path.basename(audioPath), windows, languagePasses }, null, 2) + "\n");
    blocks.sort(byTime);
    blocks.splice(0, blocks.length, ...dedupeSameWordBlocks(blocks));
    plan = buildRecoveryPlan(expected, blocks, durationMs, { match });
  }
  const recovered = [];
  const unconfirmed = [];
  // Owner one-off exceptions for THIS take only (scripts/owner-span-exception.mjs).
  let ownerExceptions = null;
  try {
    ownerExceptions = validateOwnerSpanExceptions(await readJson(path.join(outputDir, OWNER_SPAN_EXCEPTIONS_FILE)));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const chunkAudioSha256 = ownerExceptions ? sha256(await fs.readFile(audioPath)) : null;
  // Bounded: at most 8 independently bounded spans per STT window.
  const maxRecoveryGaps = 8 * Math.max(windows.length, config.transcriptionTransport === "whisper" ? Math.ceil(durationMs / 15_000) : 1);
  if (plan.gaps.length > maxRecoveryGaps)
    throw new Error(`Recovery allows at most ${maxRecoveryGaps} bounded missing speech spans; found ${plan.gaps.length}.`);
  await fs.writeFile(path.join(directory, "plan.json"), JSON.stringify({
    sourceAudio: path.basename(audioPath), windows, originalAnnotations,
    missingGaps: plan.gaps, matchedTokenCount: plan.matchedTokenCount,
    expectedTokens: expected.length, focusedTranscriptSources,
  }, null, 2) + "\n");
  for (const gap of plan.gaps) {
    const isShortClitic = gap.tokens.length === 1 && /^[вксоиау]$/iu.test(gap.tokens[0]);
    if ((gap.noAudio || gap.endMs - gap.startMs < 80) && !isShortClitic) {
      unconfirmed.push({ startMs: gap.startMs, endMs: gap.endMs, expected: gap.tokens.join(" "), heard: "",
        reason: gap.noAudio ? "No audible clip between verified word boundaries." : "Recoverable speech clip is too short." });
      recovered.push(null);
      continue;
    }
    const clipStartMs = isShortClitic && gap.endMs - gap.startMs < 80 ? Math.max(0, gap.startMs - 300) : gap.startMs;
    const clipEndMs = isShortClitic && gap.endMs - gap.startMs < 80 ? Math.min(durationMs, gap.endMs + 300) : gap.endMs;
    const clipGap = { ...gap, startMs: clipStartMs, endMs: clipEndMs };
    const clipName = `span-${clipStartMs}-${clipEndMs}`;
    // A mixed RU/TG+Mandarin gap gets one single-hint pass per language
    // (a mixed hint drops one of them), on either transport.
    const hintSets = gap.language === "zh" ? [[transcriptionLanguages.at(-1)]]
        : gap.language === "locale" ? [[transcriptionLanguages[0]]]
          : transcriptionLanguages.map((code) => [code]);
    const clipPath = path.join(directory, clipName + ".wav");
    const gapBlocks = [];
    const gapBlocksByHint = new Map();
    const gapBlockGroupsByHint = new Map();
    const originalGapBlocks = originalPassBlocks.filter((b) =>
      b.startMs >= gap.startMs - 40 && b.endMs <= gap.endMs + 40 && b.endMs - b.startMs >= 60);
    const substitutionGroups = originalGapBlocks.length ? [originalGapBlocks] : [];
    const timedClipBlocks = (annotations, clipDurationMs, clipStartMs) =>
      timedBlocks(annotations, clipDurationMs).map((block) => ({
        ...block,
        startMs: block.startMs + clipStartMs,
        endMs: block.endMs + clipStartMs,
      }));
    const savedClipGroups = async () => {
      const groups = [];
      const names = (await fs.readdir(directory)).filter((name) => name.endsWith(".json"));
      for (const name of names) {
        let record;
        try { record = await readJson(path.join(directory, name)); }
        catch (error) { if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error; continue; }
        if (!Array.isArray(record?.annotations) || !record.annotations.length ||
            !["gemini-direct", "openrouter", "whisper"].includes(record.provider) ||
            record.model !== config.transcribeModel ||
            !Number.isFinite(record.clipStartMs) || !Number.isFinite(record.clipEndMs) ||
            record.clipStartMs < 0 || record.clipEndMs <= record.clipStartMs || record.clipEndMs > durationMs + 100)
          continue;
        const rawHint = record.languageCodes?.[0];
        const primaryPrefix = transcriptionLanguages[0].split("-")[0];
        const code = (rawHint === primaryPrefix || rawHint === transcriptionLanguages[0]) ? transcriptionLanguages[0]
          : ["zh", "zh-CN", "cmn-Hans-CN"].includes(rawHint) ? transcriptionLanguages.at(-1) : null;
        if (!code) continue;
        const blocks = timedClipBlocks(record.annotations,
          record.actualClipDurationMs ?? (record.clipEndMs - record.clipStartMs), record.clipStartMs);
        if (blocks.length) groups.push({ code, blocks, name,
          clipDurationMs: record.clipEndMs - record.clipStartMs });
      }
      return groups.sort((a, b) => a.clipDurationMs - b.clipDurationMs || a.name.localeCompare(b.name));
    };
    try {
      for (const hints of hintSets) {
        const label = hints.length ? hints.join("+") : "nohint";
        const record = await cachedClipTranscription(path.join(directory, `${clipName}-${label}.json`),
          `${clipStartMs}-${clipEndMs}-${label}`, async ({ allowBackup }) => {
            const actualMs = cutWavClip(audioPath, clipStartMs, clipEndMs, clipPath, ffmpegRuntime);
            return { ...(await transcribeSavedAudio(clipPath, hints.length ? hints : transcriptionLanguages,
              `hsk-recovery-${EPISODE_ID}-${chunkNumber}-${clipName}-${label}`,
              { stage: "stt-recovery", chunk, allowBackup, prompt: whisperPromptFor(hints, gap.tokens), ffmpegRuntime })),
            clipStartMs, clipEndMs, actualClipDurationMs: actualMs };
          });
        const clipMs = record.actualClipDurationMs ?? (clipEndMs - clipStartMs);
        const passGroups = [record.annotations, ...(record.alternates ?? [])]
          .map((annotations) => timedClipBlocks(annotations, clipMs, clipStartMs));
        const passBlocks = passGroups.flat();
        substitutionGroups.push(...passGroups);
        gapBlocks.push(...passBlocks);
        if (hints.length === 1) {
          const code = hints[0];
          gapBlocksByHint.set(code, [...(gapBlocksByHint.get(code) ?? []), ...passBlocks]);
          gapBlockGroupsByHint.set(code, [...(gapBlockGroupsByHint.get(code) ?? []), ...passGroups]);
        }
      }
      // Reuse earlier provider-timed clips from this immutable voice take.
      // Their exact offsets, language hints and model are saved in this run
      // folder; only annotations fully inside the current gap may be selected.
      for (const group of await savedClipGroups()) {
        const inside = group.blocks.filter((block) =>
          block.startMs >= clipStartMs - 120 && block.endMs <= clipEndMs + 120);
        if (!inside.length) continue;
        substitutionGroups.push(inside);
        gapBlocks.push(...inside);
        gapBlocksByHint.set(group.code, [...(gapBlocksByHint.get(group.code) ?? []), ...inside]);
        const prior = gapBlockGroupsByHint.get(group.code) ?? [];
        if (!prior.some((candidate) => candidate.length === inside.length &&
            candidate.every((block, index) => block.startMs === inside[index].startMs && block.endMs === inside[index].endMs && block.text === inside[index].text)))
          gapBlockGroupsByHint.set(group.code, [...prior, inside]);
      }
      gapBlocks.sort(byTime);
      let selected;
      try {
        selected = selectRecoveredBlocks(gap.tokens, gapBlocks, { match });
        if (isShortClitic && selected.length === 1 && selected[0].startMs < gap.startMs) {
          selected[0] = { ...selected[0], startMs: gap.startMs, endMs: Math.max(gap.startMs, selected[0].endMs) };
        }
      } catch (firstError) {
        const expectedRunTokens = expected.slice(gap.from, gap.to);
        const runs = [];
        for (const entry of expectedRunTokens) {
          const previous = runs.at(-1);
          if (!previous || previous.language !== entry.language)
            runs.push({ language: entry.language, tokens: [entry.text], selected: null });
          else previous.tokens.push(entry.text);
        }
        const languageCode = (language) => language === "zh"
          ? transcriptionLanguages.at(-1) : transcriptionLanguages[0];

        // A mixed-language gap can contain a complete, verified Hanzi run and
        // an unverified locale run (or vice versa). Use the provider-timed edge
        // of the verified neighboring run to isolate only the missing script;
        // never estimate a cut point or substitute a transcript.
        if (gap.language === "mixed" && runs.length > 1) {
          let previousEndMs = gap.startMs;
          for (const run of runs) {
            const code = languageCode(run.language);
            const candidateGroups = gapBlockGroupsByHint.get(code) ?? [];
            for (const candidates of candidateGroups) {
              const inOrder = candidates.filter((block) => block.startMs >= previousEndMs - 120 &&
                block.startMs >= gap.startMs - 120 && block.endMs <= gap.endMs + 120);
              try {
                run.selected = selectRecoveredBlocks(run.tokens, inOrder, { match });
                break;
              } catch { /* Try another saved clip for this script run. */ }
            }
            if (run.selected) previousEndMs = run.selected.at(-1).endMs;
          }
          for (let runIndex = 0; runIndex < runs.length; runIndex += 1) {
            const run = runs[runIndex];
            if (run.selected) continue;
            const before = runs.slice(0, runIndex).reverse().find((item) => item.selected);
            const after = runs.slice(runIndex + 1).find((item) => item.selected);
            const clipStartMs = before?.selected.at(-1).endMs ?? gap.startMs;
            const clipEndMs = after?.selected[0].startMs ?? gap.endMs;
            const code = languageCode(run.language);
            if (!code || clipEndMs - clipStartMs < 80) continue;
            const runName = `language-run-${clipStartMs}-${clipEndMs}-${String(runIndex + 1).padStart(2, "0")}-${code}`;
            const runPath = path.join(directory, runName + ".wav");
            const record = await cachedClipTranscription(path.join(directory, runName + ".json"),
              `${clipStartMs}-${clipEndMs}-${code}`, async ({ allowBackup }) => {
                const actualMs = cutWavClip(audioPath, clipStartMs, clipEndMs, runPath, ffmpegRuntime);
                return { ...(await transcribeSavedAudio(runPath, [code],
                  `hsk-language-run-${EPISODE_ID}-${chunkNumber}-${runIndex + 1}-${code}`,
                  { stage: "stt-language-run", chunk, allowBackup, prompt: whisperPromptFor([code], run.tokens), ffmpegRuntime })),
                clipStartMs, clipEndMs, actualClipDurationMs: actualMs };
              });
            const runBlocks = [record.annotations, ...(record.alternates ?? [])]
              .flatMap((annotations) => timedClipBlocks(annotations,
                record.actualClipDurationMs ?? (clipEndMs - clipStartMs), clipStartMs));
            gapBlocks.push(...runBlocks);
            gapBlocksByHint.set(code, [...(gapBlocksByHint.get(code) ?? []), ...runBlocks]);
            try { run.selected = selectRecoveredBlocks(run.tokens, runBlocks, { match }); }
            catch { /* Keep the gate closed if this focused pass is still wrong. */ }
          }
          // Owner rule 2026-11-23 per script run: a run still unconfirmed may
          // take the bounded timed near-miss substitution from one pass, inside
          // the provider-measured edges of its verified neighbouring runs.
          for (let runIndex = 0; runIndex < runs.length; runIndex += 1) {
            const run = runs[runIndex];
            if (run.selected) continue;
            const before = runs.slice(0, runIndex).reverse().find((item) => item.selected);
            const after = runs.slice(runIndex + 1).find((item) => item.selected);
            const window = { startMs: before?.selected.at(-1).endMs ?? gap.startMs, endMs: after?.selected[0].startMs ?? gap.endMs };
            let best = null;
            for (const group of [...substitutionGroups, ...[...gapBlockGroupsByHint.values()].flat()]) {
              const candidate = selectTimedSubstitution(run.tokens, dedupeSameWordBlocks(group), { match, gap: window });
              const exact = candidate?.pairs.filter((p) => p.kind === "exact").length ?? -1;
              if (candidate && (!best || exact > best.exact)) best = { ...candidate, exact };
            }
            if (best) {
              run.selected = best.blocks;
              run.substitutedPairs = best.pairs.filter((p) => p.kind !== "exact");
            }
          }
          if (runs.every((run) => run.selected)) {
            selected = runs.flatMap((run) => run.selected);
            const pairs = runs.flatMap((run) => run.substitutedPairs ?? []);
            if (pairs.length) {
              metadata.ownerTimedSubstitutions ??= [];
              if (!metadata.ownerTimedSubstitutions.some((item) => item.chunk === chunk && item.startMs === gap.startMs))
                metadata.ownerTimedSubstitutions.push({ chunk, startMs: gap.startMs, endMs: gap.endMs,
                  rule: "owner-2026-11-23-timed-near-miss", pairs });
              console.warn("OWNER_TIMED_SUBSTITUTION " + JSON.stringify(pairs));
            }
          }
        }

        // A single-script clip may contain an exact prefix followed by dropped
        // words. Re-transcribe only that unverified tail, starting at the last
        // provider-timed word; this is especially useful when the recognizer
        // omits a repeated Hanzi phrase at the end of a mixed narration gap.
        if (!selected && runs.length === 1) {
          const run = runs[0];
          const code = languageCode(run.language);
          const candidates = gapBlocksByHint.get(code) ?? [];
          let prefix = null;
          let prefixLength = 0;
          for (let length = run.tokens.length - 1; length > 0; length -= 1) {
            try {
              prefix = selectRecoveredBlocks(run.tokens.slice(0, length), candidates, { match });
              prefixLength = length;
              break;
            } catch { /* Try a shorter exact prefix. */ }
          }
          if (prefix && code) {
            const tailStartMs = prefix.at(-1).endMs;
            if (gap.endMs - tailStartMs >= 80) {
              const tailTokens = run.tokens.slice(prefixLength);
              const tailName = `verified-tail-${tailStartMs}-${gap.endMs}-${code}`;
              const tailPath = path.join(directory, tailName + ".wav");
              const record = await cachedClipTranscription(path.join(directory, tailName + ".json"),
                `${tailStartMs}-${gap.endMs}-${code}`, async ({ allowBackup }) => {
                  const actualMs = cutWavClip(audioPath, tailStartMs, gap.endMs, tailPath, ffmpegRuntime);
                  return { ...(await transcribeSavedAudio(tailPath, [code],
                    `hsk-verified-tail-${EPISODE_ID}-${chunkNumber}-${code}`,
                    { stage: "stt-language-tail", chunk, allowBackup, prompt: whisperPromptFor([code], tailTokens), ffmpegRuntime })),
                  clipStartMs: tailStartMs, clipEndMs: gap.endMs, actualClipDurationMs: actualMs };
                });
              const tailBlocks = [record.annotations, ...(record.alternates ?? [])]
                .flatMap((annotations) => timedClipBlocks(annotations,
                  record.actualClipDurationMs ?? (gap.endMs - tailStartMs), tailStartMs));
              gapBlocks.push(...tailBlocks);
              try {
                selected = [...prefix, ...selectRecoveredBlocks(tailTokens, tailBlocks, { match })];
              } catch { /* The unverified tail remains a hard blocker. */ }
            }
          }
        }

        // One bounded second request per unconfirmed span: the same saved
        // audio with ~0.7 s of neighbouring speech on each side, because a
        // bare 1 s clip loses context (real RU one-take: "HSK AI" → "HSGKAI").
        // Neighbour words are extras the strict selection discards; the
        // missing words must still be heard exactly, inside the span.
        // Wider windows (~1.5 s, then ~2.5 s each side) are tried only when the
        // first one fails: identical audio returns an identical transcript, and
        // a different neighbourhood is what lets the recognizer hear the word.
        for (const padMs of [700, 1500, 2500]) {
          if (selected) break;
          const contextStart = Math.max(0, gap.startMs - padMs);
          const contextEnd = Math.min(durationMs, gap.endMs + padMs);
          const contextName = `context-${contextStart}-${contextEnd}`;
          const contextPath = path.join(directory, contextName + ".wav");
          // Owner 2026-11-23 (OpenRouter, one ISO hint per request): a Mandarin
          // word inside Tajik/Russian speech is often heard only under the
          // OTHER hint ("Дар инкор 了" -> zh "in kor", tg "ин кор ла"). Try the
          // gap's own hint first, then each other production language.
          const contextHints = [hintSets[0], ...transcriptionLanguages.map((code) => [code])
            .filter((hints) => hints.join("+") !== hintSets[0].join("+"))];
          for (const hints of contextHints) {
            const label = hints.join("+") || "nohint";
            const record = await cachedClipTranscription(path.join(directory, `${contextName}-${label}.json`),
              `${contextStart}-${contextEnd}-${label}`, async ({ allowBackup }) => {
                const actualMs = cutWavClip(audioPath, contextStart, contextEnd, contextPath, ffmpegRuntime);
                return { ...(await transcribeSavedAudio(contextPath, hints.length ? hints : transcriptionLanguages,
                  `hsk-recovery-${EPISODE_ID}-${chunkNumber}-${contextName}-${label}`,
                  { stage: "stt-recovery", chunk, allowBackup, prompt: whisperPromptFor(hints, gap.tokens, { from: gap.from, to: gap.to, padTokens: padMs >= 1500 ? 5 : 3 }), ffmpegRuntime })),
                clipStartMs: contextStart, clipEndMs: contextEnd, actualClipDurationMs: actualMs };
              });
            const inside = [record.annotations, ...(record.alternates ?? [])]
              .map((annotations) => timedBlocks(annotations, record.actualClipDurationMs ?? (contextEnd - contextStart)))
              .flatMap((group) => { substitutionGroups.push(group.map((b) => ({ ...b, startMs: b.startMs + contextStart, endMs: b.endMs + contextStart }))); return group; })
              .map((b) => ({ ...b, startMs: b.startMs + contextStart, endMs: b.endMs + contextStart }))
              // Provider times are kept as returned; only words lying inside the
              // span (±120 ms tolerance) may fill it. A word that overlaps the span
              // by ≥60 ms but starts/ends past the tolerance (real OpenRouter RU
              // 2026-11-23: "до 看 или", 看 heard "кан" 3.2–3.6 s in the context
              // pass while the verified "до" ends at 3.5 s) is kept at the
              // INTERSECTION of its provider span and the verified gap: both
              // bounds are provider-measured, nothing is estimated.
              .flatMap((b) => {
                if (b.startMs >= gap.startMs && b.endMs <= gap.endMs) return [b];
                const startMs = Math.max(b.startMs, gap.startMs);
                const endMs = Math.min(b.endMs, gap.endMs);
                if (b.startMs >= gap.startMs - 120 && b.endMs <= gap.endMs + 120 && endMs > startMs) {
                  return [{ ...b, startMs, endMs }];
                }
                return endMs - startMs >= 60 ? [{ ...b, startMs, endMs, clampedToVerifiedGap: true }] : [];
              });
            gapBlocks.push(...inside);
            if (inside.length) substitutionGroups.push(inside);
            try {
              selected = selectRecoveredBlocks(gap.tokens, inside, { match });
              break;
            } catch { /* Try the next language hint. */ }
          }
        }
        // Combine verified provider-timed blocks gathered across focused/context
        // passes of this same immutable take (e.g. one context pass hears "Бу ё мей"
        // and another hears "Бигӯ", strictly in time order inside the gap).
        if (!selected && gapBlocks.length) {
          try {
            selected = selectRecoveredBlocks(gap.tokens, dedupeSameWordBlocks(gapBlocks), { match });
          } catch { /* Fall through to bounded timed substitution. */ }
        }
        // Owner rule 2026-11-23: a word timed at its exact place but written
        // as a translation or with one trivial letter wrong takes the
        // script's correct form at that provider slot (bounded; see
        // selectTimedSubstitution). Prefer the pass with most exact words.
        if (!selected) {
          let best = null;
          for (const group of substitutionGroups) {
            const candidate = selectTimedSubstitution(gap.tokens, dedupeSameWordBlocks(group), { match, gap });
            const exact = candidate?.pairs.filter((p) => p.kind === "exact").length ?? -1;
            if (candidate && (!best || exact > best.exact)) best = { ...candidate, exact };
          }
          if (best) {
            selected = best.blocks;
            metadata.ownerTimedSubstitutions ??= [];
            if (!metadata.ownerTimedSubstitutions.some((item) => item.chunk === chunk && item.startMs === gap.startMs))
              metadata.ownerTimedSubstitutions.push({ chunk, startMs: gap.startMs, endMs: gap.endMs,
                rule: "owner-2026-11-23-timed-near-miss", pairs: best.pairs.filter((p) => p.kind !== "exact") });
            console.warn("OWNER_TIMED_SUBSTITUTION " + JSON.stringify(best.pairs.filter((p) => p.kind !== "exact")));
          }
        }
        if (!selected) throw firstError;
      }
      recovered.push(selected);
    } catch (error) {
      // Keep going: every other gap's evidence is saved now (a network error
      // on one clip re-requests only that clip next run), so one run shows
      // the complete list of words the provider did not confirm.
      const excepted = ownerSpanException({ record: ownerExceptions, chunk, audioSha256: chunkAudioSha256, gap, gapBlocks });
      if (excepted) {
        recovered.push([excepted.block]);
        metadata.ownerSpanExceptions ??= [];
        if (!metadata.ownerSpanExceptions.some((item) => item.chunk === chunk && item.startMs === gap.startMs))
          metadata.ownerSpanExceptions.push(excepted.applied);
        console.warn("OWNER_SPAN_EXCEPTION_APPLIED " + JSON.stringify(excepted.applied));
        continue;
      }
      unconfirmed.push({ startMs: gap.startMs, endMs: gap.endMs, expected: gap.tokens.join(" "),
        heard: gapBlocks.map((b) => b.text).join(" "), reason: safeErrorMessage(error),
        ...(isUnansweredRequest(error) ? { unanswered: true } : {}) });
    }
  }
  if (unconfirmed.length) {
    await fs.writeFile(path.join(directory, "unconfirmed-gaps.json"), JSON.stringify(unconfirmed, null, 2) + "\n");
    throw Object.assign(new Error(`Recovery could not confirm ${unconfirmed.length} of ${plan.gaps.length} spans: ` +
      unconfirmed.map((u) => `${u.startMs}-${u.endMs} "${u.expected}" heard "${u.heard}"`).join("; ")),
    { unansweredSpans: unconfirmed.filter((u) => u.unanswered).length });
  }
  await fs.rm(path.join(directory, "unconfirmed-gaps.json"), { force: true });
  const joined = mergeRecoveredBlocks(expected, blocks, plan, recovered);
  const joinedAnnotations = joined.map((b) => ({
    text: b.text,
    startOffset: (b.startMs / 1000).toFixed(3) + "s",
    endOffset: (b.endMs / 1000).toFixed(3) + "s",
  }));
  const verified = alignWords(chunkText, joinedAnnotations, durationMs);
  if (verified.mismatches.length) {
    await fs.writeFile(path.join(directory, "unverified-merge.json"), JSON.stringify({
      expectedTokenCount: expected.length,
      mismatches: verified.mismatches,
      joinedAnnotations,
    }, null, 2) + "\n");
    throw new Error("Recovered words still failed exact whole-narration word alignment: " +
      JSON.stringify(verified.mismatches.slice(0, 12)));
  }
  await fs.rm(path.join(directory, "unverified-merge.json"), { force: true });
  await fs.writeFile(path.join(directory, "verified-merge.json"), JSON.stringify({
    provider: config.transcriptionTransport, model: config.transcribeModel,
    windows, languagePasses, actualClipOffsets: plan.gaps,
    wordAnnotations: joinedAnnotations, exactAlignment: true,
  }, null, 2) + "\n");
  return { wordAnnotations: joinedAnnotations, alignment: verified, transcript: chunkText,
    recoverySpans: plan.gaps.length, languagePasses: languagePasses.length };
}

function safeErrorMessage(error) {
  return redactCredentials(error?.message ?? error);
}

async function findVerifiedSampleFallback({ episodeId, episode, narration, textHash, profile }) {
  if (profile.sampleEpisodeId !== episodeId || !profile.sampleAudio || !profile.sampleCaptions)
    return null;
  const audioPath = path.resolve(PROJECT_ROOT, profile.sampleAudio);
  const captionsPath = path.resolve(PROJECT_ROOT, profile.sampleCaptions);
  if (
    !audioPath.startsWith(PROJECT_ROOT + path.sep) ||
    !captionsPath.startsWith(PROJECT_ROOT + path.sep)
  ) return null;
  const sampleRoot = path.dirname(audioPath);
  const metadata = await readJson(path.join(sampleRoot, "metadata.json"));
  try {
    assertReusableVoiceMetadata(metadata, profile);
  } catch {
    return null;
  }
  if (
    metadata.sampleOnly !== true ||
    metadata.status !== "ready-for-owner-audition" ||
    metadata.episodeId !== episodeId ||
    metadata.episodeNarrationHash !== narrationHash(episode) ||
    (metadata.narrationTextHash !== textHash && metadata.auditionTextHash !== textHash) ||
    metadata.provider !== profile.provider ||
    metadata.ttsModel !== profile.ttsModel ||
    metadata.voice !== profile.voiceName ||
    metadata.transcriptionModel !== profile.transcriptionModel ||
    metadata.transcriptionUploadDeleted !== true
  ) return null;
  const savedText = (await fs.readFile(path.join(sampleRoot, "tts-input.txt"), "utf8")).trim();
  if (savedText !== narration) return null;
  const transcription = await readJson(path.join(sampleRoot, "transcription.json"));
  if (!Array.isArray(transcription.wordAnnotations) || !transcription.wordAnnotations.length)
    return null;
  const alignment = alignWords(narration, transcription.wordAnnotations, metadata.audioDurationMs);
  if (alignment.mismatches.length) return null;
  const vtt = await fs.readFile(captionsPath, "utf8");
  const cueTexts = vtt
    .replace(/^\uFEFF/, "")
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const lines = block.split("\n");
      const timeIndex = lines.findIndex((line) => line.includes("-->"));
      return timeIndex < 0 ? [] : [lines.slice(timeIndex + 1).join(" ")];
    })
    .join(" ");
  const words = (value) =>
    (value.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
      .map((word) => tokenParts(word)[0])
      .join(" ");
  const wordCueCount = cueTexts.split(/\s+/).filter(Boolean).length;
  const sourceWordCount = narration.match(/[\p{L}\p{M}\p{N}]+/gu)?.length ?? 0;
  if (
    words(cueTexts) !== words(narration) ||
    wordCueCount === 0 ||
    wordCueCount / sourceWordCount < 0.8
  ) return null;
  await Promise.all([fs.access(audioPath), fs.access(captionsPath)]);
  return {
    audioPath,
    captionsPath,
    wavPath: path.join(sampleRoot, "voice.wav"),
    transcriptionPath: path.join(sampleRoot, "transcription.json"),
    metadata,
    transcription,
    alignment,
  };
}

async function archiveRejectedFile(filePath) {
  try {
    await fs.access(filePath);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
  const parsed = path.parse(filePath);
  for (let suffix = 0; ; suffix += 1) {
    const candidate = path.join(
      parsed.dir,
      `${parsed.name}-unmatched-attempt${suffix ? `-${suffix}` : ""}${parsed.ext}`,
    );
    try {
      await fs.access(candidate);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
      await fs.rename(filePath, candidate);
      return candidate;
    }
  }
}

requireEpisodeId(EPISODE_ID);
if (PLATFORM && !["tiktok","threads","instagram"].includes(PLATFORM)) {
  throw new Error("Only the local tiktok review variant is supported here.");
}
if (CLI_OPTIONS.includes("--resume") && !RESUME_FOLDER_NAME) {
  throw new Error("--resume requires an existing Gemini production folder name.");
}
if (
  RESUME_FOLDER_NAME &&
  !/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/.test(RESUME_FOLDER_NAME)
) {
  throw new Error(
    "--resume must name a timestamped folder under this episode's gemini-production directory.",
  );
}
assertActive(PROJECT_ROOT,activeLanguage());
const sourceRevision = PRIVATE_VOICE ? await PRIVATE_VOICE.sourceProof() : requireFreshGitMain();
assertNotPreviouslyPublished(EPISODE_ID);
assertReviewMediaMutable({root:PROJECT_ROOT,reviewRoot:reviewDir(EPISODE_ID),id:EPISODE_ID,language:activeLanguage(),platform:PLATFORM??null});
const voiceProfile = await requireApprovedVoiceProfile(EPISODE_ID);
if(voiceProfile.scope==="expert")await assertExpertMediaUnposted(PROJECT_ROOT,EPISODE_ID,languageFromCode(voiceProfile.locale));
if (voiceProfile.scope==="expert" && PLATFORM) throw Error("Expert uses a single CTA-free take; no platform-specific voice");
if (voiceProfile.provider !== "gemini-api" && !(voiceProfile.provider === "openrouter-fish-audio" && (voiceProfile.scope === "expert" || ["ru-RU", "uz-UZ"].includes(voiceProfile.locale)))) {
  throw new Error("Faol ovoz profili Gemini API yoki ruxsat etilgan OpenRouter Fish Audio provayderiga mos emas.");
}
const targetReviewDir = PLATFORM
  ? path.join(reviewDir(EPISODE_ID), PLATFORM)
  : reviewDir(EPISODE_ID);
const episodePath = PLATFORM
  ? path.join(targetReviewDir, "episode.json")
  : (await getEpisode(EPISODE_ID,{requireEditorialReview:voiceProfile.scope==="expert"})).filePath;
const rawEpisode = await readJson(episodePath);
const episode = normalizeEpisode(rawEpisode);
if(PLATFORM)assertSeparateCtaReview(episode,PLATFORM,{variant:true});
assertVoiceEpisodeLanguage(episode, voiceProfile);
if (episode.id !== EPISODE_ID) {
  throw new Error("Review episode ID does not match the requested episode.");
}
validateEpisode(episode);
assertToneContrastClaims(episode);
const visualSystem = await readJson(path.join(PROJECT_ROOT, "content", "visual-system.json"));
if(episode.kind==="expert"&&voiceProfile.scope==="expert") {
  // Source/shot contract was validated by getEpisode and validateEpisode. No CTA cache or registration.
  if(episode.scenes.some(scene=>scene.kind==="cta"))throw Error("Expert CTA is forbidden");
  await assertLessonArtReviewed(episode);
} else {
  validateLessonPresentation(episode, visualSystem.lessonPresentation);
  await requireCurrentCta(episode);
}
// A separately registered TikTok variant has its own review and publication
// lifecycle. Do not let another platform's scheduled root status block its
// first voice render; the platform-specific approval check below still guards
// any TikTok voice that has already been approved.
const previousStatus = PLATFORM
  ? await readJson(path.join(targetReviewDir, "status.json"))
  : await readStatus(EPISODE_ID);
if (
  [
    "owner-approved-for-zernio-publishing",
    "zernio-published",
    "zernio-scheduled",
    "zernio-publication-processing",
    "zernio-publication-partial",
    "zernio-publication-failed",
  ].includes(previousStatus.stage) ||
  ["owner-approved-for-zernio-publishing", "published", "scheduled"].includes(
    episode.publishingStatus,
  )
) {
  throw new Error("Approved or published episode voice cannot be replaced.");
}
try {
  await fs.access(path.join(targetReviewDir, "approval.json"));
  throw new Error("An owner approval record exists; voice regeneration is blocked.");
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}
if (episode.voiceTextHash && episode.voiceTextHash !== narrationHash(episode)) {
  throw new Error(
    "Saved voice script fingerprint no longer matches the narration.",
  );
}

const tiktokCtaScene = PLATFORM
  ? episode.scenes.find((scene) => scene.kind === "cta")
  : null;
if (PLATFORM && !tiktokCtaScene) {
  throw new Error("TikTok review variant is missing its CTA scene.");
}
const narration = (PLATFORM
  ? tiktokCtaScene.narration
  : episode.scenes.map((scene) => scene.narration.trim()).join(" "))
  .replace(/\s+/g, " ")
  .trim();
if (!narration) throw new Error("Episode has no narration to voice.");
const transcriptionLanguages = voiceTranscriptionLanguages(voiceProfile);
const currentNarrationHash = narrationHash(episode);
if (episode.voiceTextHash && episode.voiceTextHash !== currentNarrationHash) {
  throw new Error("Saved voice script fingerprint no longer matches the narration.");
}
if(PLATFORM){
  const base=await readJson(path.join(reviewDir(EPISODE_ID),"episode.json"));
  assertSeparateCtaReviewBase(base,episode,PLATFORM);
  if(!await hasCurrentImportedVoice(base,voiceProfile,{projectRoot:PROJECT_ROOT}))
    throw Error(PLATFORM+" review needs a verified original lesson voice and cues before any provider call or reuse.");
}
if (!RESUME_FOLDER_NAME && !NEW_TAKE && !CLI_OPTIONS.includes("--resume") &&
    await hasCurrentImportedVoice(episode, voiceProfile, { projectRoot: PROJECT_ROOT })) {
  await new Promise((resolve) => process.stdout.write(
    "Matching imported voice and word-timed captions are intact; reusing the first take without TTS/STT calls.\n",
    resolve,
  ));
  process.exit(0);
}
assertNoExpertSampleRepurchase(voiceProfile,EPISODE_ID);

const config = await loadVoiceEnvironment(voiceProfile);
// Downstream import/render use system FFmpeg/FFprobe: prove they exist first.
requireSystemMediaTools();
episode.voiceTextHash = currentNarrationHash;
await writeJson(episodePath, episode);
await fs.writeFile(path.join(targetReviewDir, "tts-input.txt"), `${narration}\n`, "utf8");
const writeTargetStatus = (status) => PLATFORM
  ? writeJson(path.join(targetReviewDir, "status.json"), status)
  : writeStatus(EPISODE_ID, status);
await writeTargetStatus({
  stage: "gemini-voice-generating",
  sourceRevision,
  updatedAt: new Date().toISOString(),
  provider: config.apiProvider === "openrouter" ? "OpenRouter (Gemini models)" : voiceProfile.serviceName,
  apiTransport: config.apiProvider,
  voiceProfileId: voiceProfile.profileId,
  voice: voiceProfile.voiceName,
  voiceTextHash: currentNarrationHash,
});

const productionRoot = path.join(targetReviewDir, "gemini-production");
const textHash = createHash("sha256").update(narration, "utf8").digest("hex");
const ttsSource = PLATFORM ? { ...episode, scenes: [tiktokCtaScene] } : episode;
const reusableCta = episode.scenes.at(-1)?.kind === "cta" ? episode.scenes.at(-1) : null;
const ctaCacheRoot = path.join(PROJECT_ROOT, ".cta-voice-cache");
// Preserve the existing generation plan for a previously saved episode.
// Only a fresh generation may opt into the separate cached ending.
const priorTakes = await fs.readdir(productionRoot).catch(error => {
  if (error.code === "ENOENT") return [];
  throw error;
});
const useCache = voiceProfile.status === "approved" && reusableCta && ONE_TAKE && !NEW_TAKE;
// Owner 2026-11-17: every verified CTA voice and its subtitles are kept and
// reused, never voiced again — also the recording kept on the other transport
// ("oldingi yasalgan videolardan olib qo'yish"); the take's own one first.
let cachedCta = useCache
  ? await findCtaVoiceForTake(ctaCacheRoot, reusableCta.narration, voiceProfile, [], config.apiProvider)
  : null;
// A separately voiced TikTok ending can use a verified prior episode's
// exact CTA even when this episode has a preserved, unaligned attempt.
if (cachedCta && PLATFORM && !RESUME_FOLDER_NAME) {
  const dir = await fs.mkdtemp(path.join(targetReviewDir, ".cached-cta-"));
  try {
    const wav = path.join(dir, "voice.wav");
    const vtt = path.join(dir, "captions.vtt");
    await fs.writeFile(wav, cachedCta.wav);
    const { readMediaDurationMs } = await import("./media-duration.mjs");
    const alignment = alignWords(reusableCta.narration, cachedCta.words, readMediaDurationMs(wav));
    if (!alignment.captions?.length) throw new Error("Saved CTA word timings no longer match its text.");
    await fs.writeFile(vtt, writeVtt(alignment.captions));
    execFileSync(process.execPath, [
      path.join(PROJECT_ROOT, "scripts", "import-voice.mjs"), EPISODE_ID, wav, vtt, "--platform", PLATFORM,
    ], { cwd: PROJECT_ROOT, stdio: "inherit", env: languageEnvironment() });
    await writeJson(path.join(targetReviewDir, "cta-voice-reuse.json"), { key: cachedCta.key, source: cachedCta.source });
    console.log("Reused verified TikTok CTA; no TTS or STT calls.");
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
  process.exit(0);
}
if (cachedCta && priorTakes.some(name => /^\d{4}-/u.test(name))) {
  const plans = await Promise.all(priorTakes.filter(name => /^\d{4}-/u.test(name)).map(async name => {
    try { return await readJson(path.join(productionRoot, name, "metadata.json")); }
    catch (error) { if (error.code === "ENOENT") return null; throw error; }
  }));
  if (plans.some(plan => plan?.narrationTextHash === textHash &&
      (RESUME_FOLDER_NAME ? !plan.reusedCtaVoiceKey : plan.reusedCtaVoiceKey !== cachedCta.key)))
    cachedCta = null;
}
// "continuous-pilot" is the stored id of one-take audio since the pilot;
// kept unchanged so saved takes stay resumable (checkpoints compare it).
const ttsMode = cachedCta ? "continuous-with-cached-cta" : (ONE_TAKE ? "continuous-pilot" : "scene");
const ttsChunks = cachedCta
  ? [...(PLATFORM ? [] : createContinuousTtsChunks({ ...episode, scenes: episode.scenes.slice(0, -1) })),
      ...createContinuousTtsChunks({ ...episode, scenes: [reusableCta] })]
  : ONE_TAKE
  ? createContinuousTtsChunks(ttsSource, { expectedNarration: narration })
  : createTtsChunks(ttsSource);
if (!ttsChunks.length) throw new Error("No narration chunks were created.");
if (!RESUME_FOLDER_NAME && !NEW_TAKE) {
  const checkpoint = await findReusableVoiceCheckpoint({
    productionRoot,
    profile: voiceProfile,
    expected: {
      episodeId: EPISODE_ID,
      platform: PLATFORM ?? null,
      apiTransport: config.apiProvider,
      narrationTextHash: textHash,
      ttsGenerationMode: ttsMode,
      ttsChunkCount: ttsChunks.length,
    },
  });
  if (checkpoint) {
    RESUME_FOLDER_NAME = checkpoint.folderName;
    console.log(`Resuming verified TTS checkpoint ${checkpoint.folderName}; saved audio will not be regenerated.`);
  } else {
    // X-05/X-08: never silently buy another paid take of identical narration
    // while a saved take exists that automatic resume cannot use.
    const savedTakes = await findUnresumableSavedTakes({
      productionRoot,
      profile: voiceProfile,
      expected: {
        episodeId: EPISODE_ID,
        platform: PLATFORM ?? null,
        apiTransport: config.apiProvider,
        narrationTextHash: textHash,
        ttsGenerationMode: ttsMode,
        ttsChunkCount: ttsChunks.length,
      },
    });
    if (savedTakes.length) {
      const list = savedTakes.map((take) => `${take.folderName} (${take.status ?? "unknown"}: ${take.reason})`).join("; ");
      const reason = `A saved paid take of this exact narration already exists and was not resumed automatically: ${list}. ` +
        "No new TTS was requested. Listen to it first: re-import an imported take with content:import-voice, " +
        "resume a SHA-verified one with --resume <folder>, or buy a new take explicitly with --new-take.";
      await writeTargetStatus({
        stage: "gemini-voice-blocked", sourceRevision, updatedAt: new Date().toISOString(),
        voiceProfileId: voiceProfile.profileId, voiceTextHash: currentNarrationHash,
        reason, savedTakes,
      });
      throw new Error(reason);
    }
  }
}
if(PRIVATE_VOICE)await PRIVATE_VOICE.commitCanonicalPlan({
  mode:ttsMode,narrationHash:currentNarrationHash,chunks:ttsChunks.map(chunk=>({textSha256:sha256(canonicalSpokenTtsText(chunk.text,voiceProfile.locale,FISH_AUDIO_FREE_TTS_MODELS.has(config.ttsModel))),sceneIds:chunk.sceneIds}))
});
const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const outputDir = path.join(productionRoot, RESUME_FOLDER_NAME ?? timestamp);
await fs.mkdir(outputDir, { recursive: true });
const wavPath = path.join(outputDir, "voice.wav");
const mp3Path = path.join(outputDir, "voice.mp3");
const transcriptionPath = path.join(outputDir, "transcription.json");
const metadataPath = path.join(outputDir, "metadata.json");
const checkpointPath = path.join(outputDir, "checkpoint.json");
let metadata;
let retrySavedRecoveryOnly = false;
if (RESUME_FOLDER_NAME) {
  try {
    metadata = await readJson(metadataPath);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    metadata = await readJson(checkpointPath);
    metadata.status ??= "audio-ready";
    metadata.ttsRequestCount ??= metadata.chunks?.length ?? 0;
    metadata.ttsChunks ??= metadata.chunks ?? [];
    metadata.transcriptionAttempts ??= metadata.transcriptionAttemptsByChunk ?? [];
  }
  assertReusableVoiceMetadata(metadata, voiceProfile);
  if (
    metadata?.production !== true ||
    metadata.episodeId !== EPISODE_ID ||
    (metadata.platform ?? undefined) !== PLATFORM ||
    metadata.provider !== config.provider ||
    metadata.narrationTextHash !== textHash
  ) {
    throw new Error(
      "Existing Gemini production metadata or narration hash does not match this episode.",
    );
  }
  try {
    const savedText = (await fs.readFile(path.join(outputDir, "tts-input.txt"), "utf8")).trim();
    if (savedText !== narration)
      throw new Error("Existing Gemini production text does not match the current narration.");
  } catch (error) {
    if (error?.code !== "ENOENT" || metadata.narrationTextHash !== textHash) throw error;
  }
  if ((metadata.apiTransport ?? "gemini-direct") !== config.apiProvider) {
    throw new Error("Resume transport differs from the original audio; refusing provider switch.");
  }
  // A take that already moved to the opt-in backup continues on it; its saved
  // chunks are never regenerated and never mixed with new Direct speech.
  config.ttsTransport = metadata.ttsTransport ?? config.apiProvider;
  // STT only reads the saved audio, so a resumed run asks the requested
  // transport first again (a spent Direct daily quota resets); it may fall
  // back again on its own 429/5xx. Real TG one-take 2026-11-08: Tajik STT on
  // the backup was far noisier than Direct with tg-TJ + Mandarin hints.
  config.transcriptionTransport = resolveVoiceTranscriptionTransport({locale:voiceProfile.locale,apiProvider:config.apiProvider});
  const useWhisperStt = config.transcriptionTransport==="whisper";
  config.fallbackEvents = Array.isArray(metadata.fallbackEvents) ? metadata.fallbackEvents : [];
  if (config.apiProvider === "gemini-direct" && !config.openRouterBackupKey &&
      config.ttsTransport === "openrouter") {
    throw new Error("Resuming an OpenRouter-backed take requires HSK_AI_OPENROUTER_FALLBACK_ENABLED=true and OPENROUTER_API_KEY.");
  }
  const previousRecoveryBlocked =
    metadata.lastRecoveryError?.startsWith("Recovered words still failed exact whole-narration word alignment:") ||
    metadata.lastRecoveryError?.startsWith("Recovery could not confirm ");
  retrySavedRecoveryOnly = Boolean(
    !useWhisperStt &&
    previousRecoveryBlocked &&
    (metadata.transcriptionAttempts?.[0] ?? 0) > 0 &&
    config.openRouterBackupKey,
  );
  if (retrySavedRecoveryOnly) {
    // Replaying a recovery that already failed on the backup would only reuse
    // its saved clip responses. Retry those clips on the requested transport
    // (Direct keeps the per-language hints); its own fallback rules still apply.
    const recoveryTransport = resumedRecoveryTransport(
      metadata.lastRecoveryTransport ?? metadata.transcriptionTransport, config.apiProvider,
      metadata.lastRecoveryUnanswered === true);
    config.transcriptionTransport = recoveryTransport;
    metadata.transcriptionTransport = recoveryTransport;
    console.log(`RESUME_SAVED_CLIP_RECOVERY_ONLY: using the verified saved take and ${recoveryTransport} word timestamps.`);
  }
  delete metadata.error;
  metadata.status = "starting";
  metadata.sourceRevision = sourceRevision;
  metadata.transcriptionModel = config.transcribeModel;
  metadata.wordAlignment =
    `Gemini Transcribe verbatim with ${transcriptionLanguages.join(" and ")} language hints; word timestamps; normalized-token gate (цай→цзай, тя→цзя, сюэсяо→сюэ сяо; Mandarin Hanzi-to-script phonetic aliases; HSK/AI acronym recognition)`;
} else {
  metadata = {
    production: true,
    status: "starting",
    episodeId: EPISODE_ID,
    ...(PLATFORM ? { platform: PLATFORM } : {}),
    episodeNarrationHash: narrationHash(episode),
    narrationTextHash: textHash,
    sourceRevision,
    createdAt: new Date().toISOString(),
    ...(NEW_TAKE ? { newTakeRequested: true } : {}),
    provider: config.provider,
    apiTransport: config.apiProvider,
    ttsTransport: config.ttsTransport,
    transcriptionTransport: config.transcriptionTransport,
    fallbackEvents: [],
    languageCode: voiceProfile.locale,
    voiceProfileId: voiceProfile.profileId,
    ttsModel: config.ttsModel,
    voice: config.voice,
    transcriptionModel: config.transcribeModel,
    wordAlignment:
      `Gemini Transcribe verbatim with ${transcriptionLanguages.join(" and ")} language hints; word timestamps; normalized-token gate (цай→цзай, тя→цзя, сюэсяо→сюэ сяо; Mandarin Hanzi-to-script phonetic aliases; HSK/AI acronym recognition)`,
  };
}

const ffmpegRuntime = await resolveFfmpegRuntime();
if (RESUME_FOLDER_NAME && (metadata.ttsGenerationMode ?? "scene") !== ttsMode) {
  throw new Error("Refusing to resume saved audio under a different TTS chunking mode.");
}
if (RESUME_FOLDER_NAME && metadata.ttsChunkCount !== ttsChunks.length) {
  throw new Error("Saved generation chunk count does not match the current narration.");
}
config.ttsRequestCount = metadata.ttsRequestCount ?? 0;
metadata.ttsGenerationMode = ttsMode;
if (cachedCta) metadata.reusedCtaVoiceKey = cachedCta.key;
metadata.ttsHttpAttemptLimitPerTake = config.apiProvider === "openrouter"
  ? OPENROUTER_TTS_MAX_ATTEMPTS : (ONE_TAKE ? 2 : 4);
metadata.openRouterBackupHttpAttemptsPerChunk = config.openRouterBackupKey ? OPENROUTER_TTS_MAX_ATTEMPTS : 0;
metadata.googleQuotaKeyRotationEnabled = false;
metadata.ttsTransport = config.ttsTransport;
metadata.transcriptionTransport = config.transcriptionTransport;
metadata.fallbackEvents = config.fallbackEvents;
metadata.ttsChunkCount = ttsChunks.length;
metadata.chunkSceneIds = ttsChunks.map((chunk) => chunk.sceneIds);
metadata.chunkingStrategy = ONE_TAKE
  ? "one exact unchanged narration take per language/package (max 12000 chars)"
  : "scene boundaries; at most 12000 narration characters per TTS and transcription request";
metadata.previousVoiceProvider = episode.voiceProvider ?? null;
metadata.previousVoiceProfileId = episode.voiceProfileId ?? null;
metadata.ttsChunks ??= [];
if (REPLACE_CTA_OWNER_WORDS) {
  const last = ttsChunks.length - 1;
  const old = metadata.ttsChunks[last];
  if (!cachedCta || last < 1 || !old || JSON.stringify(ttsChunks[last].sceneIds) !== JSON.stringify([reusableCta.id]))
    throw new Error("--replace-cta needs a saved take whose ending is its own chunk and a kept, verified CTA.");
  if (metadata.status === "imported" || (episode.audioSha256 && episode.audioSha256 === metadata.mp3Sha256))
    throw new Error("--replace-cta refuses an imported take: its voice is already in the episode.");
  const chunkNumber = String(last + 1).padStart(3, "0");
  const rejectedName = `rejected-cta-${timestamp}`;
  const rejectedDir = path.join(outputDir, rejectedName);
  const moved = [];
  const move = async (name) => {
    try {
      await fs.mkdir(path.dirname(path.join(rejectedDir, name)), { recursive: true });
      await fs.rename(path.join(outputDir, name), path.join(rejectedDir, name));
      moved.push(name);
    } catch (error) { if (error?.code !== "ENOENT") throw error; }
  };
  // Everything made from the rejected ending moves; saved clip responses are
  // keyed by span only, so they must never meet the new audio.
  for (const name of await fs.readdir(outputDir))
    if (name === `voice-part-${chunkNumber}.wav` || name.startsWith(`transcription-part-${chunkNumber}`)) await move(name);
  for (const name of await fs.readdir(path.join(outputDir, "stt-windows")).catch(() => []))
    if (name.startsWith(`part-${chunkNumber}-`)) await move(path.join("stt-windows", name));
  for (const name of ["voice.wav", "voice.mp3", "audio-concat.txt", "transcription.json", "captions.vtt",
    path.join("recovery-diagnostic", `chunk-${chunkNumber}`)]) await move(name);
  metadata.rejectedCtaChunks = [...(metadata.rejectedCtaChunks ?? []), {
    chunk: last + 1, ...old, rejectedAt: new Date().toISOString(), folder: rejectedName, moved,
    reason: metadata.lastRecoveryError ?? metadata.error ?? null, ownerWords: REPLACE_CTA_OWNER_WORDS,
  }];
  metadata.ttsChunks = metadata.ttsChunks.slice(0, last);
  if (Array.isArray(metadata.transcriptionAttempts)) metadata.transcriptionAttempts = metadata.transcriptionAttempts.slice(0, last);
  if (Array.isArray(metadata.sttWindows)) metadata.sttWindows = metadata.sttWindows.slice(0, last);
  for (const key of ["wavSha256", "mp3Sha256", "wavBytes", "mp3Bytes", "audioDurationMs", "chunkDurationsMs",
    "completedTtsChunks", "lastTranscriptionError", "lastTranscriptionMismatch", "firstTranscriptMismatches",
    "transcriptMismatchCount", "ctaVoicedOnTakeTransport"]) delete metadata[key];
  console.log(`REPLACE_CTA: ending chunk ${last + 1} moved to ${rejectedName}; the kept verified CTA ${cachedCta.key.slice(0, 10)} (${cachedCta.transport}) takes its place.`);
}
const persistMetadata = () => atomicWriteJson(metadataPath, metadata);
const persistCheckpoint = () => atomicWriteJson(checkpointPath, {
  schemaVersion: 1,
  production: true,
  status: metadata.status,
  episodeId: EPISODE_ID,
  platform: PLATFORM ?? null,
  provider: config.provider,
  apiTransport: config.apiProvider,
  ttsTransport: config.ttsTransport,
  transcriptionTransport: config.transcriptionTransport,
  fallbackEvents: config.fallbackEvents,
  languageCode: voiceProfile.locale,
  voiceProfileId: voiceProfile.profileId,
  ttsModel: config.ttsModel,
  voice: config.voice,
  transcriptionModel: config.transcribeModel,
  narrationTextHash: textHash,
  masterWavSha256: metadata.wavSha256 ?? null,
  mp3Sha256: metadata.mp3Sha256 ?? null,
  audioDurationMs: metadata.audioDurationMs ?? null,
  chunkDurationsMs: metadata.chunkDurationsMs ?? null,
  ttsGenerationMode: ttsMode,
  ttsChunkCount: ttsChunks.length,
  ttsRequestCount: config.ttsRequestCount,
  createdAt: metadata.createdAt,
  ...(metadata.newTakeRequested === true ? { newTakeRequested: true } : {}),
  sampleOnly: metadata.sampleOnly === true,
  chunks: metadata.ttsChunks.filter(Boolean),
  transcriptionAttemptsByChunk: metadata.transcriptionAttempts ?? [],
});
await persistMetadata();
await persistCheckpoint();

try {
  if (!RESUME_FOLDER_NAME) {
    await fs.writeFile(
      path.join(outputDir, "tts-input.txt"),
      `${narration}\n`,
      "utf8",
    );
  }
  const chunkWavPaths = ttsChunks.map((_, index) =>
    ttsChunks.length === 1
      ? wavPath
      : path.join(outputDir, `voice-part-${String(index + 1).padStart(3, "0")}.wav`),
  );
  let completedTtsChunks = 0;
  for (const [index, chunk] of ttsChunks.entries()) {
    const chunkPath = chunkWavPaths[index];
    const chunkFile = path.basename(chunkPath);
    const recordedChunk = metadata.ttsChunks[index];
    let chunkBytes;
    try {
      chunkBytes = await fs.readFile(chunkPath);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
    if (chunkBytes && !matchesRecordedWavChunk(chunkFile, chunkBytes, recordedChunk)) {
      // A stale, altered or hashless WAV must never be passed off as a
      // verified first take. Preserve it for diagnosis; no paid TTS retry.
      throw new Error(
        `Saved TTS WAV chunk ${chunkFile} failed SHA-256 or format verification; original file preserved. Manual review required.`,
      );
    }
    let chunkTransport = recordedChunk?.transport ?? config.ttsTransport;
    const lessonChunkTransports = metadata.ttsChunks.slice(0, index).filter(Boolean).map(item => item.transport);
    if (!chunkBytes && cachedCta && index === ttsChunks.length - 1) {
      // Owner 2026-11-17: the kept, verified ending of earlier videos joins the
      // take — the one kept on this take's transport when there is one, else
      // the same voice profile's recording kept on the other transport.
      cachedCta = await findCtaVoiceForTake(ctaCacheRoot, reusableCta.narration, voiceProfile,
        lessonChunkTransports, config.ttsTransport) ?? cachedCta;
      metadata.reusedCtaVoiceKey = cachedCta.key;
      delete metadata.ctaVoicedOnTakeTransport;
      chunkBytes = cachedCta.wav;
      chunkTransport = cachedCta.transport;
      await atomicWriteFile(chunkPath, chunkBytes);
      await atomicWriteJson(path.join(outputDir, `transcription-part-${String(index + 1).padStart(3, "0")}.json`), {
        wordAnnotations: cachedCta.words,
      });
      console.log(`Reusing the kept verified ${cachedCta.transport} CTA voice ${cachedCta.key.slice(0, 10)}; no TTS or STT for the ending.`);
    }
    if (!chunkBytes) {
      // Backup is allowed only while no chunk of this take exists yet.
      config.completedTtsChunks = completedTtsChunks;
      let generated = await generateTtsWav(config, chunk.text);
      if (!isValidWavBuffer(generated))
        throw new Error(`TTS chunk ${index + 1} is not a complete RIFF/WAVE audio file.`);
      if (generated.readUInt32LE(24) !== config.sampleRateHz || generated.readUInt16LE(22) !== config.channels) {
        const rawTmp = chunkPath + ".raw.wav";
        const resampledTmp = chunkPath + ".resampled.wav";
        await atomicWriteFile(rawTmp, generated);
        try {
          execFileSync(
            ffmpegRuntime.ffmpegPath,
            [
              "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
              "-i", rawTmp, "-ar", String(config.sampleRateHz), "-ac", String(config.channels),
              "-c:a", "pcm_s16le", resampledTmp,
            ],
            { env: ffmpegRuntime.env, stdio: ["ignore", "pipe", "pipe"] },
          );
          generated = await fs.readFile(resampledTmp);
        } finally {
          await fs.rm(rawTmp, { force: true });
          await fs.rm(resampledTmp, { force: true });
        }
      }
      await atomicWriteFile(chunkPath, generated);
      chunkBytes = generated;
      chunkTransport = config.ttsTransport;
    }
    // V-12: objective signal QA before any paid STT. A chunk that cannot be
    // speech is kept as evidence and blocks; it is never silently re-voiced.
    const audioQa = measureWavQuality(chunkBytes);
    metadata.ttsChunks[index] = {
      file: chunkFile, bytes: chunkBytes.length, sha256: sha256(chunkBytes), transport: chunkTransport,
      audioQa,
    };
    if (audioQa.unusable) {
      metadata.status = "audio-qa-failed";
      await persistMetadata();
      await persistCheckpoint();
      throw new Error(
        `TTS chunk ${index + 1} failed audio QA (${audioQa.problems.join(", ")}); original WAV preserved, ` +
        "no STT was spent. Listen to it, then request --new-take explicitly if it is really unusable.",
      );
    }
    completedTtsChunks += 1;
    metadata.ttsTransport = config.ttsTransport;
    metadata.transcriptionTransport = config.transcriptionTransport;
    metadata.fallbackEvents = config.fallbackEvents;
    metadata.ttsRequestCount = config.ttsRequestCount;
    metadata.completedTtsChunks = completedTtsChunks;
    metadata.status = "audio-generating";
    await persistMetadata();
    await persistCheckpoint();
  }

  if (ttsChunks.length > 1) {
    const concatListPath = path.join(outputDir, "audio-concat.txt");
    const combinedWavTemp = path.join(outputDir, "voice-combined.tmp.wav");
    await fs.rm(combinedWavTemp, { force: true });
    await fs.writeFile(
      concatListPath,
      chunkWavPaths.map((chunkPath) => `file '${path.basename(chunkPath)}'`).join("\n") + "\n",
      "utf8",
    );
    execFileSync(
      ffmpegRuntime.ffmpegPath,
      [
        "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        "-f", "concat", "-safe", "0", "-i", concatListPath,
        "-c:a", "pcm_s16le", "-ar", String(config.sampleRateHz),
        "-ac", String(config.channels), combinedWavTemp,
      ],
      { cwd: outputDir, env: ffmpegRuntime.env, stdio: ["ignore", "pipe", "pipe"] },
    );
    const combinedBytes = await fs.readFile(combinedWavTemp);
    if (!isValidWavBuffer(combinedBytes))
      throw new Error("Concatenated TTS audio is not a complete RIFF/WAVE file.");
    await fs.rename(combinedWavTemp, wavPath);
  }

  const masterWav = await fs.readFile(wavPath);
  if (!isValidWavBuffer(masterWav))
    throw new Error("Saved TTS master is not a complete RIFF/WAVE file.");
  if (RESUME_FOLDER_NAME && metadata.wavSha256 &&
      !matchesRecordedAudioHash(masterWav, metadata.wavSha256)) {
    throw new Error("Saved master WAV hash differs from its checkpoint; preserving original for review.");
  }
  let mp3Exists = false;
  try {
    await fs.access(mp3Path);
    mp3Exists = true;
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  if (mp3Exists && !RESUME_FOLDER_NAME)
    throw new Error("Production MP3 output already exists; refusing to overwrite it.");
  let mp3Ready = false;
  if (mp3Exists) {
    // A valid MP3 duration proves only decodability, not voice identity.
    // A mismatched or unrecorded existing take must never be silently
    // accepted, removed or replaced on resume.
    if (!matchesRecordedAudioHash(await fs.readFile(mp3Path), metadata.mp3Sha256)) {
      throw new Error(
        "Saved MP3 lacks a matching recorded SHA-256; preserving the original file for manual review.",
      );
    }
    await audioDurationMs(mp3Path, ffmpegRuntime);
    mp3Ready = true;
  }
  if (!mp3Ready) {
    const mp3Temp = path.join(outputDir, "voice.tmp.mp3");
    await fs.rm(mp3Temp, { force: true });
    execFileSync(
      ffmpegRuntime.ffmpegPath,
      [
        "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        "-i", wavPath, "-map", "0:a:0", "-vn", "-c:a", "libmp3lame",
        "-b:a", `${config.mp3BitrateKbps}k`, "-ar", String(config.sampleRateHz),
        "-ac", String(config.channels), "-map_metadata", "-1", "-f", "mp3", mp3Temp,
      ],
      { env: ffmpegRuntime.env, stdio: ["ignore", "pipe", "pipe"] },
    );
    await audioDurationMs(mp3Temp, ffmpegRuntime);
    await fs.rename(mp3Temp, mp3Path);
  }
  metadata.wavBytes = (await fs.stat(wavPath)).size;
  metadata.mp3Bytes = (await fs.stat(mp3Path)).size;
  metadata.wavSha256 = sha256(masterWav);
  metadata.mp3Sha256 = sha256(await fs.readFile(mp3Path));
  metadata.audioDurationMs = audioDurationMs(mp3Path, ffmpegRuntime);
  metadata.chunkDurationsMs = await Promise.all(
    chunkWavPaths.map((chunkPath) => mediaDurationMs(chunkPath, ffmpegRuntime)),
  );
  metadata.status = "audio-ready";
  await persistMetadata();
  await persistCheckpoint();

  const combinedAnnotations = [];
  const chunkTranscripts = [];
  let verifiedSampleFallbackUsed = false;
  metadata.transcriptionUploadCleanupResults ??= (
    metadata.transcriptionUploadsDeleted ?? []
  ).map((deleted, index) => ({ chunk: index + 1, attempt: 1, deleted }));
  let offsetMs = 0;
  for (const [index, chunkWavPath] of chunkWavPaths.entries()) {
    const chunkNumber = String(index + 1).padStart(3, "0");
    const transcriptPath = path.join(outputDir, `transcription-part-${chunkNumber}.json`);
    const transcriptionAudioPath = chunkWavPaths.length === 1 ? mp3Path : chunkWavPath;
    let transcription;
    try {
      transcription = await readJson(transcriptPath);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
    let chunkAlignment;
    if (transcription?.wordAnnotations?.length) {
      try {
        chunkAlignment = alignWords(
          ttsChunks[index].text,
          transcription.wordAnnotations,
          metadata.chunkDurationsMs[index],
        );
      } catch (error) {
        metadata.lastTranscriptionError = safeErrorMessage(error);
      }
    }
    // `attempts` numbers every STT response this take ever received; the
    // bounded budget is PER RUN. A cumulative cap left a resumed take with
    // zero new STT attempts forever (real 2026-11-03 zhuozi RU take: 3/3
    // used, chunk 3 never retried), which pushes operators to buy a new TTS.
    let attempts = metadata.transcriptionAttempts?.[index] ?? (transcription ? 1 : 0);
    // Free first: a response an earlier run already paid for may pass the
    // current gate (e.g. after a matcher fix). Newest saved attempt first.
    for (let saved = attempts; saved >= 1 && !chunkAlignment?.captions; saved -= 1) {
      let previous;
      try {
        previous = await readJson(path.join(outputDir, `transcription-part-${chunkNumber}-attempt-${saved}.json`));
      } catch (error) {
        if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
        continue;
      }
      if (!previous?.wordAnnotations?.length) continue;
      try {
        const reused = alignWords(ttsChunks[index].text, previous.wordAnnotations, metadata.chunkDurationsMs[index]);
        if (reused.captions) {
          transcription = previous;
          chunkAlignment = reused;
          await fs.writeFile(transcriptPath, `${JSON.stringify(previous, null, 2)}\n`);
          metadata.reusedSavedTranscriptions ??= [];
          metadata.reusedSavedTranscriptions.push({ chunk: index + 1, attempt: saved });
          delete metadata.lastTranscriptionError;
          delete metadata.lastTranscriptionMismatch;
        }
      } catch {
        // Still fails the gate: not reused, a fresh bounded attempt follows.
      }
    }
    // Long one-take audio is transcribed in silence-bounded windows (see
    // stt-windows.mjs); a scene chunk under 25 s stays one request. The
    // windows are fixed per take so saved window responses stay valid.
    metadata.sttWindows ??= [];
    let sttWindows = metadata.sttWindows[index];
    if (!Array.isArray(sttWindows) || !sttWindows.length ||
        sttWindows.at(-1).endMs !== metadata.chunkDurationsMs[index]) {
      try {
        sttWindows = planSttWindows({
          durationMs: metadata.chunkDurationsMs[index],
          silences: metadata.chunkDurationsMs[index] >= 25_000 ? measureSilences(chunkWavPath, ffmpegRuntime) : [],
        });
      } catch (error) {
        // No measured silence: keep the whole-file request, never cut speech.
        metadata.sttWindowError = safeErrorMessage(error);
        sttWindows = [{ startMs: 0, endMs: metadata.chunkDurationsMs[index] }];
      }
      metadata.sttWindows[index] = sttWindows;
      await persistMetadata();
    }
    const windowedStt = config.transcriptionTransport !== "whisper" && sttWindows.length > 1;
    async function transcribeWindows(attempt) {
      assertActive(PROJECT_ROOT,activeLanguage());
      const windowDir = path.join(outputDir, "stt-windows");
      await fs.mkdir(windowDir, { recursive: true });
      const annotations = [];
      for (const [windowIndex, window] of sttWindows.entries()) {
        const name = `part-${chunkNumber}-window-${pad2(windowIndex + 1)}`;
        const record = await cachedClipTranscription(path.join(windowDir, name + ".json"),
          `${window.startMs}-${window.endMs}-${transcriptionLanguages.join("+")}`, async ({ allowBackup }) => {
            const clipPath = path.join(windowDir, name + ".wav");
            cutWavClip(chunkWavPath, window.startMs, window.endMs, clipPath, ffmpegRuntime);
            return transcribeSavedAudio(clipPath, transcriptionLanguages,
              `hsk-production-${EPISODE_ID}-${index + 1}-w${windowIndex + 1}-attempt-${attempt}`,
              { stage: "stt", chunk: index + 1, allowBackup });
          });
        annotations.push(...offsetAnnotations(record.annotations, window.startMs));
      }
      if (!annotations.length)
        throw new TranscriptionResponseError("Windowed STT returned no provider word timestamps.", { retryable: true });
      return {
        transcript: annotations.map((word) => word.text).join(" "),
        wordAnnotations: annotations,
        sttWindows,
      };
    }
    const savedTranscriptAvailable = Array.isArray(transcription?.wordAnnotations) &&
      transcription.wordAnnotations.length > 0;
    const retryRecoveryOnly = retrySavedRecoveryOnly && savedTranscriptAvailable;
    if (!chunkAlignment?.captions && !retryRecoveryOnly) {
      // Direct Gemini STT on the saved audio (upload, transcribe, always delete).
      async function transcribeDirect(attempt) {
          if(PRIVATE_VOICE){
            const data=await PRIVATE_VOICE.transcribeGemini({model:config.transcribeModel,audioPath:transcriptionAudioPath,parentWav:wavPath,languageCodes:transcriptionLanguages});
            recordProviderUsage(PROJECT_ROOT,{id:EPISODE_ID,language:activeLanguage(),stage:"stt",provider:"gemini-direct",status:200,usage:data.usageMetadata??data.usage});
            transcription={transcript:data.output_text??(data.steps??[]).filter(s=>s.type==="model_output").flatMap(s=>s.content??[]).filter(b=>b.type==="text").map(b=>b.text??"").join(""),wordAnnotations:getWordAnnotations(data).map(w=>({text:w.text,startOffset:w.start_offset,endOffset:w.end_offset}))};
            metadata.transcriptionUploadCleanupResults.push({chunk:index+1,attempt,deleted:data.kantent_private_upload_deleted===true});
            metadata.transcriptionUploadDeleted=metadata.transcriptionUploadCleanupResults.every(r=>r.deleted===true);
            await persistMetadata();return transcription;
          }
          // Keep resumable upload atomic per key; rejected credentials may start a NEW upload.
          const uploadedFile = await withGeminiKeyFailover(
            config.credentialState,
            (apiKey) => uploadForTranscription(
              apiKey,
              transcriptionAudioPath,
              `hsk-production-${EPISODE_ID}-${index + 1}-attempt-${attempt}`,
            ),
          );
          config.apiKey = config.credentialState.slots[config.credentialState.index].secret;
          try {
            const response = await requestJson(
              `${API_ROOT}/v1beta/interactions`,
              {
                method: "POST",
                headers: {
                  "x-goog-api-key": config.apiKey,
                  "Content-Type": "application/json",
                  "Api-Revision": API_REVISION,
                },
                body: JSON.stringify({
                  model: config.transcribeModel,
                  input: [{
                    type: "audio",
                    uri: uploadedFile.uri,
                    mime_type: audioMimeType(transcriptionAudioPath),
                  }],
                  generation_config: {
                    transcription_config: {
                      language_codes: transcriptionLanguages,
                      mode: { type: "verbatim", timestamp_granularities: ["word"] },
                    },
                  },
                }),
              },
              "Gemini word transcription",
            );
            const annotations = getWordAnnotations(response.data);
            const transcriptText = response.data.output_text ??
              (response.data.steps ?? [])
                .filter((step) => step.type === "model_output")
                .flatMap((step) => step.content ?? [])
                .filter((block) => block.type === "text")
                .map((block) => block.text ?? "")
                .join("");
            transcription = {
              transcript: transcriptText,
              wordAnnotations: annotations.map((word) => ({
                text: word.text,
                startOffset: word.start_offset,
                endOffset: word.end_offset,
              })),
            };
          } finally {
            try {
              await deleteGeminiFile(config.apiKey, uploadedFile.name);
              metadata.transcriptionUploadCleanupResults.push({
                chunk: index + 1, attempt, deleted: true,
              });
            } catch (error) {
              metadata.transcriptionUploadCleanupResults.push({
                chunk: index + 1, attempt, deleted: false,
                error: safeErrorMessage(error),
              });
              metadata.transcriptionUploadCleanupErrors ??= [];
              metadata.transcriptionUploadCleanupErrors.push({
                chunk: index + 1, attempt,
                fileName: uploadedFile.name,
                error: safeErrorMessage(error),
              });
            }
            metadata.transcriptionUploadDeleted = metadata.transcriptionUploadCleanupResults.every(
              (result) => result.deleted === true,
            );
            await persistMetadata();
          }
          return transcription;
      }
      const result = await transcribeUntilAligned({
        previousAttempts: attempts,
        // Windowed: saved window responses are reused, so a second attempt
        // only re-requests windows that failed; an identical mismatch retry
        // would buy nothing. Gaps go to bounded recovery instead.
        maxAttempts: attempts + (windowedStt ? 2 : STT_ATTEMPTS_PER_RUN),
        onAttempt: async (attempt) => {
          attempts = attempt;
          metadata.transcriptionAttempts ??= [];
          metadata.transcriptionAttempts[index] = attempt;
          await persistMetadata();
          await persistCheckpoint();
        },
        onRetry: async (error) => {
          metadata.lastTranscriptionError = safeErrorMessage(error);
          await persistMetadata();
          await persistCheckpoint();
        },
        transcribe: async (attempt) => {
          if (config.transcriptionTransport === "whisper") {
            return {
              provider: "whisper",
              ...(await transcribeWithWhisper({
                audioPath: transcriptionAudioPath,
                language: whisperLanguageCode(voiceProfile.locale),
                prompt: voiceProfile.locale === "uz-UZ"
                  ? formatUzbekWhisperPrompt(ttsChunks[index].text)
                  : ttsChunks[index].text,
                dtw: true,
                ffmpegRuntime,
              })),
            };
          }
          if (windowedStt) return transcribeWindows(attempt);
          // A malformed/empty 200 retries this STT request only. The saved
          // TTS WAV/MP3 remain the immutable input to every attempt.
          assertActive(PROJECT_ROOT,activeLanguage());
          const openRouterStt = () => transcribeOpenRouter({
            apiKey: openRouterKeyFor(config),
            ...(PRIVATE_VOICE?{fetchImpl:(url,options)=>PRIVATE_VOICE.fetch(url,options,{audioPath:transcriptionAudioPath,parentWav:wavPath})}:{}),
            model: config.transcribeModel,
            audioPath: transcriptionAudioPath,
            language: openRouterLanguage(transcriptionLanguages[0]),
            onUsage: report=>recordProviderUsage(PROJECT_ROOT,{id:EPISODE_ID,language:activeLanguage(),stage:"stt",provider:"openrouter",...report}),
          });
          if (config.transcriptionTransport === "openrouter") return openRouterStt();
          // Direct quota/5xx: same saved audio via the opt-in backup; speech is
          // never regenerated and the exact-token gate is unchanged.
          return withOpenRouterBackup({
            stage: "stt",
            enabled: Boolean(config.openRouterBackupKey),
            backup: openRouterStt,
            onFallback: (event) => {
              config.transcriptionTransport = "openrouter";
              config.fallbackEvents.push({ ...event, chunk: index + 1 });
              metadata.transcriptionTransport = config.transcriptionTransport;
              metadata.fallbackEvents = config.fallbackEvents;
              console.warn("VOICE_TRANSPORT_FALLBACK " + JSON.stringify(event));
            },
            primary: () => transcribeDirect(attempt),
          });
        },
        align: (response) => alignWords(
          ttsChunks[index].text,
          response.wordAnnotations,
          metadata.chunkDurationsMs[index],
        ),
      });
      attempts = result.attempts;
      transcription = result.transcription;
      chunkAlignment = result.alignment;
      if (result.error) {
        metadata.lastTranscriptionError = safeErrorMessage(result.error);
        // A failure with no provider response (transport/network, even a
        // retryable one whose run budget is spent) is fatal here and is
        // reported as such, not as a mismatch. A response that failed
        // alignment (e.g. timings moving backwards, real RU one-take
        // 2026-11-08) still goes to the recovery path below.
        if (!result.transcription) {
          await persistMetadata();
          await persistCheckpoint();
          throw result.error;
        }
      }
      const attemptPath = path.join(
        outputDir,
        `transcription-part-${chunkNumber}-attempt-${attempts}.json`,
      );
      await fs.writeFile(attemptPath, `${JSON.stringify(transcription, null, 2)}\n`);
      metadata.transcriptionAttempts ??= [];
      metadata.transcriptionAttempts[index] = attempts;
      if (chunkAlignment?.captions) {
        await fs.writeFile(
          transcriptPath,
          `${JSON.stringify(transcription, null, 2)}\n`,
        );
        delete metadata.lastTranscriptionError;
        delete metadata.lastTranscriptionMismatch;
      } else {
        metadata.lastTranscriptionMismatch = {
          chunk: index + 1,
          attempt: attempts,
          mismatches: chunkAlignment?.mismatches?.slice(0, 12) ?? [],
          error: metadata.lastTranscriptionError ?? null,
        };
        await persistMetadata();
      }
    }
    metadata.transcriptionAttempts ??= [];
    metadata.transcriptionAttempts[index] = attempts;
    if (!chunkAlignment?.captions && transcription?.wordAnnotations?.length) {
      try {
        const clips = await recoverActualWordClips({
          chunkText:ttsChunks[index].text,
          originalAnnotations:transcription.wordAnnotations,
          // Exact cuts from the WAV whose duration the timings were checked against.
          audioPath:chunkWavPath,
          durationMs:metadata.chunkDurationsMs[index],
          outputDir,chunkNumber,ffmpegRuntime,transcriptionLanguages,
          windows:sttWindows,
        });
        chunkAlignment=clips.alignment;
        transcription={
          transcript:clips.transcript,
          wordAnnotations:clips.wordAnnotations,
          recoverySpans:clips.recoverySpans,
        };
        await fs.writeFile(transcriptPath,JSON.stringify(transcription,null,2)+"\n");
        metadata.recoveredClips ??= [];
        metadata.recoveredClips.push({chunk:index+1,spans:clips.recoverySpans,
          languagePasses:clips.languagePasses,model:config.transcribeModel});
        delete metadata.lastTranscriptionError;
        delete metadata.lastTranscriptionMismatch;
        await persistMetadata();
        console.log("GEMINI_CLIP_RECOVERY_VERIFIED "+JSON.stringify({
          language:voiceProfile.locale,chunk:index+1,spans:clips.recoverySpans}));
      } catch(recoveryError) {
        metadata.lastRecoveryError=safeErrorMessage(recoveryError);
        // Which transport this recovery used, and whether a clip got no answer
        // at all: a resumed run retries such a clip on the same transport.
        metadata.lastRecoveryTransport=config.transcriptionTransport;
        metadata.lastRecoveryUnanswered=Boolean(recoveryError?.unansweredSpans);
        console.warn("GEMINI_CLIP_RECOVERY_BLOCKED "+JSON.stringify({
          language:voiceProfile.locale,chunk:index+1,
          reason:metadata.lastRecoveryError}));
      }
    }
    if (!chunkAlignment?.captions && transcription?.wordAnnotations?.length) {
      metadata.lastTranscriptionMismatch = {
        chunk: index + 1,
        attempt: attempts,
        mismatches: chunkAlignment?.mismatches?.slice(0, 12) ?? [],
        error: metadata.lastTranscriptionError ?? null,
      };
    }
    if (!chunkAlignment?.captions) {
      metadata.status = "transcript-mismatch";
      metadata.transcriptMismatchCount = metadata.lastTranscriptionMismatch?.mismatches?.length ?? 1;
      metadata.firstTranscriptMismatches = metadata.lastTranscriptionMismatch?.mismatches ?? [];
      await persistMetadata();
      const fallback = await findVerifiedSampleFallback({
        episodeId: EPISODE_ID,
        episode,
        narration,
        textHash,
        profile: voiceProfile,
      });
      if (!fallback) {
        // Diagnostic only: published/approved audio is never replaced. Keep
        // exact mismatch tokens, not any secret or raw Gemini response.
        console.error("GEMINI_WORD_ALIGNMENT_DIAGNOSTIC " + JSON.stringify({
          language: voiceProfile.locale,
          episodeId: EPISODE_ID,
          chunk: index + 1,
          attempts,
          mismatches: metadata.firstTranscriptMismatches,
          error: metadata.lastTranscriptionError ?? null,
        }));
        throw new Error(
          `Gemini transcription did not match narration chunk ${index + 1} after ${attempts} attempt(s); audio was kept and VTT was not written.`,
        );
      }
      await Promise.all([
        fs.access(fallback.audioPath),
        fs.access(fallback.wavPath),
        fs.access(fallback.captionsPath),
      ]);
      const rejectedMp3 = await archiveRejectedFile(mp3Path);
      const rejectedWav = await archiveRejectedFile(wavPath);
      await Promise.all([
        fs.copyFile(fallback.audioPath, mp3Path),
        fs.copyFile(fallback.wavPath, wavPath),
      ]);
      combinedAnnotations.splice(
        0,
        combinedAnnotations.length,
        ...fallback.transcription.wordAnnotations,
      );
      chunkTranscripts.splice(
        0,
        chunkTranscripts.length,
        fallback.transcription.transcript ?? "",
      );
      metadata.audioDurationMs = fallback.metadata.audioDurationMs;
      metadata.wavBytes = (await fs.stat(wavPath)).size;
      metadata.mp3Bytes = (await fs.stat(mp3Path)).size;
      // The folder now holds the verified sample copy, not the rejected take:
      // its hashes must describe the imported bytes, or the checkpoint and the
      // imported episode disagree and an explicit resume refuses the folder.
      const sampleWavBytes = await fs.readFile(wavPath);
      metadata.wavSha256 = sha256(sampleWavBytes);
      metadata.mp3Sha256 = sha256(await fs.readFile(mp3Path));
      if (ttsChunks.length === 1)
        metadata.ttsChunks[0] = {
          file: "voice.wav", bytes: sampleWavBytes.length, sha256: metadata.wavSha256,
          transport: "verified-sample-copy",
        };
      metadata.sampleFallbackUsed = {
        reason: "Fresh Gemini transcription failed exact narration alignment after three attempts.",
        sourceAudio: path.relative(PROJECT_ROOT, fallback.audioPath),
        sourceCaptions: path.relative(PROJECT_ROOT, fallback.captionsPath),
        sourceVerifiedTranscript: path.relative(
          PROJECT_ROOT,
          fallback.transcriptionPath,
        ),
        sourceSampleMetadata: path.relative(
          PROJECT_ROOT,
          path.join(path.dirname(fallback.audioPath), "metadata.json"),
        ),
        alignment: "source annotations exactly match current narration tokens",
        rejectedMp3: rejectedMp3
          ? path.relative(PROJECT_ROOT, rejectedMp3)
          : null,
        rejectedWav: rejectedWav
          ? path.relative(PROJECT_ROOT, rejectedWav)
          : null,
      };
      metadata.status = "audio-ready";
      verifiedSampleFallbackUsed = true;
      await persistMetadata();
      await persistCheckpoint();
      console.warn(
        "Gemini transcription failed exact alignment; using the existing fully verified sample audio for this designated sample episode.",
      );
      break;
    }
    for (const word of transcription.wordAnnotations) {
      const startMs = parseOffsetMs(word.startOffset ?? word.start_offset) + offsetMs;
      const endMs = parseOffsetMs(word.endOffset ?? word.end_offset) + offsetMs;
      combinedAnnotations.push({
        text: word.text,
        start_offset: `${(startMs / 1000).toFixed(3)}s`,
        end_offset: `${(endMs / 1000).toFixed(3)}s`,
      });
    }
    chunkTranscripts.push(transcription.transcript ?? "");
    offsetMs += metadata.chunkDurationsMs[index];
  }
  if (metadata.transcriptionUploadDeleted === false) {
    console.warn(
      `Gemini temporary audio cleanup needs attention; see ${metadataPath}.`,
    );
  }
  await fs.writeFile(
    transcriptionPath,
    `${JSON.stringify({ transcript: chunkTranscripts.join(" "), wordAnnotations: combinedAnnotations }, null, 2)}\n`,
  );

  const alignment = alignWords(narration, combinedAnnotations, metadata.audioDurationMs);
  metadata.timestampRepairs = alignment.timingRepairs;
  if (alignment.mismatches.length) {
    metadata.status = "transcript-mismatch";
    metadata.transcriptMismatchCount = alignment.mismatches.length;
    metadata.firstTranscriptMismatches = alignment.mismatches.slice(0, 12);
    await persistMetadata();
    throw new Error(
      `Gemini transcript differs from the narration in ${alignment.mismatches.length} place(s); audio was kept, VTT was not written.`,
    );
  }
  if (metadata.lastTranscriptionMismatch) {
    metadata.previousRejectedTranscription ??= metadata.lastTranscriptionMismatch;
    delete metadata.lastTranscriptionMismatch;
  }
  delete metadata.transcriptMismatchCount;
  delete metadata.firstTranscriptMismatches;
  delete metadata.lastTranscriptionError;
  await fs.writeFile(
    path.join(outputDir, "captions.vtt"),
    writeVtt(alignment.captions),
    "utf8",
  );
  metadata.status = "ready-for-import";
  metadata.ttsTransport = config.ttsTransport;
  metadata.transcriptionTransport = config.transcriptionTransport;
  metadata.fallbackEvents = config.fallbackEvents;
  if (config.transcriptionTransport === "whisper")
    metadata.wordAlignment = "Local free Whisper (whisper-cli large-v3-turbo Metal GPU) + Mandarin clip verification + exact token alignment";
  else if (config.transcriptionTransport === "openrouter" && config.apiProvider === "gemini-direct")
    metadata.wordAlignment = "OpenRouter backup word timestamps (one ISO-639-1 hint per request) + exact token alignment";
  metadata.captionWordCount = alignment.captions.length;
  await persistMetadata();
  await persistCheckpoint();
  if(PRIVATE_VOICE)await importVoiceArtifacts({
    id:EPISODE_ID,audioInput:mp3Path,captionsInput:path.join(outputDir,"captions.vtt"),
    verifySource:()=>PRIVATE_VOICE.sourceProof("import"),
    privateSourcePaths:{audioPath:path.relative(PROJECT_ROOT,mp3Path),captionsPath:path.relative(PROJECT_ROOT,path.join(outputDir,"captions.vtt"))}
  });
  else execFileSync(
    process.execPath,
    [
      path.join(PROJECT_ROOT, "scripts", "import-voice.mjs"),
      EPISODE_ID,
      mp3Path,
      path.join(outputDir, "captions.vtt"),
      ...(PLATFORM ? ["--platform", PLATFORM] : []),
    ],
    { cwd: PROJECT_ROOT, stdio: "inherit", env: languageEnvironment() },
  );
  metadata.status = "imported";
  metadata.importedAt = new Date().toISOString();
  if (useCache && (!cachedCta || metadata.ctaVoicedOnTakeTransport) && !verifiedSampleFallbackUsed) {
    const imported = await readJson(episodePath);
    const start = PLATFORM ? 0 : imported.scenes.at(-1).startMs;
    const words = alignment.captions.filter(word => word.startMs >= start).map(word => ({
      text: word.text,
      start_offset: `${((word.startMs - start) / 1000).toFixed(3)}s`,
      end_offset: `${((word.endMs - start) / 1000).toFixed(3)}s`,
    }));
    const checked = alignWords(reusableCta.narration, words, metadata.audioDurationMs - start);
    if (checked.captions?.length && Number.isFinite(start) && start >= 0) {
      const clip = path.join(outputDir, "verified-cta.wav");
      try {
        extractCtaWav(ffmpegRuntime.ffmpegPath, wavPath, clip, start, ffmpegRuntime.env);
        metadata.savedCtaVoiceKey = await saveCtaVoice(ctaCacheRoot, {
          text: reusableCta.narration, profile: voiceProfile, transport: config.ttsTransport,
          wav: await fs.readFile(clip), words, source: { episodeId: EPISODE_ID, startMs: start, wavSha256: metadata.wavSha256 },
        });
      } catch (error) {
        metadata.ctaCacheError = safeErrorMessage(error);
        console.warn("Voice was imported, but CTA cache could not be written: " + metadata.ctaCacheError);
      }
    }
  }
  if (!PLATFORM && voiceProfile.status === "pending-owner-approval" &&
      voiceProfile.sampleEpisodeId === EPISODE_ID) {
    metadata.sampleOnly = true;
    metadata.status = "ready-for-owner-audition";
    voiceProfile.sampleAudio = path.relative(PROJECT_ROOT, mp3Path);
    voiceProfile.sampleCaptions = path.relative(PROJECT_ROOT, path.join(outputDir, "captions.vtt"));
    if(voiceProfile.scope==="expert"||voiceProfile.locale==="uz-UZ"){
      metadata.captionsSha256=sha256(await fs.readFile(path.join(outputDir,"captions.vtt")));
      if(voiceProfile.scope!=="expert"){
        voiceProfile.sampleAudioSha256=metadata.mp3Sha256;
        voiceProfile.sampleCaptionsSha256=metadata.captionsSha256;
      }
      await persistMetadata();
      await persistCheckpoint();
    }
    await writeJson(voiceProfile.scope==="expert"?expertVoiceProfilePath(languageSettings()):languageSettings().voiceProfilePath, voiceProfile);
  }
  await persistMetadata();
  await persistCheckpoint();
  console.log(`${config.apiProvider} production voice imported: ${mp3Path}`);
  console.log(`Word-timed VTT: ${path.join(outputDir, "captions.vtt")}`);
  console.log(`Metadata: ${metadataPath}`);
} catch (error) {
  metadata.ttsRequestCount = config.ttsRequestCount;
  if (!metadata.status || ["starting", "audio-generating", "audio-ready", "ready-for-import"].includes(metadata.status))
    metadata.status = "failed";
  metadata.error = safeErrorMessage(error);
  await persistMetadata();
  await persistCheckpoint();
  await writeTargetStatus({
    stage: "gemini-voice-blocked",
    sourceRevision,
    updatedAt: new Date().toISOString(),
    voiceProfileId: voiceProfile.profileId,
    voiceTextHash: currentNarrationHash,
    reason: metadata.error,
    metadataPath,
    audioPreserved: Boolean(metadata.mp3Bytes),
  });
  throw error;
} finally {
  PRIVATE_VOICE?.close();
}
