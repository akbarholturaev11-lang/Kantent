// Source-version binding and selective freshness invalidation across HSK AI, SHOP, and Expert.
// Read-only evaluation: never mutates creative scripts, approved audio, or historical receipts.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { readJson } from "../publication-control.mjs";
import { validateProductEligibility } from "../shop-factory/shop-qa-gates.mjs";
import { offerBinding } from "../shop-factory/plan-format-pack.mjs";

const sha = (value) =>
  createHash("sha256")
    .update(
      typeof value === "string" || Buffer.isBuffer(value)
        ? value
        : JSON.stringify(value),
    )
    .digest("hex");

const isSha256 = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);

function fileSha256Inside(root, relPath) {
  if (
    typeof relPath !== "string" ||
    !relPath.trim() ||
    relPath.startsWith("/") ||
    relPath.includes("..")
  ) {
    return null;
  }
  const abs = path.resolve(root, relPath);
  const resolvedRoot = fs.realpathSync(root);
  if (!fs.existsSync(abs)) return null;
  const real = fs.realpathSync(abs);
  if (real !== resolvedRoot && !real.startsWith(resolvedRoot + path.sep))
    return null;
  if (!fs.statSync(real).isFile()) return null;
  return sha(fs.readFileSync(real));
}

function goalFor(root, contentType) {
  const formats = readJson(path.join(root, "content/creative-formats.json"));
  if (contentType === "expert") return formats?.expertPolicy ?? null;
  return formats?.contentGoals?.byContentType?.[contentType] ?? null;
}

/**
 * Bind an HSK AI lesson, series-part, or advertisement to its verified source facts,
 * marketing goal, and (for ads) real released product evidence captures.
 */
export function bindHskAiSource(
  root,
  {
    id,
    contentType = "lesson",
    language = "ru",
    claims = [],
    evidence = [],
    learningFactSources = [],
    featureCatalog = null,
    now = Date.now(),
  } = {},
) {
  const errors = [];
  if (!id || typeof id !== "string") errors.push("missing-source-id");
  const goal = goalFor(root, contentType);
  if (!goal) errors.push(`unknown-marketing-goal:${contentType}`);

  const evidenceRecords = [];
  const evidenceById = new Map();
  for (const ev of Array.isArray(evidence) ? evidence : []) {
    if (!ev?.id || !ev?.kind) {
      errors.push("invalid-evidence-entry");
      continue;
    }
    if (ev.verified === false || ev.fabricated === true) {
      errors.push(`unsupported-evidence:${ev.id}`);
      continue;
    }
    let fileHash = ev.sha256 ?? null;
    if (ev.sourcePath) {
      const computed = fileSha256Inside(root, ev.sourcePath);
      if (!computed) {
        errors.push(`missing-evidence-file:${ev.id}`);
        continue;
      }
      if (fileHash && fileHash !== computed) {
        errors.push(`evidence-hash-mismatch:${ev.id}`);
        continue;
      }
      fileHash = computed;
    } else if (ev.kind === "real-capture" && !isSha256(fileHash)) {
      errors.push(`missing-capture-hash:${ev.id}`);
      continue;
    }
    const rec = {
      id: ev.id,
      kind: ev.kind,
      sourcePath: ev.sourcePath ?? null,
      sha256: fileHash,
      releaseRevision: ev.releaseRevision ?? null,
      checkedAt: ev.checkedAt ?? null,
    };
    evidenceById.set(ev.id, rec);
    evidenceRecords.push(rec);
  }

  const normalizedClaims = [];
  for (const claim of Array.isArray(claims) ? claims : []) {
    if (!claim?.id || !claim?.text) {
      errors.push("invalid-claim");
      continue;
    }
    const refs = Array.isArray(claim.evidenceIds) ? claim.evidenceIds : [];
    if (!refs.length || refs.some((refId) => !evidenceById.has(refId))) {
      errors.push(`unsupported-claim:${claim.id}`);
      continue;
    }
    if (claim.featureId && featureCatalog) {
      const feature = featureCatalog[claim.featureId];
      if (!feature || feature.released !== true || feature.withdrawn === true) {
        errors.push(`feature-withdrawn-or-unreleased:${claim.featureId}`);
        continue;
      }
      if (
        claim.featureRevision &&
        feature.revision &&
        claim.featureRevision !== feature.revision
      ) {
        errors.push(`feature-revision-changed:${claim.featureId}`);
        continue;
      }
    }
    normalizedClaims.push({
      id: claim.id,
      featureId: claim.featureId ?? null,
      featureRevision:
        claim.featureId && featureCatalog?.[claim.featureId]?.revision
          ? featureCatalog[claim.featureId].revision
          : (claim.featureRevision ?? null),
      textHash: sha(claim.text),
      evidenceIds: [...refs].sort(),
    });
  }

  const factSources = [];
  for (const src of Array.isArray(learningFactSources)
    ? learningFactSources
    : []) {
    if (
      !src?.title ||
      !src?.url ||
      !src?.checkedAt ||
      !Number.isFinite(Date.parse(src.checkedAt))
    ) {
      errors.push("invalid-learning-fact-source");
      continue;
    }
    if (Date.parse(src.checkedAt) > now) {
      errors.push("future-learning-fact-source");
      continue;
    }
    factSources.push({
      title: src.title,
      url: src.url,
      checkedAt: src.checkedAt,
      supports: src.supports ?? null,
    });
  }

  if (contentType === "advertisement" && !normalizedClaims.length) {
    errors.push("advertisement-requires-verified-claims");
  }
  if (
    contentType !== "advertisement" &&
    !factSources.length &&
    !normalizedClaims.length
  ) {
    errors.push("teaching-requires-verified-fact-sources");
  }

  const videoPayload = {
    direction: "hsk-ai",
    id,
    contentType,
    language,
    goalMetric: goal?.primaryMetric ?? null,
    claims: normalizedClaims,
    evidence: evidenceRecords,
    factSources,
  };
  const copyPayload = {
    direction: "hsk-ai",
    id,
    contentType,
    language,
    goal,
    claims: normalizedClaims,
  };

  return {
    ok: errors.length === 0,
    direction: "hsk-ai",
    id,
    language,
    contentType,
    errors,
    videoFactRevision: sha(videoPayload),
    offerCopyRevision: sha(copyPayload),
    sourceRevision: sha([videoPayload, copyPayload]),
  };
}

/**
 * Bind a SHOP product/SKU/offer/promo/media snapshot into two independent revisions:
 * - videoFactRevision (price-free: SKU, product rev, media SHA-256, verified rights)
 * - offerCopyRevision (live price, stock, freshness window, destination, verified promo)
 * An offer-only price change preserves the price-free video while invalidating copy & approval.
 */
export function bindShopSource({
  root = null,
  productPayload,
  mediaPayload,
  productImagePath = null,
  promo = null,
  now = Date.now(),
} = {}) {
  const errors = [];
  const eligibility = validateProductEligibility(productPayload, mediaPayload, now);
  if (!eligibility.ok) errors.push(...eligibility.errors);

  const product = eligibility.product;
  const offer = eligibility.offer;
  const media = eligibility.media;

  if (offer) {
    const observedMs = Date.parse(offer.observed_at);
    const expiresMs = Date.parse(offer.expires_at);
    if (!Number.isFinite(observedMs) || observedMs > now)
      errors.push("offer-observed-in-future");
    if (!Number.isFinite(expiresMs) || expiresMs <= now)
      errors.push("offer-expired");
    if (
      offer.availability_state === "in_stock" &&
      !(
        offer.available_qty > 0 ||
        (offer.available_qty === null && offer.channel === "china")
      )
    ) {
      errors.push("offer-out-of-stock");
    }
  }

  let localImageSha256 = null;
  if (productImagePath && root) {
    localImageSha256 = fileSha256Inside(root, productImagePath);
    if (!localImageSha256) {
      errors.push("missing-product-image");
    } else if (
      offer &&
      !media.some(
        (m) => m.sku_id === offer.sku.id && m.webp_sha256 === localImageSha256,
      )
    ) {
      errors.push("product-image-hash-or-rights-mismatch");
    }
  }

  let normalizedPromo = null;
  if (promo != null) {
    const promoExpires = Date.parse(promo.expiresAt ?? "");
    if (
      promo.verified !== true ||
      !promo.id ||
      !Number.isFinite(promoExpires) ||
      promoExpires <= now
    ) {
      errors.push("promo-expired-or-unverified");
    } else {
      normalizedPromo = {
        id: promo.id,
        revision: promo.revision ?? 1,
        discountMinor: promo.discountMinor ?? null,
        expiresAt: promo.expiresAt,
      };
    }
  }

  const bound = eligibility.ok ? offerBinding(eligibility) : null;
  const videoFactPayload = {
    direction: "shop",
    productId: product?.id ?? null,
    productRevision: product?.revision ?? null,
    productStatus: product?.status ?? null,
    skuId: offer?.sku?.id ?? null,
    packQty: offer?.sku?.pack_qty ?? null,
    media: media
      .map((m) => ({
        id: m.id,
        skuId: m.sku_id,
        webpSha256: m.webp_sha256,
        rightsState: m.rights_state,
        accuracyState: m.accuracy_state,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    localImageSha256,
  };
  const offerCopyPayload = {
    direction: "shop",
    offerId: offer?.id ?? null,
    offerRevision: offer?.revision ?? null,
    priceTjsMinor: offer?.price_tjs_minor ?? null,
    availabilityState: offer?.availability_state ?? null,
    availableQty: offer?.available_qty ?? null,
    destination: bound?.destination ?? offer?.destination_ref ?? null,
    promo: normalizedPromo,
  };

  return {
    ok: errors.length === 0,
    direction: "shop",
    id: product?.id ?? null,
    errors,
    offerBinding: bound,
    videoFactRevision: sha(videoFactPayload),
    offerCopyRevision: sha(offerCopyPayload),
    sourceRevision: sha([videoFactPayload, offerCopyPayload]),
  };
}

/**
 * Bind an Expert (PROFESSIONAL FORMAT) source to its teaching evidence, content goal,
 * and strict no-CTA policy.
 */
export function bindExpertSource(
  root,
  { id, language = "ru", episode, now = Date.now() } = {},
) {
  const errors = [];
  if (!id || !id.startsWith("expert-")) errors.push("invalid-expert-id");
  const goal = goalFor(root, "expert");
  if (!goal) errors.push("missing-expert-goal");
  if (!episode || typeof episode !== "object") {
    return {
      ok: false,
      direction: "professional",
      id: id ?? null,
      language,
      errors: [...errors, "missing-expert-episode"],
      videoFactRevision: null,
      offerCopyRevision: null,
      sourceRevision: null,
    };
  }
  if (episode.cta || episode.scenes?.some((s) => s.kind === "cta")) {
    errors.push("expert-cta-forbidden");
  }
  const sources = Array.isArray(episode.learningFactSources)
    ? episode.learningFactSources
    : [];
  if (!sources.length) {
    errors.push("expert-missing-fact-sources");
  }
  for (const src of sources) {
    if (
      !src?.title ||
      !src?.url ||
      !src?.checkedAt ||
      !Number.isFinite(Date.parse(src.checkedAt))
    ) {
      errors.push("expert-invalid-fact-source");
    } else if (Date.parse(src.checkedAt) > now) {
      errors.push("expert-future-fact-source");
    }
  }
  const payload = {
    direction: "professional",
    id,
    language,
    goalMetric: goal?.primaryMetric ?? null,
    noCta: true,
    factSources: sources,
    scriptHash: sha(
      (episode.scenes ?? []).map((s) => s.narration ?? "").join(" "),
    ),
  };
  const rev = sha(payload);
  return {
    ok: errors.length === 0,
    direction: "professional",
    id,
    language,
    errors,
    videoFactRevision: rev,
    offerCopyRevision: rev,
    sourceRevision: rev,
  };
}

/**
 * Compare existing planned/prepared packages against current verified bindings.
 * Changes invalidate ONLY affected packages and distinguish price-only copy refresh
 * from full scenario/video invalidation.
 */
export function evaluateFreshnessImpact(packages, bindingsByKey) {
  return packages.map((pkg) => {
    const key = pkg.bindingKey ?? `${pkg.direction}:${pkg.id}`;
    const current = bindingsByKey[key];
    if (!current) {
      return {
        packageId: pkg.packageId ?? key,
        direction: pkg.direction,
        language: pkg.language,
        status: "held-missing-source",
        videoPreserved: false,
        invalidated: ["scenario", "video", "copy", "approval"],
        reasons: ["missing-current-source-binding"],
      };
    }
    if (!current.ok) {
      const videoIntact =
        pkg.direction === "shop" &&
        current.videoFactRevision === pkg.videoFactRevision &&
        !current.errors.some(
          (e) =>
            e.includes("media") ||
            e.includes("image") ||
            e.includes("rights") ||
            e.includes("product"),
        );
      return {
        packageId: pkg.packageId ?? key,
        direction: pkg.direction,
        language: pkg.language,
        status: "held-unavailable",
        videoPreserved: videoIntact,
        invalidated: videoIntact
          ? ["offer", "copy", "approval"]
          : ["scenario", "video", "copy", "approval"],
        reasons: [...current.errors],
      };
    }
    if (current.videoFactRevision !== pkg.videoFactRevision) {
      return {
        packageId: pkg.packageId ?? key,
        direction: pkg.direction,
        language: pkg.language,
        status: "refresh-scenario-and-video",
        videoPreserved: false,
        invalidated: ["scenario", "video", "copy", "approval"],
        reasons: ["source-facts-or-media-revision-changed"],
      };
    }
    if (current.offerCopyRevision !== pkg.offerCopyRevision) {
      return {
        packageId: pkg.packageId ?? key,
        direction: pkg.direction,
        language: pkg.language,
        status: "refresh-copy-only",
        videoPreserved: true,
        invalidated: ["copy", "approval"],
        reasons: ["offer-price-or-promo-changed-price-free-video-preserved"],
      };
    }
    return {
      packageId: pkg.packageId ?? key,
      direction: pkg.direction,
      language: pkg.language,
      status: "fresh",
      videoPreserved: true,
      invalidated: [],
      reasons: [],
    };
  });
}
