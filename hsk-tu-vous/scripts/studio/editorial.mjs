import fs from "node:fs";
import path from "node:path";
import { readJson, atomicJson } from "../publication-control.mjs";
import { digest } from "../ai-operations.mjs";
import {
  analyzeObservations,
  loadObservations,
} from "../feedback-analyzer.mjs";
import { productResult } from "../ai-outcomes.mjs";
import {
  evidence,
  featureReport,
  nextDraft,
  trialResult,
} from "./learning.mjs";

import {
  loadShopFactoryConfig,
  planShopProductPack,
} from "../shop-factory/plan-format-pack.mjs";
import { shopEvidence } from "./shop-results.mjs";
import { reviewBrief, sourceFor } from "./authoring.mjs";
import { optionalJson } from "../publication-control.mjs";

export function editorialPlan(root, now = new Date()) {
  const read = (name) => readJson(path.join(root, "content", name + ".json"));
  const profiles = read("languages").languages;
  const { records } = read("feedback/publications");
  const { posts } = analyzeObservations(
    loadObservations(path.join(root, "content/feedback/observations")),
    read("hook-lab").policy,
    { asOf: now },
  );
  const products = ["hsk-ai", "shop"].map((p) => productResult(root, p, now));
  const rows = evidence(posts, records, products);
  const holds = [];
  const shopDrafts = [];
  try {
    const cfg = loadShopFactoryConfig(root);
    const shop = shopEvidence(
      optionalJson(
        path.join(root, "review/.ai-control/shop-video-results.json"),
      ),
      cfg,
      now,
    );
    rows.push(
      ...shop.filter(
        (r) =>
          Date.parse(r.publishedAt) >=
          now.valueOf() -
            read("hook-lab").policy.analysisLookbackDays * 86400000,
      ),
    );
    const snapshot = optionalJson(
      path.join(root, "review/studio/catalog.json"),
    );
    if (!snapshot || !(Date.parse(snapshot.fetchedAt) <= now.valueOf()))
      throw Error("catalog required");
    const batch = planShopProductPack({
      ...snapshot,
      root,
      locales: cfg.pacing.languages,
      packSize: 24,
    });
    if (!batch.ok) throw Error("SHOP pack held");
    const openings = read("shop/notebook-openings");
    for (const item of batch.pack.items) {
      for (const [platform, channel] of Object.entries(cfg.pacing.channels)) {
        if (
          !channel.enabled ||
          !channel.verifiedAccountId ||
          item.formatId === "F23" ||
          (channel.allowedFormats &&
            !channel.allowedFormats.includes(item.formatId))
        )
          continue;
        const topic = batch.pack.productId + "-" + item.formatId;
        const route = {
          platform,
          accountId: channel.verifiedAccountId,
          topic,
          window: "lifetime",
        };
        const language = item.locale;
        const source =
          rows
            .filter(
              (r) =>
                r.type === "shop" &&
                r.language === language &&
                r.features.topic === topic &&
                r.accountId === route.accountId &&
                r.platform === platform &&
                r.window === route.window,
            )
            .sort(
              (a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt),
            )[0] ?? null;
        const [first, ...rest] = item.narration.split(/(?<=[.!?]) +/u);
        const alternate = /ErichKrause/iu.test(
          snapshot.productPayload.product.title_ru,
        )
          ? openings[language]?.[item.formatId]
          : null;
        const tryAction =
          source?.metrics.skipRatePercent > 50 &&
          Boolean(alternate) &&
          first !== alternate &&
          rest.length > 0;
        shopDrafts.push({
          direction: "shop",
          language,
          route,
          source,
          topic,
          formatId: item.formatId,
          openingCandidate: alternate ?? null,
          stages: cfg.formats.formats.find((f) => f.id === item.formatId)
            ?.stageRecipe,

          voice:
            item.voiceMode === "voiced" && language === "tg"
              ? "pending"
              : item.voiceMode,
          status: "draft-requires-product-and-scene-review",
          script: tryAction ? [alternate, ...rest] : [first, ...rest],
          original: first,
          changed: tryAction,
          offerVersion: digest(item.offerBinding),
          calendarChanged: false,
          approval: null,
          productionAuthorized: false,
          trial: {
            primary: item.primaryMetric,
            variable: "opening",
            decision: "no-automatic-winner",
          },
        });
      }
    }
  } catch (error) {
    holds.push({ direction: "shop", reason: error.message.slice(0, 100) });
  }
  const briefs = read("studio/briefs"),
    dest = read("publication-destinations").videoDestinations;
  const tests = read("experiments")
    .experiments.filter((e) => e.studio)
    .map((e) => ({
      ...e.studio,
      type: e.contentType,
      registeredAt: e.registeredAt,
      variable: e.variable === "opening-structure" ? "hook" : e.variable,
      assignments: e.assignments,
    }));
  const calendar = read("calendar");
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: calendar.timezone,
  }).format(now);
  const proposals = [];
  for (const b of briefs) {
    const dir = profiles[b.language].contentRoot;
    const voice = readJson(
      path.join(
        root,
        dir,
        (b.type === "expert" ? "expert-" : "") + "voice-profile.json",
      ),
    );
    const local = readJson(path.join(root, dir, "hook-lab.json")).policy;
    const author = reviewBrief(b, {
      siblings: briefs.filter(
        (o) => o.reference === b.reference && o.language !== b.language,
      ),
      source: sourceFor(root, b),
      calendar,
      cta: readJson(path.join(root, dir, "cta-lab.json")).offer ?? null,
      voice: voice.status,
      today,
    });
    for (const [platform, target] of Object.entries(
      dest[b.language].platforms,
    )) {
      if (!target.ownerAuthorized || !target.zernioPublishingAuthorized)
        continue;
      const route = {
        platform,
        accountId: target.verifiedAccountId,
        topic: b.reference,
        window: "lifetime",
      };
      const past = tests.filter(
        (t) =>
          t.type === b.type &&
          t.language === b.language &&
          t.platform === platform &&
          t.accountId === route.accountId &&
          t.idea === digest(b.opening),
      );
      const readouts = past.map((t) => trialResult(rows, t, local));
      const draft = nextDraft(b, rows, route, local);
      if (readouts.length) {
        draft.status = "previous-trial-review";
        draft.script = [b.control, b.body, b.close];
        draft.changed = false;
      }
      proposals.push({
        ...draft,
        route,
        readouts,
        voice: voice.status,
        topic: b.topic,
        ending: b.type === "expert" ? "no-cta" : "assemble-from-local-lab",
        author,
        calendarSlot: author.slot,
        idea: digest(b.opening),
        productionAuthorized: false,
      });
    }
  }
  return {
    sourcePosts: rows.length,
    holds,
    comparisons: featureReport(rows),
    asOf: now.toISOString(),
    products: products.map((p) => ({
      product: p.product,
      reason: p.reason ?? null,
      level: p.level ?? null,
    })),
    proposals: [...proposals, ...shopDrafts],
  };
}
export function saveProposals(root, now = new Date()) {
  const plan = editorialPlan(root, now);
  const dir = path.join(root, "review/studio/editorial");
  for (const p of plan.proposals) {
    const file = path.join(dir, digest(p) + ".json");
    if (!fs.existsSync(file)) atomicJson(file, p);
  }
  atomicJson(path.join(dir, "latest.json"), plan);
  return plan;
}
