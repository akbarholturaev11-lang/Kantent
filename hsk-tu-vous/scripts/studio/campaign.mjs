// Proposals are private editorial records. Neither a review nor a free calendar
// slot grants authority to create media, move a booking or publish.
import path from "node:path";
import { digest } from "../ai-operations.mjs";
import { optionalJson } from "../publication-control.mjs";
import { unifiedCommentCtaRule } from "../cta-endings.mjs";
import { bindExpertSource, bindHskAiSource } from "./freshness.mjs";

const present = (value) => typeof value === "string" && value.trim().length > 0;
export function campaignEnding(lab, contentType, date, platform) {
  if (contentType === "expert") return { mode: "no-cta" };
  const rule = unifiedCommentCtaRule(lab, { contentType, date });
  if (!rule) return null;
  if (rule.noVideoCtaPlatforms?.includes(platform))
    return { mode: "no-video-cta" };
  if (
    !rule.commentPlatforms?.includes(platform) ||
    ![rule.offerId, rule.formatId, rule.copy].every(present)
  )
    return null;
  return {
    mode: "comment",
    offerId: rule.offerId,
    formatId: rule.formatId,
    copy: rule.copy,
  };
}

export function campaignSource(root, dir, brief, now) {
  const { reference: id, language, type: contentType } = brief;
  const file = (base) =>
    optionalJson(path.join(root, base, "episodes", id + ".json"));
  const episode = file(dir);
  const shared = file("content");
  const input = { id, language, contentType, now: +now };
  const binding =
    contentType === "expert"
      ? bindExpertSource(root, { ...input, episode })
      : bindHskAiSource(root, {
          ...input,
          learningFactSources: episode?.learningFactSources,
        });
  const errors = [...binding.errors];
  if (!episode) errors.push("missing-local-episode");
  else if (
    episode.id !== id ||
    episode.languageCode?.split("-")[0] !== language
  )
    errors.push("wrong-local-episode");
  if (shared && episode && shared !== episode) {
    for (const phrase of new Set(brief.body?.match(/[㐀-鿿]+/gu) ?? []))
      if (!JSON.stringify(shared).includes(phrase))
        errors.push("unverified-shared-phrase:" + phrase);
  }
  if (!shared?.learningFactSources?.length) errors.push("missing-shared-facts");
  return {
    episode,
    errors,
    sharedVersion: shared?.learningFactSources?.length
      ? digest(shared.learningFactSources)
      : null,
    sourceRevision: episode ? digest([binding.sourceRevision, episode]) : null,
  };
}

export function calendarProposal(draft, details, reviews, now) {
  const {
    author,
    route,
    type,
    language,
    direction,
    script,
    adaptation,
    changed,
  } = draft;
  const campaign = {
    direction,
    type,
    language,
    route,
    primaryMetric: route.primary,
    ...details,
    script,
    actions: draft.actions ?? draft.stages,
    slot: author.slot,
    voice: draft.voice,
    decision: {
      selected: changed ? "variant" : "control",
      adaptation,
      evidence: draft.source?.postId ?? null,
      readouts: draft.readouts,
    },
  };
  const reviewKey = digest(campaign);
  const review = reviews?.[reviewKey];
  const open = [...author.open];
  if (
    ![
      campaign.goal,
      campaign.audience,
      campaign.primaryMetric,
      campaign.sharedVersion,
      campaign.sourceRevision,
      route.accountId,
      campaign.ending?.mode,
    ].every(present)
  )
    open.push("incomplete-campaign");
  if (!campaign.slot && !open.length) open.push("missing-calendar-slot");
  if (!script.length || !script.every(present) || !campaign.actions?.length)
    open.push("incomplete-script");
  const reviewed =
    present(review?.author) &&
    review.language === language &&
    present(review.reviewedAt) &&
    Date.parse(review.reviewedAt) <= +now &&
    author.humanReview.every((key) => review.checks?.[key] === true);
  return {
    ...campaign,
    reviewKey,
    checks: author.humanReview,
    open,
    status: open.length
      ? "author-required"
      : reviewed
        ? "reviewed-proposal"
        : "awaiting-author-review",
    review:
      !open.length && reviewed
        ? { author: review.author, reviewedAt: review.reviewedAt }
        : null,
    proposalOnly: true,
    calendarChanged: false,
    productionAuthorized: false,
    approval: null,
  };
}

export function shopCampaign(draft, item, pack, product, reviews, now) {
  const slot =
    pack.scheduleSlots.find(
      (s) =>
        s.itemId === item.itemId &&
        s.platform === draft.route.platform &&
        s.destinationId === draft.route.accountId,
    ) ?? null;
  const open = [];
  if (!slot || !(Date.parse(slot.scheduledFor) > +now))
    open.push("no-future-shop-slot");
  const title = item.locale === "tg" ? product.title_tj : product.title_ru;
  if (!present(title)) open.push("missing-local-product-name");
  const author = {
    slot,
    open,
    humanReview: [
      "idiom",
      "spoken rhythm",
      "local example",
      "product and scenes",
    ],
    scriptVersion: digest([draft.script, draft.stages]),
    factVersion: draft.offerVersion,
    calendarChanged: false,
    approval: null,
    status: open.length ? "author-required" : "ready-for-human-review",
  };
  return {
    author,
    calendarSlot: slot,
    campaign: calendarProposal(
      { ...draft, author },
      {
        audience:
          item.locale === "tg" ? "Харидори " + title : "Покупатель " + title,
        goal: item.funnelLayer,
        ending: { mode: item.ctaMode },
        sharedVersion: draft.offerVersion,
        sourceRevision: digest([
          pack.productId,
          pack.productRevision,
          draft.offerVersion,
          title,
          item.creativeKey,
        ]),
      },
      reviews,
      now,
    ),
  };
}
