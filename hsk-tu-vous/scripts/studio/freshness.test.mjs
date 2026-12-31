import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  bindHskAiSource,
  bindShopSource,
  bindExpertSource,
  evaluateFreshnessImpact,
} from "./freshness.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const NOW = Date.parse("2026-12-28T16:15:00Z");

// Exact live hskai-shop_mcp snapshot observed 2026-12-28T16:14Z (read-only).
function liveShopProduct() {
  return {
    product: {
      id: "prd_Z0VM7T8nvJS7GmyEc8qPBg",
      slug: "erichkrause-large-square-notebooks-10",
      status: "PUBLISHED",
      revision: 3,
      skus: [
        {
          id: "sku_1HHe51ItPKzN0sLpJbBdkg",
          variant_key: "pack=10",
          pack_qty: 10,
          status: "ACTIVE",
          offers: [
            {
              id: "ofr_E_BYknGr-LkdLeB8nO_cvA",
              channel: "laklak",
              status: "PUBLISHED",
              price_tjs_minor: 3000,
              availability_state: "in_stock",
              available_qty: 49,
              fresh: true,
              observed_at: "2026-12-28T07:13:07.134Z",
              expires_at: "2026-12-31T07:13:07.134Z",
              destination_ref: "https://laklak.tj/ru/products/78901",
              revision: 3,
            },
          ],
        },
      ],
    },
  };
}

function liveShopMedia() {
  return {
    media: [
      {
        id: "med_eA-SNIKMfz1X5CCtyHau4Q",
        sku_id: "sku_1HHe51ItPKzN0sLpJbBdkg",
        webp_sha256:
          "17939a62f6c4e6fe48b9ebd8f09fd09a12826a372b6c3dc4e4a01519ccfbf369",
        rights_state: "VERIFIED_SUPPLIER_LICENSE",
        accuracy_state: "APPROVED",
        status: "APPROVED",
        public_renderable: true,
      },
    ],
  };
}

test("SHOP archive selects the offer valid at observation and excludes the exact expiry", () => {
  const productPayload = liveShopProduct();
  const offer = productPayload.product.skus[0].offers[0];
  const start = Date.parse(offer.observed_at);
  const end = Date.parse(offer.expires_at);
  const bind = (now) =>
    bindShopSource({ productPayload, mediaPayload: liveShopMedia(), now });
  assert.equal(bind(start - 1).ok, false);
  assert.equal(bind(start).ok, true);
  assert.equal(bind(end - 1).ok, true);
  assert.equal(bind(end).ok, false);
  assert.equal(bind(NaN).ok, false);
});

test("Task 2.1: SHOP price-only change preserves price-free video and invalidates only copy/approval, while leaving HSK AI and Expert untouched", () => {
  const shopV1 = bindShopSource({
    productPayload: liveShopProduct(),
    mediaPayload: liveShopMedia(),
    now: NOW,
  });
  assert.equal(shopV1.ok, true, JSON.stringify(shopV1.errors));

  const hskV1 = bindHskAiSource(ROOT, {
    id: "dictionary-search-menu-20261210",
    contentType: "advertisement",
    language: "ru",
    featureCatalog: {
      dictionary: { released: true, withdrawn: false, revision: "v1.7.36" },
    },
    evidence: [
      {
        id: "ev-dict-uz",
        kind: "real-capture",
        sourcePath: "public/promo-captures/uz/hsk-dictionary-20261213.png",
        releaseRevision: "v1.7.36",
        checkedAt: "2026-12-28T00:00:00Z",
      },
    ],
    claims: [
      {
        id: "c-dict",
        featureId: "dictionary",
        featureRevision: "v1.7.36",
        text: "Поиск по иероглифу и пиньиню в HSK AI",
        evidenceIds: ["ev-dict-uz"],
      },
    ],
    now: NOW,
  });
  assert.equal(hskV1.ok, true, JSON.stringify(hskV1.errors));

  const expertV1 = bindExpertSource(ROOT, {
    id: "expert-active-vocabulary",
    language: "ru",
    episode: {
      scenes: [
        { id: "s1", kind: "body", narration: "Проверяй слово в живой фразе." },
      ],
      learningFactSources: [
        {
          title: "HSK active recall notes",
          url: "https://hskai.app/download",
          checkedAt: "2026-12-28",
          supports: ["active-recall"],
        },
      ],
    },
    now: NOW,
  });
  assert.equal(expertV1.ok, true, JSON.stringify(expertV1.errors));

  const packages = [
    {
      packageId: "shop-ru-F07",
      bindingKey: "shop:prd_Z0VM7T8nvJS7GmyEc8qPBg",
      direction: "shop",
      language: "ru",
      videoFactRevision: shopV1.videoFactRevision,
      offerCopyRevision: shopV1.offerCopyRevision,
    },
    {
      packageId: "hsk-ad-ru",
      bindingKey: "hsk-ai:dictionary-search-menu-20261210",
      direction: "hsk-ai",
      language: "ru",
      videoFactRevision: hskV1.videoFactRevision,
      offerCopyRevision: hskV1.offerCopyRevision,
    },
    {
      packageId: "expert-ru",
      bindingKey: "professional:expert-active-vocabulary",
      direction: "professional",
      language: "ru",
      videoFactRevision: expertV1.videoFactRevision,
      offerCopyRevision: expertV1.offerCopyRevision,
    },
  ];

  // Price-only change in SHOP (30.00 TJS -> 32.00 TJS, offer rev 3 -> 4)
  const priceChangedProduct = liveShopProduct();
  priceChangedProduct.product.skus[0].offers[0].price_tjs_minor = 3200;
  priceChangedProduct.product.skus[0].offers[0].revision = 4;
  const shopPriceOnly = bindShopSource({
    productPayload: priceChangedProduct,
    mediaPayload: liveShopMedia(),
    now: NOW,
  });
  assert.equal(shopPriceOnly.ok, true);
  assert.equal(shopPriceOnly.videoFactRevision, shopV1.videoFactRevision);
  assert.notEqual(shopPriceOnly.offerCopyRevision, shopV1.offerCopyRevision);

  const impact = evaluateFreshnessImpact(packages, {
    "shop:prd_Z0VM7T8nvJS7GmyEc8qPBg": shopPriceOnly,
    "hsk-ai:dictionary-search-menu-20261210": hskV1,
    "professional:expert-active-vocabulary": expertV1,
  });
  assert.equal(impact[0].status, "refresh-copy-only");
  assert.equal(impact[0].videoPreserved, true);
  assert.deepEqual(impact[0].invalidated, ["copy", "approval"]);
  assert.equal(impact[1].status, "fresh");
  assert.equal(impact[2].status, "fresh");
});

test("Task 2.1: stockout, expired promo, revoked media rights, withdrawn HSK AI feature, and unsupported claims fail closed", () => {
  // 1. SHOP stockout holds offer/copy while price-free video stays intact
  const baseShop = bindShopSource({
    productPayload: liveShopProduct(),
    mediaPayload: liveShopMedia(),
    now: NOW,
  });
  const stockoutProd = liveShopProduct();
  stockoutProd.product.skus[0].offers[0].available_qty = 0;
  const stockout = bindShopSource({
    productPayload: stockoutProd,
    mediaPayload: liveShopMedia(),
    now: NOW,
  });
  assert.equal(stockout.ok, false);
  const stockImpact = evaluateFreshnessImpact(
    [
      {
        packageId: "shop-ru-F07",
        bindingKey: "shop:prd_Z0VM7T8nvJS7GmyEc8qPBg",
        direction: "shop",
        language: "ru",
        videoFactRevision: baseShop.videoFactRevision,
        offerCopyRevision: baseShop.offerCopyRevision,
      },
    ],
    { "shop:prd_Z0VM7T8nvJS7GmyEc8qPBg": stockout },
  );
  assert.equal(stockImpact[0].status, "held-unavailable");

  // 2. Expired promo fails closed
  const expiredPromo = bindShopSource({
    productPayload: liveShopProduct(),
    mediaPayload: liveShopMedia(),
    promo: {
      id: "winter-10",
      verified: true,
      discountMinor: 300,
      expiresAt: "2026-12-27T00:00:00Z",
    },
    now: NOW,
  });
  assert.equal(expiredPromo.ok, false);
  assert.ok(expiredPromo.errors.includes("promo-expired-or-unverified"));

  // 3. Revoked media rights invalidates video as well
  const revokedMedia = liveShopMedia();
  revokedMedia.media[0].rights_state = "REVOKED";
  const revoked = bindShopSource({
    productPayload: liveShopProduct(),
    mediaPayload: revokedMedia,
    now: NOW,
  });
  assert.equal(revoked.ok, false);
  const revokedImpact = evaluateFreshnessImpact(
    [
      {
        packageId: "shop-ru-F07",
        bindingKey: "shop:prd_Z0VM7T8nvJS7GmyEc8qPBg",
        direction: "shop",
        language: "ru",
        videoFactRevision: baseShop.videoFactRevision,
        offerCopyRevision: baseShop.offerCopyRevision,
      },
    ],
    { "shop:prd_Z0VM7T8nvJS7GmyEc8qPBg": revoked },
  );
  assert.equal(revokedImpact[0].videoPreserved, false);

  // 4. Withdrawn HSK AI feature & unsupported claim fail closed
  const withdrawnHsk = bindHskAiSource(ROOT, {
    id: "ad-feature",
    contentType: "advertisement",
    language: "ru",
    featureCatalog: {
      voice: { released: true, withdrawn: true, revision: "v1.8" },
    },
    evidence: [{ id: "ev1", kind: "release-note", releaseRevision: "v1.8" }],
    claims: [
      {
        id: "c1",
        featureId: "voice",
        text: "Withdrawn feature",
        evidenceIds: ["ev1"],
      },
      { id: "c2", text: "Unverified promise", evidenceIds: ["missing-ev"] },
    ],
    now: NOW,
  });
  assert.equal(withdrawnHsk.ok, false);
  assert.ok(
    withdrawnHsk.errors.includes("feature-withdrawn-or-unreleased:voice"),
  );
  assert.ok(withdrawnHsk.errors.includes("unsupported-claim:c2"));

  // 5. Expert with CTA or missing fact source fails closed
  const badExpert = bindExpertSource(ROOT, {
    id: "expert-test",
    language: "ru",
    episode: {
      cta: { text: "Buy now" },
      scenes: [{ id: "s1", kind: "cta", narration: "Buy" }],
      learningFactSources: [],
    },
    now: NOW,
  });
  assert.equal(badExpert.ok, false);
  assert.ok(badExpert.errors.includes("expert-cta-forbidden"));
  assert.ok(badExpert.errors.includes("expert-missing-fact-sources"));

  // 6. Live China-channel in_stock offer with available_qty: null passes and resolves product page URL; available_qty: 0 still fails closed
  const chinaOffer = liveShopProduct();
  chinaOffer.product.skus[0].offers[0].channel = "china";
  chinaOffer.product.skus[0].offers[0].available_qty = null;
  chinaOffer.product.skus[0].offers[0].destination_ref = null;
  const chinaBound = bindShopSource({
    productPayload: chinaOffer,
    mediaPayload: liveShopMedia(),
    now: NOW,
  });
  assert.equal(chinaBound.ok, true);
  assert.equal(
    chinaBound.offerBinding.destination,
    "https://shop.hskai.app/p/erichkrause-large-square-notebooks-10",
  );
  chinaOffer.product.skus[0].offers[0].available_qty = 0;
  assert.equal(
    bindShopSource({
      productPayload: chinaOffer,
      mediaPayload: liveShopMedia(),
      now: NOW,
    }).ok,
    false,
  );
});
