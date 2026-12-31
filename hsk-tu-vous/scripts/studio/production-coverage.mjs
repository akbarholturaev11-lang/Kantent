// Read-only companion to content:make. Do not call a renderer, mint timing or
// turn a private sample into authority to publish.
import fs from "node:fs";
import path from "node:path";
import { hash, read, root, fileHash } from "./base.mjs";
import { optionalJson } from "../publication-control.mjs";
import { liveEventActive, liveEventPolicy } from "../live-event-plan.mjs";
import { liveEventTrackPath } from "../live-event-render.mjs";
import {
  resolveStageStory,
  studioStageActive,
  storyRequired,
} from "./production.mjs";
import { campaignEnding } from "./campaign.mjs";
import { scenarioPreflight } from "./scenario.mjs";
import { shopItem } from "./source.mjs";

const visual = read("content/visual-system.json");
const live = liveEventPolicy(visual);
const privateDir = path.join(root, "review/studio");
export function treatment(episode, policy = visual.studioStage) {
  const active = studioStageActive(episode, policy);
  const required = storyRequired(episode, policy);
  const liveActive = liveEventActive(episode, live);
  if (!liveActive)
    return {
      renderer: active ? null : "earlier-presentation",
      required,
      open: active ? ["live-events-inactive"] : [],
    };
  try {
    const story = resolveStageStory(episode, { policy });
    return {
      renderer: story ? "studio-stage" : "live-event",
      required,
      story: story ? hash(story) : null,
      open: [],
    };
  } catch (error) {
    return { renderer: "studio-stage", required, open: [error.message] };
  }
}

export function sampleStatus(row, receipt, dir = privateDir) {
  const checks = [
    "cueBefore",
    "cueAt",
    "cueAfter",
    "facePrivacy",
    "acting",
    "props",
    "subtitles",
    "safeArea",
    "duration",
    "ownerReview",
  ];
  if (row.spoken) checks.push("phone", "headphones");
  if (row.direction === "shop") checks.push("product");
  else checks.push("mandarin", "recall");
  const pending = (reason) => ({ reason, pending: checks });
  if (!receipt) return pending("no-matching-sample");
  if (
    !/^[a-f0-9]{64}$/.test(receipt.sha256 ?? "") ||
    !receipt.reviewer?.trim?.() ||
    !Number.isFinite(Date.parse(receipt.reviewedAt)) ||
    Date.parse(receipt.reviewedAt) > Date.now()
  )
    return pending("invalid-review");
  const file = path.join(dir, "samples", receipt.sha256 + ".mp4");
  if (!fs.existsSync(file) || fileHash(file) !== receipt.sha256)
    return pending("sample-missing-or-changed");
  const missing = checks.filter((key) => receipt.checks?.[key] !== true);
  return {
    sha256: receipt.sha256,
    pending: missing,
    reason: missing.length ? "incomplete-review" : null,
  };
}

export function productionCoverage() {
  const calendar = read("content/calendar.json");
  const profiles = read("content/languages.json").languages;
  const destinations = read("content/publication-destinations.json");
  const reviews =
    optionalJson(path.join(privateDir, "sample-reviews.json")) ?? {};
  const rows = [];
  const add = (entry) => {
    const key = hash(entry);
    const sample = sampleStatus(entry, reviews[key]);
    rows.push({
      ...entry,
      key,
      sample,
      status: entry.open.length
        ? "held"
        : sample.reason
          ? "needs-review"
          : "reviewed-sample",
    });
  };
  const effective = visual.studioStage.effectiveFromDate;
  const items = calendar.items.filter(
    (i) => i.status === "planned" && i.date >= effective,
  );
  const expert = calendar.expertQueue?.items.find((i) => i.status === "queued");
  if (expert) items.push({ ...expert, contentType: "expert" });
  for (const [language, profile] of Object.entries(profiles)) {
    const local = (file) =>
      optionalJson(path.join(root, profile.contentRoot, file));
    const lab = local("cta-lab.json");
    const seen = new Set();
    for (const item of items) {
      const type = item.contentType;
      const isExpert = type === "expert";
      const direction = isExpert ? "professional" : "hsk-ai";
      const source = local(
        item.promoFile ?? item.episodeFile ?? "episodes/" + item.id + ".json",
      );
      const format = source?.creativeFormatId ?? type;
      if (source) seen.add(format);
      const episode = {
        ...source,
        id: item.id,
        date: item.date,
        contentType: type,
        languageCode: profile.languageCode,
        ...(isExpert ? { kind: "expert" } : {}),
      };
      const { renderer, open, story, required } = treatment(episode);
      const voice = local((isExpert ? "expert-" : "") + "voice-profile.json");
      if (!source) open.push("missing-local-source");
      else if (
        source.id !== item.id ||
        source.languageCode !== profile.languageCode ||
        (source.date && source.date !== item.date)
      )
        open.push("local-source-mismatch");
      if (voice?.status !== "approved")
        open.push("voice-" + (voice?.status ?? "missing"));
      const track = optionalJson(liveEventTrackPath(episode));
      if (liveEventActive(episode, live) && !track)
        open.push("missing-live-track");
      if (source && required && !open.length) {
        try {
          open.push(...scenarioPreflight(episode, language).missing);
        } catch (e) {
          open.push(e.message);
        }
      }
      const routes = [destinations.videoDestinations[language]];
      const secondary = destinations.expertDuplicateDestinations;
      if (isExpert && language === secondary?.language) routes.push(secondary);
      for (const route of routes)
        for (const [platform, target] of Object.entries(route.platforms)) {
          const reasons = [...open];
          if (
            !target.ownerAuthorized ||
            !target.zernioPublishingAuthorized ||
            !target.verifiedAccountId
          )
            reasons.push("destination-not-enabled");
          const ending =
            type === "series-part"
              ? { mode: "no-cta" }
              : campaignEnding(lab, type, item.date, platform);
          if (!ending) reasons.push("no-approved-ending");
          add({
            direction,
            type,
            format,
            language,
            id: item.id,
            date: item.date,
            platform,
            accountId: target.verifiedAccountId ?? null,
            renderer,
            required,
            story,
            spoken: true,
            ending: ending?.mode ?? null,
            revision: hash([
              source,
              track,
              voice,
              ending,
              visual.studioStage,
              live,
            ]),
            open: reasons,
          });
        }
    }
    for (const { id } of read("content/creative-formats.json").formats) {
      if (seen.has(id)) continue;
      for (const platform of Object.keys(
        destinations.videoDestinations[language].platforms,
      ))
        add({
          direction: "hsk-ai",
          type: "lesson",
          format: id,
          language,
          platform,
          renderer: null,
          spoken: true,
          open: ["no-planned-local-sample"],
        });
    }
  }
  const shop = read("content/shop/channel-pacing.json");
  const snapshot = optionalJson(path.join(privateDir, "catalog.json"));
  for (const language of shop.languages)
    for (const format of read("content/shop/formats-24.json").formats) {
      const open = [];
      let revision = null;
      try {
        if (!snapshot) throw Error("missing-shop-catalog");
        const item = shopItem(snapshot, format.id, language);
        revision = hash([item, shop.voiceProfiles?.[language]]);
        if (
          item.voiceMode === "voiced" &&
          (language === "tg"
            ? !item.liveEvents.scenes[0].events.every((e) => e.cue)
            : format.id !== "F07")
        )
          open.push("spoken-scene-plan-required");
      } catch (e) {
        open.push(e.message);
      }
      for (const [platform, target] of Object.entries(shop.channels)) {
        if (
          (format.id === "F23") !== (platform === "hskAiAppLimitWindow") ||
          (target.allowedFormats && !target.allowedFormats.includes(format.id))
        )
          continue;
        const reasons = [...open];
        if (
          !target.enabled ||
          (!target.verifiedAccountId && platform !== "hskAiAppLimitWindow")
        )
          reasons.push("destination-not-enabled");
        const placement = {
          direction: "shop",
          type: "shop",
          format: format.id,
          language,
          platform,
          accountId: target.verifiedAccountId ?? null,
          renderer: "shop",
          spoken: format.voiceMode === "voiced",
          ending: format.ctaMode,
          revision,
          open: reasons,
        };
        add(placement);
        if (
          target.stories?.enabled &&
          target.stories.allowedFormats.includes(format.id)
        )
          add({ ...placement, platform: platform + "-stories" });
      }
    }
  return {
    effective,
    rows,
    productionAuthorized: false,
    calendarChanged: false,
  };
}
