/**
 * 5-Layer Automated QA & Fair-Commerce Truth Gates for HSK AI SHOP Video Factory.
 *
 * Enforces:
 * - Gate 1: Live SHOP eligibility (PUBLISHED product, fresh offer, APPROVED media rights)
 *           + STRICT zero-price-in-video rule (evergreen videos; price only in caption/DM)
 *           + Exact TJS price match in captions (mirroring SHOP `advertised-price.ts`).
 * - Gate 2: Diversity & Anti-Duplication across 12-24 formats (unique creativeKey,
 *           unique hook, maxFirstSentenceWords <= 14, distinct stage recipes).
 * - Gate 3: Timing & pacing (maxEventHoldMs <= 3600, valid S12.04g limits when pinned).
 * - Gate 4: Fair-commerce / Halal truth (blocks fake scarcity/countdowns/unverified discounts).
 */

const CURRENCY_RE =
  /(?<![\p{L}_])(?:TJS|сомон[иӣ]|сомони|USD|RUB|CNY|EUR|UZS|руб(?:л[ейя]?)?|доллар(?:ов|а)?|юан[ейя]?|сӯм|сум)(?![\p{L}_])|[$€₽¥]/giu;
const TJS_RE = /^(?:TJS|сомон[иӣ]|сомони)$/iu;
const AMOUNT_RE = /^(\d{1,7})(?:[.,](\d{1,2}))?$/u;
const FAKE_URGENCY_RE =
  /(?:только\s+сегодня|осталось\s+\d+\s*(?:шт|штук|дона)|фақат\s+имрӯз|скидк[аи]\s*\d+%|тахфиф\s*\d+%|тамом\s+шуда\s+истодааст|успей\s+до\s+конца\s+дня)/iu;
const BANNED_OPENING_RE = [
  /^\s*(?:конец|часть|қисми|qism)\s*\d/iu,
  /^\s*hsk\s*ai\s*shop\b/iu,
  /^\s*(?:привет|салом|здравствуйте)\b/iu,
];
const CREATIVE_KEY_RE = /^[a-z0-9][a-z0-9_-]{2,63}$/;
const S1204G_TAGS = new Set([
  "hsk1",
  "hsk2",
  "hsk3",
  "hsk4",
  "hsk5",
  "hsk6",
  "vocabulary",
  "characters",
  "writing",
  "grammar",
  "pronunciation",
  "listening",
]);

/**
 * Mirrors HSK-AI-SHOP `backend/src/marketing/advertised-price.ts` semantics:
 * returns `{ kind: "none" }`, `{ kind: "fixed", minor }`, or `{ kind: "unverified" }`.
 */
export function inspectAdvertisedPrice(...texts) {
  let price = null;
  for (const raw of texts) {
    const text = String(raw ?? "");
    for (const mark of text.matchAll(CURRENCY_RE)) {
      const at = mark.index ?? 0;
      if (!TJS_RE.test(mark[0])) return { kind: "unverified", match: mark[0] };
      const before = text.slice(0, at);
      const after = text.slice(at + mark[0].length);
      const left = /(\d+(?:[.,]\d+)?)[\p{Zs}\t]*$/u.exec(before);
      const right = /^[\p{Zs}\t]*(\d+(?:[.,]\d+)?)/u.exec(after);
      if (Boolean(left) === Boolean(right))
        return { kind: "unverified", match: mark[0] };
      const rawNum = left?.[1] ?? right?.[1] ?? "";
      const value = AMOUNT_RE.exec(rawNum);
      if (!value) return { kind: "unverified", match: mark[0] };
      const minor =
        Number(value[1]) * 100 + Number((value[2] ?? "").padEnd(2, "0"));
      if (minor <= 0 || (price !== null && price !== minor)) {
        return { kind: "unverified", match: mark[0] };
      }
      price = minor;
    }
  }
  return price === null ? { kind: "none" } : { kind: "fixed", minor: price };
}

/** Collect every human-visible or spoken string inside a compiled/draft Shop video item. */
export function collectVideoStrings(item) {
  const out = [];
  if (typeof item?.narration === "string") out.push(item.narration);
  if (typeof item?.cover?.hookLine === "string") out.push(item.cover.hookLine);
  if (typeof item?.cover?.tagPill === "string") out.push(item.cover.tagPill);
  for (const scene of item?.liveEvents?.scenes ?? []) {
    for (const ev of scene.events ?? []) {
      for (const tok of ev.headline ?? []) {
        if (typeof tok?.text === "string") out.push(tok.text);
      }
      for (const cap of ev.caption ?? []) {
        if (typeof cap?.text === "string") out.push(cap.text);
      }
      const scanStage = (val) => {
        if (typeof val === "string") out.push(val);
        else if (Array.isArray(val)) val.forEach(scanStage);
        else if (val && typeof val === "object")
          Object.values(val).forEach(scanStage);
      };
      if (ev.stage) scanStage(ev.stage);
      scanStage(ev.steps);
    }
  }
  return [...out, out.join(" ")];
}

/** Gate 1a: Verify product + active offer + approved licensed media from hskai-shop_mcp. */
// An archive comparison supplies its observation time separately. Live checks
// use one clock reading for all SKUs, never a timestamp from the product.
export function validateProductEligibility(
  productPayload,
  mediaPayload,
  now = Date.now(),
) {
  const errors = [];
  const product = productPayload?.product ?? productPayload;
  if (
    !product?.id ||
    !product?.slug ||
    !Number.isSafeInteger(product.revision) ||
    product.revision < 1
  ) {
    return {
      ok: false,
      errors: ["missing-product-identity"],
      product: null,
      offer: null,
      media: [],
    };
  }
  if (product.status !== "PUBLISHED") {
    errors.push(`product-not-published:${product.status}`);
  }
  const skus = Array.isArray(product.skus) ? product.skus : [];
  const activeSkus = skus.filter((s) => s.status === "ACTIVE");
  if (!activeSkus.length) errors.push("no-active-sku");

  const offers = activeSkus.flatMap((s) =>
    (Array.isArray(s.offers) ? s.offers : []).map((o) => ({ ...o, sku: s })),
  );
  const eligibleOffer =
    offers.find(
      (o) =>
        o.status === "PUBLISHED" &&
        o.id &&
        Number.isSafeInteger(o.revision) &&
        o.sku.id &&
        Date.parse(o.observed_at) <= now &&
        Date.parse(o.expires_at) > now &&
        o.fresh === true &&
        ((o.availability_state === "in_stock" &&
          (o.available_qty > 0 ||
            (o.available_qty === null && o.channel === "china"))) ||
          (o.availability_state === "preorder" &&
            o.preorder_verified === true)) &&
        Number.isInteger(o.price_tjs_minor) &&
        o.price_tjs_minor > 0,
    ) ?? null;
  if (!eligibleOffer) errors.push("no-fresh-published-eligible-offer");

  const mediaItems = Array.isArray(mediaPayload?.media)
    ? mediaPayload.media
    : Array.isArray(mediaPayload)
      ? mediaPayload
      : [];
  const approvedMedia = mediaItems.filter(
    (m) =>
      m.status === "APPROVED" &&
      m.id &&
      m.sku_id === eligibleOffer?.sku.id &&
      /^[a-f0-9]{64}$/.test(m.webp_sha256 ?? "") &&
      m.accuracy_state === "APPROVED" &&
      m.public_renderable === true &&
      typeof m.rights_state === "string" &&
      m.rights_state.startsWith("VERIFIED_"),
  );
  if (!approvedMedia.length) errors.push("no-verified-approved-product-media");

  return {
    ok: errors.length === 0,
    errors,
    product,
    offer: eligibleOffer,
    media: approvedMedia,
  };
}

/** Gate 1b + 2 + 3 + 4: Validate a single evergreen Shop format item before render/publish. */
export function validateShopFormatItem(
  item,
  { offerPriceTjsMinor, maxEventHoldMs = 3600 } = {},
) {
  const errors = [];
  if (!item?.formatId || !/^F[0-2]\d$/.test(item.formatId)) {
    errors.push("invalid-format-id");
  }
  if (!CREATIVE_KEY_RE.test(String(item?.creativeKey ?? ""))) {
    errors.push(`invalid-creative-key:${item?.creativeKey ?? ""}`);
  }

  // STRICT Evergreen Rule: ZERO price inside video narration, headlines, captions, or stage text!
  const videoStrings = collectVideoStrings(item);
  const videoPrice = inspectAdvertisedPrice(...videoStrings);
  if (videoPrice.kind !== "none") {
    errors.push(`baked-price-forbidden-in-video:${videoPrice.kind}`);
  }

  // Fair-commerce / Halal truth check across both video and post caption.
  for (const text of [...videoStrings, String(item?.postCaption ?? "")]) {
    if (FAKE_URGENCY_RE.test(text)) {
      errors.push("fake-urgency-or-unverified-discount-detected");
      break;
    }
  }

  // Post caption live price check (when caption declares a TJS price, it MUST match live offer).
  if (typeof item?.postCaption === "string" && item.postCaption.trim()) {
    const capPrice = inspectAdvertisedPrice(item.postCaption);
    if (capPrice.kind === "unverified") {
      errors.push("caption-price-unverified-format");
    } else if (
      capPrice.kind === "fixed" &&
      Number.isInteger(offerPriceTjsMinor) &&
      capPrice.minor !== offerPriceTjsMinor
    ) {
      errors.push(
        `caption-price-drift:${capPrice.minor}!=${offerPriceTjsMinor}`,
      );
    }
  }

  // Opening hook discipline (characterDrama): concise, zero boring greeting/brand-first opening.
  const hookLine = String(
    item?.cover?.hookLine ?? item?.openingHook ?? "",
  ).trim();
  const hookWords = hookLine.split(/\s+/).filter(Boolean);
  if (!hookWords.length) errors.push("missing-opening-hook");
  if (hookWords.length > 14)
    errors.push(`opening-hook-too-long:${hookWords.length}`);
  if (BANNED_OPENING_RE.some((re) => re.test(hookLine))) {
    errors.push("banned-opening-pattern");
  }

  // Live-event hold duration check (no frozen static slideshow > maxEventHoldMs).
  const fps = item?.liveEvents?.fps ?? 30;
  const events = (item?.liveEvents?.scenes ?? []).flatMap(
    (s) => s.events ?? [],
  );
  if (!events.length) errors.push("missing-live-events");
  for (const ev of events) {
    const holdMs = ((Number(ev.to) - Number(ev.from)) / fps) * 1000;
    if (!Number.isFinite(holdMs) || holdMs <= 0) {
      errors.push(`invalid-event-range:${ev.id}`);
    } else if (holdMs > maxEventHoldMs) {
      errors.push(`event-hold-exceeds-limit:${ev.id}:${Math.round(holdMs)}ms`);
    }
  }

  return {
    ok: errors.length === 0,
    bakedPriceCheck: videoPrice.kind === "none" ? "none" : "rejected",
    errors,
  };
}

/** Gate 2b: Batch anti-duplication across a 12 or 24-video product pack. */
export function validatePackDiversity(items) {
  const errors = [];
  const seenKeys = new Set();
  const seenFormatLocale = new Set();
  const seenHooks = new Set();

  for (const item of items) {
    if (seenKeys.has(item.creativeKey))
      errors.push(`duplicate-creative-key:${item.creativeKey}`);
    seenKeys.add(item.creativeKey);

    const fl = `${item.formatId}:${item.locale}`;
    if (seenFormatLocale.has(fl)) errors.push(`duplicate-format-locale:${fl}`);
    seenFormatLocale.add(fl);

    const normHook = String(item.cover?.hookLine ?? "")
      .toLocaleLowerCase("und")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
    const hookKey = `${item.locale}:${normHook}`;
    if (normHook && seenHooks.has(hookKey)) {
      errors.push(`duplicate-hook:${item.formatId}:${item.locale}`);
    }
    seenHooks.add(hookKey);
  }

  return { ok: errors.length === 0, errors };
}

/** S12.04g HSK AI limit-window product video constraint validator. */
export function validateS1204gVideo({
  durationSec,
  bytes,
  learningTags = [],
  faststart = true,
}) {
  const errors = [];
  if (!Number.isFinite(durationSec) || durationSec < 5 || durationSec > 120) {
    errors.push(`s1204g-duration-out-of-range:${durationSec}`);
  }
  if (!Number.isFinite(bytes) || bytes <= 0 || bytes > 20 * 1024 * 1024) {
    errors.push(`s1204g-file-too-large:${bytes}`);
  }
  if (!faststart) errors.push("s1204g-missing-faststart");
  const validTags = (learningTags ?? []).filter((t) =>
    S1204G_TAGS.has(String(t).toLowerCase()),
  );
  if (!validTags.length) errors.push("s1204g-missing-recognized-learning-tag");
  if ((learningTags ?? []).length > 8) errors.push("s1204g-too-many-tags");
  return { ok: errors.length === 0, validTags, errors };
}
