// Read-only import of authenticated SHOP material and analytics readbacks.
// SHOP receipts stay outside the HSK publication ledger and cannot grant dispatch.
import { normalizeUsername } from "../content-attribution.mjs";
import { validateObservation, deriveMetrics } from "../feedback-analyzer.mjs";
import { outcome } from "../ai-outcomes.mjs";
import { digest } from "../ai-operations.mjs";
import { evidence } from "./learning.mjs";

export function shopEvidence(data, config, now) {
  if (!data) return [];
  const { pacing, formats } = config;
  const posts = [],
    records = [],
    products = [],
    ids = new Set();
  const validHash = (v) => /^[a-f0-9]{64}$/.test(v ?? "");
  if (data.schemaVersion !== 1 || !Array.isArray(data.publications))
    throw Error("SHOP readback required");
  for (const { receipt: r, observation: o, aggregate } of data.publications) {
    const channel = pacing.channels[r.platform];
    const key = digest([r.platform, r.accountId, r.platformPostId, o.window]);
    const format = formats.formats.find((f) => f.id === r.formatId);
    if (
      !format ||
      !["instagram", "telegram"].includes(r.platform) ||
      !channel?.enabled ||
      channel.verifiedAccountId !== r.accountId ||
      (channel.allowedFormats && !channel.allowedFormats.includes(format.id)) ||
      normalizeUsername(channel.handle) !==
        normalizeUsername(r.accountUsername) ||
      !pacing.languages.includes(r.content.language) ||
      r.content.type !== "shop" ||
      r.content.id !== r.productId + "-" + r.formatId ||
      !r.productId ||
      !r.creativeKey ||
      !validHash(r.content.sourceHash) ||
      !validHash(r.videoSha256) ||
      r.videoSha256 !== r.approvedVideoSha256 ||
      r.status !== "published" ||
      r.source?.provider !== "Zernio" ||
      !r.source.endpoint ||
      !(
        Date.parse(r.approvedAt) <= Date.parse(r.publishedAt) &&
        Date.parse(r.publishedAt) <= Date.parse(r.verifiedAt) &&
        Date.parse(r.verifiedAt) <= now.valueOf()
      ) ||
      r.publishedAt !== o.publishedAt ||
      r.accountId !== o.accountId ||
      r.platformPostId !== o.platformPostId ||
      r.platform !== o.platform ||
      r.accountUsername !== o.accountUsername ||
      o.content != null ||
      o.creativeKey !== r.creativeKey ||
      Date.parse(o.observedAt) > now.valueOf() ||
      ids.has(key) ||
      validateObservation(o, { shop: true }).length
    )
      throw Error("SHOP analytics binding failed");
    ids.add(key);
    const post = deriveMetrics({ ...o, content: r.content });
    if (aggregate) {
      const facts = outcome(aggregate, "shop", now);
      if (
        facts.level !== "post" ||
        !facts.source ||
        facts.source !== r.sourceRef ||
        !facts.campaign ||
        facts.campaign !== r.campaignRef ||
        Date.parse(facts.from) !== Date.parse(o.publishedAt) ||
        Date.parse(facts.until) !== Date.parse(post.windowEnd)
      )
        throw Error("SHOP outcome binding failed");
      products.push(facts);
    }
    posts.push({ ...post, goalPrimaryMetric: format.primaryMetric });
    records.push(r);
  }
  // The same post may have multiple observation windows, but only one creative.
  const receipts = [...new Map(records.map((r) => [digest(r), r])).values()];
  return evidence(posts, receipts, products, { shopReadback: true });
}
