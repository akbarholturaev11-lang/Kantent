import { latestCoverage, incompleteAccounts } from "./coverage.mjs";
import {
  channelAdvice,
  readScenarioPolicy,
  readEvidence,
  readWeeks,
} from "./scenario.mjs";
import { control } from "./platform-adaptation.mjs";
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
  fixedWindowAdvice,
  trialResult,
} from "./learning.mjs";

import {
  loadShopFactoryConfig,
  planShopProductPack,
} from "../shop-factory/plan-format-pack.mjs";
import { shopEvidence } from "./shop-results.mjs";
import {
  campaignEnding,
  campaignSource,
  calendarProposal,
  shopCampaign,
} from "./campaign.mjs";
import { bindShopSource } from "./freshness.mjs";
import { reviewBrief, calendarSlot } from "./authoring.mjs";
import { optionalJson } from "../publication-control.mjs";

export function editorialPlan(root, now = new Date(), channels) {
  const read = (name) => readJson(path.join(root, "content", name + ".json"));
  const tests = read("experiments")
    .experiments.filter((e) => e.studio)
    .map((e) => ({
      ...e.studio,
      status: e.status,
      type: e.contentType,
      registeredAt: e.registeredAt,
      variable: e.variable === "opening-structure" ? "hook" : e.variable,
      assignments: e.assignments,
    }));
  const scenario = readScenarioPolicy(root);
  channels ??= channelAdvice(
    readEvidence(root, { asOf: now }).scripts,
    scenario,
    readWeeks(root, scenario),
    now.toISOString().slice(0, 10),
  );
  const goals = read("creative-formats");
  const prior = (route, type, language, opening) =>
    tests.filter(
      (t) =>
        t.type === type &&
        t.language === language &&
        t.platform === route.platform &&
        t.accountId === route.accountId &&
        t.idea === digest(opening),
    );
  const profiles = read("languages").languages;
  const { records } = read("feedback/publications");
  const { posts } = analyzeObservations(
    loadObservations(path.join(root, "content/feedback/observations")),
    read("hook-lab").policy,
    { asOf: now },
  );
  const products = ["hsk-ai", "shop"].map((p) => productResult(root, p, now));
  const rows = evidence(posts, records, products);
  const incomplete = incompleteAccounts(latestCoverage(root, now), now);
  for (const row of rows)
    if (incomplete.has(row.accountId)) row.incomplete = true;
  const reviews = optionalJson(
    path.join(root, "review/studio/editorial/author-reviews.json"),
  );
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
    const binding = bindShopSource({ ...snapshot, root, now: +now });
    if (!binding.ok)
      throw Error(
        binding.errors.includes("no-fresh-published-eligible-offer")
          ? "no-fresh-published-eligible-offer"
          : binding.errors.join(", "),
      );
    const batch = planShopProductPack({
      ...snapshot,
      root,
      locales: cfg.pacing.languages,
      packSize: 24,
    });
    if (!batch.ok)
      throw Error(
        batch.errors?.includes("no-fresh-published-eligible-offer")
          ? "no-fresh-published-eligible-offer"
          : "SHOP pack held",
      );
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
        const language = item.locale;
        const local = readJson(
          path.join(root, profiles[language].contentRoot, "hook-lab.json"),
        ).policy;
        const route = {
          platform,
          accountId: channel.verifiedAccountId,
          topic,
          window: local.primaryDecisionWindow,
          primary: item.primaryMetric,
        };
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
        const matchingPrior = alternate
          ? prior(route, "shop", language, alternate)
          : [];
        const readouts = matchingPrior.map((t) => trialResult(rows, t, local));
        const hasPriorSuppression = matchingPrior.some(
          (t, i) => t.status !== "active" || readouts[i]?.decision !== "hold",
        );
        const adaptation = hasPriorSuppression
          ? control("previous-trial-review")
          : fixedWindowAdvice(
              rows,
              { ...route, language, type: "shop", direction: "shop" },
              local,
              scenario,
            );
        const tryAction =
          adaptation.action === "propose-trial" &&
          adaptation.variable === "opening" &&
          Boolean(alternate) &&
          first !== alternate &&
          rest.length > 0;
        const draft = {
          direction: "shop",
          type: "shop",
          language,
          route,
          source,
          topic,
          formatId: item.formatId,
          adaptation,
          readouts,
          openingCandidate: alternate ?? null,
          stages: cfg.formats.formats.find((f) => f.id === item.formatId)
            ?.stageRecipe,

          voice:
            item.voiceMode === "voiced" && language === "tg"
              ? (cfg.pacing.voiceProfiles?.tg?.status ?? "pending")
              : item.voiceMode,
          status: "draft-requires-product-and-scene-review",
          script: tryAction ? [alternate, ...rest] : [first, ...rest],
          original: first,
          changed: tryAction,
          offerVersion: binding.sourceRevision,
          calendarChanged: false,
          approval: null,
          productionAuthorized: false,
          trial: {
            primary: item.primaryMetric,
            variable: adaptation.variable,
            decision: "no-automatic-winner",
          },
        };
        shopDrafts.push({
          ...draft,
          ...shopCampaign(
            draft,
            item,
            batch.pack,
            snapshot.productPayload.product,
            reviews,
            now,
          ),
        });
      }
    }
  } catch (error) {
    shopDrafts.length = 0;
    holds.push({ direction: "shop", reason: error.message.slice(0, 100) });
  }
  const briefs = read("studio/briefs"),
    dest = read("publication-destinations").videoDestinations;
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
    const source = campaignSource(root, dir, b, now);
    const lab = readJson(path.join(root, dir, "cta-lab.json"));
    const goal =
      b.type === "expert"
        ? goals.expertPolicy
        : goals.contentGoals.byContentType[b.type];
    const slot = calendarSlot(calendar, b.reference);
    for (const [platform, target] of Object.entries(
      dest[b.language].platforms,
    )) {
      if (!target.ownerAuthorized || !target.zernioPublishingAuthorized)
        continue;
      const route = {
        platform,
        accountId: target.verifiedAccountId,
        topic: b.reference,
        window: local.primaryDecisionWindow,
        primary: goal.primaryMetric,
      };
      const past = prior(route, b.type, b.language, b.opening);
      const readouts = past.map((t) => trialResult(rows, t, local));
      const hasPriorSuppression = past.some(
        (t, i) => t.status !== "active" || readouts[i]?.decision !== "hold",
      );
      const channel = channels.find(
        (c) =>
          c.language === b.language &&
          c.platform === platform &&
          c.accountId === route.accountId,
      );
      const advice = hasPriorSuppression
        ? control("previous-trial-review")
        : b.type === "lesson"
          ? (channel?.adaptations?.lesson ?? control("no-channel-evidence"))
          : undefined;
      const draft = nextDraft(b, rows, route, local, advice);
      if (hasPriorSuppression) {
        draft.status = "previous-trial-review";
        draft.script = [b.control, b.body, b.close];
        draft.changed = false;
      }
      const ending = campaignEnding(lab, b.type, slot?.date, platform);
      const author = reviewBrief(b, {
        siblings: briefs.filter(
          (o) => o.reference === b.reference && o.language !== b.language,
        ),
        source: source.episode,
        sourceErrors: source.errors,
        calendar,
        cta: ending,
        voice: voice.status,
        today,
        selectedOpening: draft.script[0],
      });
      const proposal = {
        ...draft,
        type: b.type,
        route,
        readouts,
        voice: voice.status,
        topic: b.topic,
        ending:
          ending?.mode === "comment"
            ? "assemble-from-local-lab"
            : (ending?.mode ?? "held"),
        author,
        calendarSlot: author.slot,
        idea: digest(b.opening),
        openingCandidate: b.opening,
        productionAuthorized: false,
      };
      proposal.campaign = calendarProposal(
        proposal,
        {
          goal: goal.goal,
          audience: b.audience,
          sharedVersion: source.sharedVersion,
          sourceRevision: source.sourceRevision,
          ending,
        },
        reviews,
        now,
      );
      proposals.push(proposal);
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
