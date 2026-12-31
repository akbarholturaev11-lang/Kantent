import assert from "node:assert/strict";
import test from "node:test";
import {
  inspectAdvertisedPrice,
  validateProductEligibility,
  validateS1204gVideo,
  validateShopFormatItem,
} from "./shop-qa-gates.mjs";
import {
  loadShopFactoryConfig,
  planShopProductPack,
} from "./plan-format-pack.mjs";
import { evaluateJitPrePublish } from "./jit-publish-guard.mjs";

const LIVE_PRODUCT_FIXTURE = {
  product: {
    id: "prd_Z0VM7T8nvJS7GmyEc8qPBg",
    slug: "erichkrause-large-square-notebooks-10",
    title_tj: "Дафтарҳои ErichKrause бо катаки калон, 12 варақ, 10 дона",
    title_ru: "Тетради ErichKrause в крупную клетку, 12 листов, 10 шт.",
    description_tj:
      "Маҷмуаи 10 дафтари А5, ҳар кадом 12 варақ, бо катаки калон. Коғази сафеди офсетии 60 г/м².",
    description_ru:
      "Набор из 10 тетрадей А5 по 12 листов в крупную клетку. Белая офсетная бумага 60 г/м².",
    scope: "educational",
    status: "PUBLISHED",
    categories: ["writing"],
    tags: ["characters", "дафтар", "иероглифы", "тетрадь"],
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
            observed_at: new Date(Date.now() - 60000).toISOString(),
            expires_at: new Date(Date.now() + 60000).toISOString(),
            destination_ref: "https://laklak.tj/ru/products/78901",
            revision: 3,
          },
        ],
      },
    ],
  },
};

const LIVE_MEDIA_FIXTURE = {
  media: [
    {
      id: "med_eA-SNIKMfz1X5CCtyHau4Q",
      sku_id: "sku_1HHe51ItPKzN0sLpJbBdkg",
      webp_sha256: "f".repeat(64),
      rights_state: "VERIFIED_SUPPLIER_LICENSE",
      accuracy_state: "APPROVED",
      status: "APPROVED",
      public_renderable: true,
      webp_width: 1080,
      webp_height: 1080,
    },
  ],
};

test("formats-24.json defines exactly 24 unique price-free formats (12 core + 12 extended) across 4 layers", () => {
  const { formats } = loadShopFactoryConfig();
  assert.equal(formats.formats.length, 24);
  assert.equal(formats.policy.bakedPriceAllowed, false);
  const core = formats.formats.filter((f) => f.tier === "core-12");
  const ext = formats.formats.filter((f) => f.tier === "extended-24");
  assert.equal(core.length, 12);
  assert.equal(ext.length, 12);
  const ids = new Set(formats.formats.map((f) => f.id));
  assert.equal(ids.size, 24);
});

test("planShopProductPack plans 12-format Core (24 TJ+RU videos) and 24-format Full (48 TJ+RU videos) with ZERO baked price", () => {
  const corePlan = planShopProductPack({
    productPayload: LIVE_PRODUCT_FIXTURE,
    mediaPayload: LIVE_MEDIA_FIXTURE,
    productImagePublicPath: "shop-pilot/erichkrause-notebooks.webp",
    packSize: 12,
    locales: ["tg", "ru"],
  });
  assert.equal(corePlan.ok, true, JSON.stringify(corePlan.itemErrors));
  assert.equal(corePlan.pack.totalVideos, 24);
  assert.equal(corePlan.diversity.ok, true);
  assert.ok(
    corePlan.pack.items.every((it) => it.qa.bakedPriceCheck === "none"),
  );

  const fullPlan = planShopProductPack({
    productPayload: LIVE_PRODUCT_FIXTURE,
    mediaPayload: LIVE_MEDIA_FIXTURE,
    productImagePublicPath: "shop-pilot/erichkrause-notebooks.webp",
    packSize: 24,
    locales: ["tg", "ru"],
  });
  assert.equal(fullPlan.ok, true, JSON.stringify(fullPlan.itemErrors));
  assert.equal(fullPlan.pack.totalVideos, 48);
  const f23 = fullPlan.pack.items.find((it) => it.formatId === "F23");
  assert.equal(f23.retention, "pinned");
});

test("QA gate blocks baked price inside video narration/frames and detects caption price drift", () => {
  assert.deepEqual(inspectAdvertisedPrice("Актуальная цена 30 сомони"), {
    kind: "fixed",
    minor: 3000,
  });
  assert.deepEqual(inspectAdvertisedPrice("10 тетрадей А5 в крупную клетку"), {
    kind: "none",
  });

  const plan = planShopProductPack({
    productPayload: LIVE_PRODUCT_FIXTURE,
    mediaPayload: LIVE_MEDIA_FIXTURE,
    packSize: 12,
    locales: ["ru"],
  });
  const sample = structuredClone(plan.pack.items[0]);
  sample.narration = "Всего 30 сомони за набор тетрадей!";
  const qaBaked = validateShopFormatItem(sample, { offerPriceTjsMinor: 3000 });
  assert.equal(qaBaked.ok, false);
  assert.ok(
    qaBaked.errors.some((e) => e.startsWith("baked-price-forbidden-in-video")),
  );

  const drifted = structuredClone(plan.pack.items[0]);
  drifted.postCaption = "Актуальная цена: 35 сомони";
  const qaDrift = validateShopFormatItem(drifted, { offerPriceTjsMinor: 3000 });
  assert.equal(qaDrift.ok, false);
  assert.ok(qaDrift.errors.some((e) => e.startsWith("caption-price-drift")));
});

test("JIT pre-publish guard blocks disconnected Instagram, stockout, price drift, and builds SS_PERFORMANCE Trial Reels when healthy", () => {
  const plan = planShopProductPack({
    productPayload: LIVE_PRODUCT_FIXTURE,
    mediaPayload: LIVE_MEDIA_FIXTURE,
    packSize: 12,
    locales: ["ru"],
  });
  const item = plan.pack.items[0];
  const igSlot = plan.pack.scheduleSlots.find(
    (s) => s.itemId === item.itemId && s.platform === "instagram",
  );
  assert.ok(igSlot);
  assert.equal(igSlot.publishMode, "trial-reel");
  assert.equal(igSlot.trialGraduationStrategy, "SS_PERFORMANCE");

  // 1. Disconnected IG (matches real 2026-12-28 state!) -> HELD
  const disconnected = evaluateJitPrePublish({
    marketingPaused: false,
    slot: igSlot,
    item,
    liveProductPayload: LIVE_PRODUCT_FIXTURE,
    liveMediaPayload: LIVE_MEDIA_FIXTURE,
    liveZernioAccount: {
      platform: "instagram",
      id: "6b1ae4eeacff7e6ba1208662",
      username: "hskai.shop",
      status: "disconnected",
      isActive: false,
      needsReconnection: true,
    },
    pilotApprovedByOwner: true,
    isFirstPilot: true,
  });
  assert.equal(disconnected.ok, false);
  assert.equal(disconnected.jitStatus, "held-account-disconnected");

  // 2. First pilot without owner approval -> HELD
  const unapproved = evaluateJitPrePublish({
    marketingPaused: false,
    slot: igSlot,
    item,
    liveProductPayload: LIVE_PRODUCT_FIXTURE,
    liveMediaPayload: LIVE_MEDIA_FIXTURE,
    liveZernioAccount: {
      platform: "instagram",
      id: "6b1ae4eeacff7e6ba1208662",
      username: "hskai.shop",
      status: "connected",
      isActive: true,
      needsReconnection: false,
    },
    pilotApprovedByOwner: false,
    isFirstPilot: true,
  });
  assert.equal(unapproved.ok, false);
  assert.equal(unapproved.jitStatus, "held-approval");

  // 3. Connected IG + approved pilot + fresh stock -> PASS with SS_PERFORMANCE Trial Reels payload!
  const trackedUrl = "https://shop.example.test/track/test-123";
  item.postCaption = item.postCaption.replace(
    item.offerBinding.destination,
    trackedUrl,
  );
  const healthy = {
    marketingPaused: false,
    linkReadback: {
      creativeKey: item.creativeKey,
      publicLinkId: "test-123",
      active: true,
      status: 200,
      productId: item.offerBinding.productId,
      checkedAt: new Date().toISOString(),
      destination: item.offerBinding.destination,
      trackedUrl,
    },
    slot: igSlot,
    item,
    liveProductPayload: LIVE_PRODUCT_FIXTURE,
    liveMediaPayload: LIVE_MEDIA_FIXTURE,
    liveZernioAccount: {
      platform: "instagram",
      id: "6b1ae4eeacff7e6ba1208662",
      username: "hskai.shop",
      status: "connected",
      isActive: true,
      needsReconnection: false,
    },
    pilotApprovedByOwner: true,
    isFirstPilot: true,
  };
  const ready = evaluateJitPrePublish(healthy);
  assert.equal(ready.ok, true, JSON.stringify(ready.blockers));
  assert.equal(ready.dispatchAuthorized, false);
  const drift = structuredClone(LIVE_PRODUCT_FIXTURE);
  drift.product.skus[0].offers[0].revision++;
  const empty = structuredClone(LIVE_PRODUCT_FIXTURE);
  empty.product.skus[0].offers[0].available_qty = 0;
  const revoked = structuredClone(LIVE_MEDIA_FIXTURE);
  revoked.media[0].rights_state = "REVOKED";
  for (const change of [
    { marketingPaused: undefined },
    { pilotApprovedByOwner: false, isFirstPilot: false },
    { liveProductPayload: drift },
    { liveProductPayload: empty },
    { liveMediaPayload: revoked },
    { item: { ...item, postCaption: item.postCaption + "?other=sku" } },
    { liveZernioAccount: { ...healthy.liveZernioAccount, id: "wrong" } },
    {
      linkReadback: {
        ...healthy.linkReadback,
        checkedAt: new Date(Date.now() - 90000).toISOString(),
      },
    },
    { linkReadback: { ...healthy.linkReadback, active: false } },
  ])
    assert.equal(
      evaluateJitPrePublish({ ...healthy, ...change }).payload,
      null,
    );
  assert.equal(
    ready.payload.body.platforms[0].platformOptions.trialParams
      .graduationStrategy,
    "SS_PERFORMANCE",
  );
});

test("validateS1204gVideo enforces 5-120s, <=20MB, faststart, and recognized learning tags", () => {
  const ok = validateS1204gVideo({
    durationSec: 22,
    bytes: 4_500_000,
    learningTags: ["writing", "characters"],
    faststart: true,
  });
  assert.equal(ok.ok, true);
  const bad = validateS1204gVideo({
    durationSec: 140,
    bytes: 25_000_000,
    learningTags: ["random"],
    faststart: false,
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length, 4);
  const badProd = validateProductEligibility(
    { product: { id: "p1", slug: "s", status: "DRAFT" } },
    { media: [] },
  );
  assert.equal(badProd.ok, false);
});

test("Tajik pilots use the recorded words and reject another script, voice or audio", async () => {
  const { validatePuckTake } = await import("../studio/source.mjs");
  const { timeShopScenes } = await import("./render-shop-pilot.mjs");
  const { pack } = planShopProductPack({
    productPayload: LIVE_PRODUCT_FIXTURE,
    mediaPayload: LIVE_MEDIA_FIXTURE,
    productImagePublicPath: "shop-pilot/erichkrause-notebooks.webp",
    packSize: 12,
    locales: ["ru", "tg"],
  });
  for (const id of ["F01", "F07", "F19"]) {
    const item = pack.items.find((i) => i.locale === "tg" && i.formatId === id);
    // Synthetic timing fixture only. No provider, recording or exported media.
    const words = item.narration.split(/\s+/u).map((text, i) => ({
      text,
      start: i / 4,
      end: i / 4 + 0.22,
      source: "whisper-dtw-tg",
    }));
    const audio = "a".repeat(64),
      duration = words.length * 250;
    const proof = {
      words,
      voiceName: "Puck",
      ttsModel: "gemini-3.8-flash-tts",
      sttCostUsd: 0,
      sttProvider: "whisper-local-dtw",
      anchoredRatio: 1,
      anchoredCount: words.length,
      totalWords: words.length,
      audioSha256: audio,
    };
    const take = validatePuckTake(item, proof, audio, duration);
    const { liveEvents, durationInFrames } = timeShopScenes(
      item.liveEvents,
      take,
    );
    const events = liveEvents.scenes[0].events;
    assert.equal(liveEvents.audioSha256, audio);
    assert.equal(events.at(-1).to, durationInFrames);
    assert.equal(
      events
        .flatMap((e) => e.caption)
        .map((w) => w.text)
        .join(" "),
      item.narration,
    );
    assert.equal(item.liveEvents.audioSha256, null);
    for (const [i, e] of events.entries()) {
      assert.equal(e.caption[0].frame, e.from);
      if (i) assert.equal(events[i - 1].to, e.from);
    }
    assert.throws(
      () =>
        validatePuckTake(
          { ...item, narration: "Дигар матн" },
          proof,
          audio,
          duration,
        ),
      /transcript/,
    );
    for (const change of [
      { voiceName: "another" },
      { anchoredCount: 0 },
      { audioSha256: "f".repeat(64) },
      { sttCostUsd: 1 },
    ]) {
      assert.throws(() =>
        validatePuckTake(item, { ...proof, ...change }, audio, duration),
      );
    }
  }
});

test("a published product with a withdrawn offer cannot enter the next SHOP plan", () => {
  const productPayload = structuredClone(LIVE_PRODUCT_FIXTURE);
  productPayload.product.skus[0].offers[0].status = "UNPUBLISHED";
  const result = validateProductEligibility(productPayload, LIVE_MEDIA_FIXTURE);
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("no-fresh-published-eligible-offer"));
});

test("live eligibility rejects expired offers even if the payload suggests an earlier clock", () => {
  const snapshot = structuredClone(LIVE_PRODUCT_FIXTURE);
  const offer = snapshot.product.skus[0].offers[0];
  snapshot.now = Date.now() - 30000;
  offer.observed_at = new Date(snapshot.now - 1000).toISOString();
  offer.expires_at = new Date(snapshot.now + 1000).toISOString();
  const result = validateProductEligibility(snapshot, LIVE_MEDIA_FIXTURE);
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("no-fresh-published-eligible-offer"));
});

test("china-channel in_stock offers with null qty and null destination_ref resolve product URL in binding, caption, and JIT guard", () => {
  const chinaProduct = structuredClone(LIVE_PRODUCT_FIXTURE);
  const offer = chinaProduct.product.skus[0].offers[0];
  offer.channel = "china";
  offer.available_qty = null;
  offer.destination_ref = null;

  const expectedUrl = `https://shop.hskai.app/p/${chinaProduct.product.slug}`;
  const planned = planShopProductPack({
    productPayload: chinaProduct,
    mediaPayload: LIVE_MEDIA_FIXTURE,
    locales: ["ru"],
    packSize: 24,
  });
  assert.equal(planned.ok, true, JSON.stringify(planned.errors));

  const ctaItem = planned.pack.items.find((i) => i.ctaMode !== "no-cta");
  assert.ok(ctaItem, "expected a CTA item in planned China-channel pack");
  assert.equal(ctaItem.offerBinding.destination, expectedUrl);
  assert.ok(
    ctaItem.postCaption.includes(expectedUrl),
    `caption must include resolved shop URL, got: ${ctaItem.postCaption}`,
  );
  assert.equal(ctaItem.postCaption.includes("null"), false);

  const trackedUrl = "https://shop.hskai.app/go/china-pilot-1";
  const slot = planned.pack.scheduleSlots.find(
    (s) => s.itemId === ctaItem.itemId && s.platform === "instagram",
  );
  assert.ok(slot, "expected an IG slot for the CTA item");
  const jit = evaluateJitPrePublish({
    marketingPaused: false,
    slot,
    item: {
      ...ctaItem,
      postCaption: ctaItem.postCaption.replace(expectedUrl, trackedUrl),
    },
    liveProductPayload: chinaProduct,
    liveMediaPayload: LIVE_MEDIA_FIXTURE,
    liveZernioAccount: {
      platform: "instagram",
      id: "6b1ae4eeacff7e6ba1208662",
      username: "hskai.shop",
      status: "connected",
      isActive: true,
      needsReconnection: false,
    },
    linkReadback: {
      creativeKey: ctaItem.creativeKey,
      publicLinkId: "china-pilot-1",
      active: true,
      status: 200,
      productId: ctaItem.offerBinding.productId,
      checkedAt: new Date().toISOString(),
      destination: expectedUrl,
      trackedUrl,
    },
    pilotApprovedByOwner: true,
    isFirstPilot: true,
  });
  assert.equal(jit.ok, true, JSON.stringify(jit.blockers));
});
