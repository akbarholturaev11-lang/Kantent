import { validateCtaEpisode } from "../cta-lab.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  readJson,
  atomicJson,
  withPublicationLock,
} from "../publication-control.mjs";
import { planShopProductPack } from "../shop-factory/plan-format-pack.mjs";
import { validateProductEligibility } from "../shop-factory/shop-qa-gates.mjs";
import {
  FISH_AUDIO_FREE_TTS_MODELS,
  requireOpenRouterKey,
  synthesizeOpenRouterWav,
} from "../openrouter-voice.mjs";
import { transcribeWithWhisper } from "../whisper-stt.mjs";
import { recordProviderUsage } from "../ai-usage.mjs";
import { voiceRuntime } from "../voice-runtime.mjs";
import { assertCueTimelineMatches } from "../cue-timeline.mjs";
import { liveEventRenderProps } from "../live-event-render.mjs";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const sha = (x) => createHash("sha256").update(x).digest("hex");
export const hash = (x) => sha(JSON.stringify(x));
export const read = (file) => readJson(path.join(root, file));
export const fileHash = (file) => sha(fs.readFileSync(file));
export const norm = (text) =>
  text
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/[^\p{L}\p{N}]/gu, "");
export function check(ok, why) {
  if (!ok) throw Error(why);
}
export const durationMs = (file) =>
  Math.round(
    1000 *
      Number(
        execFileSync(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "csv=p=0",
            file,
          ],
          { encoding: "utf8" },
        ),
      ),
  );
export function publicFile(rel) {
  check(
    /^generated\/[a-z0-9/_-]+\.(webp|mp3)$/i.test(rel),
    "generated asset required",
  );
  const file = fs.realpathSync(path.join(root, "public", rel));
  check(
    file.startsWith(path.join(root, "public", "generated") + path.sep),
    "asset path outside generated",
  );
  return file;
}
export function checkWords(narration, words, duration) {
  check(
    words.length &&
      norm(words.map((w) => w.text).join(" ")) === norm(narration),
    "transcript mismatch",
  );
  for (const [i, w] of words.entries())
    check(
      norm(w.text) &&
        Number.isInteger(w.startMs) &&
        Number.isInteger(w.endMs) &&
        w.startMs >= (words[i - 1]?.startMs ?? 0) &&
        w.endMs > w.startMs &&
        w.endMs <= duration + 40,
      "invalid measured cue " + i,
    );
}
export function shopItem(snapshot, formatId, language, now = Date.now()) {
  const {
    productPayload,
    mediaPayload,
    productImagePublicPath: image,
  } = snapshot;
  const { ok, offer, media } = validateProductEligibility(
    productPayload,
    mediaPayload,
  );
  check(
    ok &&
      Date.parse(snapshot.fetchedAt) <= now &&
      Date.parse(offer.observed_at) <= Date.parse(snapshot.fetchedAt) &&
      Date.parse(offer.expires_at) > now,
    "expired or unavailable offer",
  );
  const file = publicFile(image);
  check(
    media.some(
      (m) => m.sku_id === offer.sku.id && m.webp_sha256 === fileHash(file),
    ),
    "image, rights or SKU changed",
  );
  const plan = planShopProductPack({
    ...snapshot,
    locales: [language],
    packSize: 24,
  });
  check(plan.ok, plan.stage);
  const item = plan.pack.items.find((i) => i.formatId === formatId);
  check(item?.qa.ok, "SHOP format not eligible");
  item.imageSha256 = fileHash(file);
  return item;
}
export async function shopTake(item, generate = false) {
  const profile = read("content/voice-profile.json");
  check(
    item.locale === "ru" &&
      item.voiceMode === "voiced" &&
      profile.status === "approved" &&
      profile.locale === "ru-RU" &&
      profile.transport === "openrouter" &&
      FISH_AUDIO_FREE_TTS_MODELS.has(profile.ttsModel),
    "approved free SHOP route required",
  );
  const text = item.narration;
  const key = hash([profile, text]),
    dir = path.join(root, "review/studio/voices", key);
  return withPublicationLock(
    dir,
    async () => {
      const wav = dir + "/take.wav",
        audioSrc = "generated/shop/" + key + ".mp3",
        mp3 = path.join(root, "public", audioSrc);
      const cues = dir + "/words.json",
        journal = dir + "/request.json";
      if (!fs.existsSync(wav)) {
        check(
          !fs.existsSync(journal) &&
            !fs.existsSync(mp3) &&
            !fs.existsSync(cues),
          "unresolved voice request, reconcile before continuing",
        );
        check(
          generate,
          "missing take, enable --free-voice for new SHOP script",
        );
        check(voiceRuntime().executable, "local Whisper required before TTS");
        const apiKey = requireOpenRouterKey();
        const { readOpenRouterFreeVoiceRoute } =
          await import("../../cloud/private-executor/openrouter-live-free-route.mjs");
        const proof = await readOpenRouterFreeVoiceRoute({
          OPENROUTER_API_KEY: apiKey,
          KANTENT_CURRENT_VOICE_PROVIDER_STAGE: "1",
        });
        check(
          proof?.expiresMs > Date.now() &&
            proof.routes.some(
              (r) =>
                r.locale === profile.locale &&
                r.model === profile.ttsModel &&
                r.maximumAdditionalCostMicros === 0,
            ),
          "free route unavailable or daily limit reached",
        );
        atomicJson(journal, {
          key,
          model: profile.ttsModel,
          at: new Date().toISOString(),
          state: "requested",
        });
        const bytes = await synthesizeOpenRouterWav({
          apiKey,
          model: profile.ttsModel,
          voice: profile.voiceName,
          text,
          style: profile.spokenStyle,
          sampleRateHz: profile.sampleRateHz,
          channels: profile.channels,
          maxAttempts: 1,
          onUsage: (u) =>
            recordProviderUsage(root, {
              ...u,
              stage: "tts",
              provider: "openrouter",
              id: item.itemId,
              language: item.locale,
            }),
        });
        fs.writeFileSync(wav + ".tmp", bytes, { flag: "wx" });
        fs.renameSync(wav + ".tmp", wav);
        atomicJson(journal, {
          key,
          state: "saved",
          wav: sha(bytes),
          providerReadbackSha256: proof.providerReadbackSha256,
          maximumAdditionalCostMicros: 0,
          model: profile.ttsModel,
          at: new Date().toISOString(),
        });
      }
      check(
        readJson(journal).wav === fileHash(wav),
        "voice checkpoint mismatch",
      );
      if (!fs.existsSync(mp3)) {
        fs.mkdirSync(path.dirname(mp3), { recursive: true });
        execFileSync("ffmpeg", [
          "-loglevel",
          "error",
          "-y",
          "-i",
          wav,
          "-ar",
          String(profile.sampleRateHz),
          "-ac",
          String(profile.channels),
          "-b:a",
          profile.mp3BitrateKbps + "k",
          mp3 + ".tmp.mp3",
        ]);
        fs.renameSync(mp3 + ".tmp.mp3", mp3);
      }
      const audioSha256 = fileHash(mp3),
        audioDurationMs = durationMs(mp3);
      if (!fs.existsSync(cues)) {
        const result = await transcribeWithWhisper({
          audioPath: mp3,
          language: item.locale,
        });
        const words = result.wordAnnotations.map((w) => ({
          text: w.text,
          startMs: Math.round(parseFloat(w.startOffset) * 1000),
          endMs: Math.round(parseFloat(w.endOffset) * 1000),
        }));
        atomicJson(cues, { key, audioSha256, words });
      }
      const saved = readJson(cues);
      check(
        saved.key === key && saved.audioSha256 === audioSha256,
        "stale transcript",
      );
      checkWords(text, saved.words, audioDurationMs);
      return {
        audioSrc,
        audioSha256,
        audioDurationMs,
        words: saved.words,
        profile: profile.profileId,
        narration: text,
      };
    },
    { recover: true },
  );
}
export async function existingTake(id, language, direction) {
  check(/^[a-z0-9-]+$/.test(id), "invalid source id");
  const config = read("content/languages.json").languages[language];
  check(config, "unknown language");
  const folder = "review/" + id + (language === "ru" ? "" : "/" + language);
  const episode = read(folder + "/episode.json"),
    cueTimeline = read(folder + "/cue-timeline.json");
  check(
    episode.id === id &&
      episode.languageCode === config.languageCode &&
      (episode.contentType === "expert" || episode.id.startsWith("expert-")) ===
        (direction === "professional"),
    "route mismatch",
  );
  const profile = read(
    config.contentRoot +
      "/" +
      (direction === "professional" ? "expert-" : "") +
      "voice-profile.json",
  );
  check(
    profile.status === "approved" &&
      profile.locale === episode.languageCode &&
      profile.profileId === episode.voiceProfileId &&
      episode.voiceLocale === profile.locale,
    "voice pending",
  );
  const current = read(config.contentRoot + "/episodes/" + id + ".json");
  check(
    current.id === id &&
      current.languageCode === episode.languageCode &&
      current.date === episode.date &&
      current.scenes.length ===
        episode.scenes.filter((s) => s.kind !== "cta").length &&
      current.scenes.every(
        (s, i) =>
          s.id === episode.scenes[i].id &&
          s.narration === episode.scenes[i].narration,
      ) &&
      hash(current.learningFactSources) === hash(episode.learningFactSources),
    "source text or evidence changed",
  );
  if (direction === "professional")
    check(
      !episode.cta && !episode.scenes.some((s) => s.kind === "cta"),
      "expert closing changed",
    );
  else
    check(
      validateCtaEpisode(episode, read(config.contentRoot + "/cta-lab.json"))
        .valid,
      "CTA rules changed",
    );
  assertCueTimelineMatches(episode, cueTimeline);
  const { audioSrc, audioSha256, audioDurationMs, captions: words } = episode;
  check(fileHash(publicFile(audioSrc)) === audioSha256, "voice hash mismatch");
  const narration = episode.scenes.map((s) => s.narration).join(" ");
  checkWords(narration, words, audioDurationMs);
  check(
    Math.abs(durationMs(publicFile(audioSrc)) - audioDurationMs) < 100,
    "voice duration changed",
  );
  const frames = episode.scenes.reduce((n, s) => n + s.durationFrames, 0);
  const { liveEvents } = await liveEventRenderProps({
    episode,
    cueTimeline,
    frames,
    envelope: [],
  });
  check(
    liveEvents?.audioSha256 === audioSha256,
    "missing compiled live events",
  );
  return {
    audioSrc,
    audioSha256,
    audioDurationMs,
    words,
    narration,
    frames,
    canonicalSource: hash(current),
    liveEvents,
  };
}
