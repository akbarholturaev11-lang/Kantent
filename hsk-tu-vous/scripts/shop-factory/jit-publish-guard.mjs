/**
 * Gate 5 — Just-In-Time (JIT) Pre-Publish Guard (`S12.02a`) + Zernio V2 Payload Builder.
 *
 * Re-validates live SHOP product/offer/media state, marketing pause flag, and live
 * Zernio account connectivity IMMEDIATELY before scheduling or publishing.
 *
 * Supports Instagram Trial Reels (`platformOptions.trialParams.graduationStrategy = "SS_PERFORMANCE"`)
 * verified against official Zernio V2 docs on 2026-12-28.
 */
import { offerBinding, loadShopFactoryConfig } from "./plan-format-pack.mjs";
import {
  inspectAdvertisedPrice,
  validateProductEligibility,
  validateShopFormatItem,
} from "./shop-qa-gates.mjs";

export function evaluateJitPrePublish({
  slot,
  item,
  liveProductPayload,
  liveMediaPayload,
  liveZernioAccount,
  marketingPaused,
  pilotApprovedByOwner = false,
  isFirstPilot = true,
  linkReadback,
  now = Date.now(),
}) {
  const blockers = [];

  if (marketingPaused !== false) {
    blockers.push("held-paused:shop-marketing-paused");
  }
  if (pilotApprovedByOwner !== true || typeof isFirstPilot !== "boolean") {
    blockers.push("held-approval:first-pilot-requires-owner-preview-approval");
  }

  // Re-check live product, offer freshness, stock, and approved media rights.
  const eligibility = validateProductEligibility(
    liveProductPayload,
    liveMediaPayload,
  );
  if (!eligibility.ok) {
    for (const err of eligibility.errors) {
      if (err.includes("offer")) blockers.push(`held-stockout:${err}`);
      else if (err.includes("media")) blockers.push(`held-rights:${err}`);
      else blockers.push(`held-product:${err}`);
    }
  }

  // Re-check that any price mentioned in the post caption still matches live TJS price.
  if (eligibility.offer && typeof item?.postCaption === "string") {
    const capPrice = inspectAdvertisedPrice(item.postCaption);
    if (
      capPrice.kind === "fixed" &&
      capPrice.minor !== eligibility.offer.price_tjs_minor
    ) {
      blockers.push(
        `held-price-drift:caption=${capPrice.minor}:live=${eligibility.offer.price_tjs_minor}`,
      );
    }
  }

  // Re-check live Zernio account connection for social destinations.
  if (slot?.platform !== "hsk-ai-s1204g") {
    if (!liveZernioAccount) {
      blockers.push("held-account:missing-live-account-readback");
    } else if (
      liveZernioAccount.status !== "connected" ||
      liveZernioAccount.isActive !== true ||
      liveZernioAccount.needsReconnection !== false
    ) {
      blockers.push(
        `held-account-disconnected:${liveZernioAccount.username ?? liveZernioAccount.id}:${liveZernioAccount.status}`,
      );
    }
  }

  const channel = loadShopFactoryConfig().pacing.channels[slot?.platform];
  if (
    (channel?.allowedFormats &&
      !channel.allowedFormats.includes(item?.formatId)) ||
    !slot?.slotId ||
    !Number.isFinite(Date.parse(slot.scheduledFor)) ||
    (slot?.platform === "instagram" &&
      (!["trial-reel", "reel"].includes(slot.publishMode) ||
        (slot.publishMode === "trial-reel" &&
          (!channel?.trialReels?.enabled ||
            slot.trialGraduationStrategy !==
              channel.trialReels.graduationStrategy)))) ||
    (slot?.platform === "telegram" && slot.publishMode !== "channel-post")
  )
    blockers.push("held-account:unsupported-slot");
  if (
    !channel?.enabled ||
    !channel.verifiedAccountId ||
    liveZernioAccount?.id !== channel.verifiedAccountId ||
    liveZernioAccount?.platform !== slot?.platform ||
    slot?.destinationId !== channel.verifiedAccountId ||
    !slot?.itemId ||
    slot.itemId !== item?.itemId
  )
    blockers.push("held-account:unapproved-route");
  if (
    !item?.postCaption ||
    !validateShopFormatItem(item ?? {}, {
      offerPriceTjsMinor: eligibility.offer?.price_tjs_minor,
    }).ok
  )
    blockers.push("held-creative:recheck");
  if (eligibility.ok) {
    const binding = offerBinding(eligibility);
    if (JSON.stringify(binding) !== JSON.stringify(item?.offerBinding))
      blockers.push("held-product:revision-or-offer-changed");
    const checked = Date.parse(linkReadback?.checkedAt);
    if (
      !(Date.parse(eligibility.offer.expires_at) > now) ||
      !(Date.parse(eligibility.offer.observed_at) <= now)
    )
      blockers.push("held-stockout:missing-freshness");
    const urls =
      String(item?.postCaption ?? "").match(/https?:\/\/[^\s]+/gi) ?? [];
    if (
      (item?.ctaMode !== "no-cta" || urls.length) &&
      (linkReadback?.active !== true ||
        linkReadback?.creativeKey !== item?.creativeKey ||
        !linkReadback?.publicLinkId ||
        linkReadback?.trackedUrl === binding.destination ||
        linkReadback.status !== 200 ||
        linkReadback.productId !== binding.productId ||
        linkReadback.destination !== binding.destination ||
        !/^https:\/\//.test(binding.destination) ||
        !(now >= checked && now - checked <= 60000) ||
        !linkReadback.trackedUrl?.startsWith("https://") ||
        urls.length !== 1 ||
        urls[0] !== linkReadback.trackedUrl)
    )
      blockers.push("held-link:unverified-tracked-destination");
  }
  if (blockers.length > 0) {
    return {
      ok: false,
      jitStatus: blockers[0].split(":")[0],
      blockers,
      payload: null,
    };
  }

  const payload = buildZernioV2PostPayload({ slot, item, liveZernioAccount });
  return {
    ok: true,
    jitStatus: "passed",
    blockers: [],
    payload,
    dispatchAuthorized: false,
  };
}

/**
 * Builds an exact Zernio V2 `POST /v2/posts` payload (does NOT send anything).
 * Applies Instagram Trial Reels (`trialParams.graduationStrategy`) when `publishMode === "trial-reel"`.
 */
export function buildZernioV2PostPayload({
  slot,
  item,
  liveZernioAccount,
  videoPublicUrl,
  coverPublicUrl,
}) {
  const platformEntry = {
    platform: slot.platform,
    accountId: liveZernioAccount?.id ?? slot.destinationId,
  };

  if (slot.platform === "instagram") {
    const platformOptions = {};
    if (slot.publishMode === "trial-reel") {
      platformOptions.trialParams = {
        graduationStrategy: slot.trialGraduationStrategy ?? "SS_PERFORMANCE",
      };
    } else if (slot.publishMode === "story") {
      platformOptions.contentType = "story";
    }
    if (coverPublicUrl) {
      platformOptions.instagramThumbnail = coverPublicUrl;
    }
    platformEntry.platformOptions = platformOptions;
  }

  return {
    idempotencyKey: `shop-${item.creativeKey}-${slot.platform}-${slot.slotId}`,
    body: {
      content: item.postCaption,
      externalId: item.creativeKey,
      scheduledFor: slot.scheduledFor,
      mediaItems: [
        {
          type: "video",
          url: videoPublicUrl ?? `r2-pending://${item.itemId}.mp4`,
          ...(coverPublicUrl ? { thumbnail: coverPublicUrl } : {}),
        },
      ],
      platforms: [platformEntry],
      metadata: {
        creativeKey: item.creativeKey,
        formatId: item.formatId,
        funnelLayer: item.funnelLayer,
        locale: item.locale,
        packId: item.packId,
      },
    },
  };
}
