import { read, check } from "../base.mjs";
import { canonicalSpokenTtsText } from "../../voice-provider-pronunciation.mjs";
import {
  synthesizeOpenRouterWav,
  requireOpenRouterKey,
} from "../../openrouter-voice.mjs";
import {
  openRouterBackupKey,
  withOpenRouterBackup,
} from "../../voice-transport-backup.mjs";
import { readOpenRouterFreeVoiceRoute } from "../../../cloud/private-executor/openrouter-live-free-route.mjs";
import { locales, lanes } from "./keys.mjs";

export function voiceFor(lane, language) {
  check(
    Object.hasOwn(locales, language) && lanes.includes(lane),
    "invalid production route",
  );
  const dir =
    "content/" + (language === "ru" ? "" : "locales/" + language + "/");
  if (language === "tg" && lane !== "hsk-ai") {
    const base = read(dir + "voice-profile.json");
    const shop = read("content/shop/channel-pacing.json").voiceProfiles.tg;
    // The owner selected Puck for the private Tajik expert pilot only.
    // No change to the separate Expert publication profile or approval.
    check(
      shop.status === "approved" &&
        shop.voiceName === "Puck" &&
        shop.ttsModel === base.ttsModel &&
        shop.provider === base.provider,
      "review Puck selection",
    );
    const expertProfile =
      lane === "professional"
        ? read(dir + "expert-voice-profile.json")
        : null;
    const backupTransport =
      lane === "professional" &&
      expertProfile?.backupTransport === "openrouter"
        ? "openrouter"
        : undefined;
    return {
      profileId: "tg-" + lane + "-puck-review-v1",
      status: shop.status,
      locale: base.locale,
      voiceName: shop.voiceName,
      ttsModel: shop.ttsModel,
      provider: shop.provider,
      mp3BitrateKbps: base.mp3BitrateKbps,
      sampleRateHz: base.sampleRateHz,
      channels: base.channels,
      ...(backupTransport ? { backupTransport } : {}),
      scope: "private-review",
    };
  }
  return read(
    dir + (lane === "professional" ? "expert-" : "") + "voice-profile.json",
  );
}

export async function tajikSpeech(profile, text, key, send = fetch) {
  check(
    key &&
      profile.locale === "tg-TJ" &&
      profile.ttsModel === "gemini-3.8-flash-tts" &&
      ["Kore", "Puck"].includes(profile.voiceName),
    "Tajik free route missing",
  );
  const response = await send(
    "https://generativelanguage.googleapis.com/v1beta/interactions",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(120000),
      headers: {
        "x-goog-api-key": key,
        "Content-Type": "application/json",
        "Api-Revision": "2026-05-20",
      },
      body: JSON.stringify({
        model: profile.ttsModel,
        input: [{ type: "user_input", content: [{ type: "text", text }] }],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice: profile.voiceName }] },
      }),
    },
  );
  if (!response.ok) {
    const body =
      response.status === 400 ? await response.text().catch(() => "") : "";
    const regionBlocked =
      /User location is not supported for the API use/i.test(body);
    const err = Error(
      "Tajik voice HTTP " +
        response.status +
        (regionBlocked
          ? ": User location is not supported for the API use"
          : ""),
    );
    err.httpStatus = response.status;
    throw err;
  }
  const data = await response.json();
  const blocks = (data.steps ?? [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .filter((b) => b.type === "audio" && b.data);
  const bytes = Buffer.from(
    data.output_audio?.data ?? blocks.at(-1)?.data ?? "",
    "base64",
  );
  check(
    bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WAVE" &&
      bytes.length > 44,
    "invalid Tajik take",
  );
  return bytes;
}

export async function reserveSpeech(
  profile,
  narration,
  claim,
  {
    env = process.env,
    send = fetch,
    synthesizeBackup = synthesizeOpenRouterWav,
  } = {},
) {
  const text = canonicalSpokenTtsText(
    narration,
    profile.locale,
    profile.locale !== "tg-TJ",
  );
  if (profile.locale === "tg-TJ") {
    const key = env.GEMINI_API_KEY;
    check(
      key && env.STUDIO_TG_FREE_TIER === "confirmed-primary",
      "Free Tier primary required",
    );
    // Validate backup credentials BEFORE writing the one-shot R2 claim lock.
    const backupKey =
      profile.backupTransport === "openrouter"
        ? openRouterBackupKey(env, "gemini-direct")
        : null;
    await claim("owner-confirmed-primary-free-tier");
    return withOpenRouterBackup({
      stage: "tts",
      enabled: Boolean(backupKey),
      onFallback: (event) =>
        console.warn("VOICE_TRANSPORT_FALLBACK " + JSON.stringify(event)),
      primary: () => tajikSpeech(profile, text, key, send),
      backup: () =>
        synthesizeBackup({
          apiKey: backupKey,
          model: profile.ttsModel,
          voice: profile.voiceName,
          text,
          style: profile.spokenStyle ?? "",
          channels: profile.channels ?? 1,
          sampleRateHz: profile.sampleRateHz ?? 24000,
          maxAttempts: 1,
        }),
    });
  }
  const apiKey = requireOpenRouterKey();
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
    "free route unavailable",
  );
  await claim(proof.providerReadbackSha256);
  return synthesizeOpenRouterWav({
    apiKey,
    model: profile.ttsModel,
    voice: profile.voiceName,
    text,
    style: profile.spokenStyle,
    channels: profile.channels,
    sampleRateHz: profile.sampleRateHz,
    ...(profile.locale === "uz-UZ" ? { speed: 1.12 } : {}),
    maxAttempts: 1,
  });
}
