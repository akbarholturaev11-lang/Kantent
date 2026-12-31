import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { reservePlan } from "../scenario-buffer-plan.mjs";
import { reviewBrief } from "./authoring.mjs";
import { calendarProposal, campaignEnding, shopCampaign } from "./campaign.mjs";
import { editorialPlan } from "./editorial.mjs";
import { digest } from "../ai-operations.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (file) =>
  JSON.parse(readFileSync(root + "content/" + file + ".json", "utf8"));
const calendar = read("calendar");
const now = new Date("2026-12-31T12:00:00Z");
const brief = read("studio/briefs").find(
  (b) => b.type === "lesson" && b.language === "ru",
);
const authorOptions = {
  calendar,
  today: "2026-12-31",
  source: read("episodes/" + brief.reference),
  cta: {},
  voice: "approved",
};

test("review exactly the selected opening and keep fact checks on both branches", () => {
  const bad = { ...brief, opening: "Напиши в комментариях!" };
  assert.deepEqual(
    reviewBrief(bad, { ...authorOptions, selectedOpening: brief.control }).open,
    [],
  );
  assert.match(reviewBrief(bad, authorOptions).open.join(), /call to action/);
  assert.match(
    reviewBrief(
      { ...brief, control: "再见" },
      { ...authorOptions, selectedOpening: "再见" },
    ).open.join(),
    /verified source/,
  );
});
test("approved localized CTA stays separate and missing approval never falls through", () => {
  const lab = read("cta-lab");
  const get = (platform) =>
    campaignEnding(lab, "lesson", "2027-01-06", platform);
  assert.equal(get("instagram").mode, "comment");
  assert.deepEqual(get("threads"), { mode: "no-video-cta" });
  assert.equal(get("unknown"), null);
  lab.contentTypeEndings.unifiedCommentCta.ownerApprovedWording = false;
  assert.equal(get("instagram"), null);
  assert.deepEqual(campaignEnding(null, "expert", null, "youtube"), {
    mode: "no-cta",
  });
});
test("reserve calendar includes controls, scoped advice, selected scripts and holds, without changing bookings", () => {
  const before = digest(calendar);
  const plan = reservePlan(calendar, {
    projectRoot: root,
    today: "2026-12-31",
    now,
  });
  const rows = plan.calendarProposals.filter((c) => c.type === "lesson");
  assert.deepEqual(
    new Set(rows.map((c) => c.language)),
    new Set(["ru", "tg", "uz"]),
  );
  assert.equal(new Set(rows.map((c) => c.sharedVersion)).size, 1);
  assert.equal(new Set(rows.map((c) => c.reviewKey)).size, rows.length);
  for (const row of rows) {
    assert.equal(row.productionAuthorized, false);
    assert.equal(row.calendarChanged, false);
    assert.ok(row.decision.adaptation.reason);
    assert.equal(
      row.script[0],
      read("studio/briefs").find(
        (b) => b.type === "lesson" && b.language === row.language,
      )[row.decision.selected === "control" ? "control" : "opening"],
    );
  }
  assert.ok(
    plan.calendarProposals.some(
      (c) => c.type === "expert" && c.open.some((r) => r.includes("reserved")),
    ),
  );
  assert.ok(
    plan.campaignHolds.some((h) => h.direction === "shop") ||
      plan.calendarProposals.some((c) => c.type === "shop"),
  );
  assert.equal(digest(calendar), before);
});
test("an editorial receipt cannot cross language, script, source, route, ending or slot", () => {
  const p = editorialPlan(root, now, []).proposals.find(
    (p) =>
      p.language === "ru" &&
      p.type === "lesson" &&
      p.route.platform === "instagram",
  );
  const {
    goal,
    audience,
    sharedVersion,
    sourceRevision,
    ending,
    reviewKey,
    checks,
  } = p.campaign;
  const details = { goal, audience, sharedVersion, sourceRevision, ending };
  const receipt = {
    author: "Test speaker",
    language: "ru",
    reviewedAt: now.toISOString(),
    checks: Object.fromEntries(checks.map((k) => [k, true])),
  };
  const review = (patch = {}, change = {}, r = receipt) =>
    calendarProposal(
      { ...p, ...patch },
      { ...details, ...change },
      { [reviewKey]: r },
      now,
    );
  assert.equal(review().status, "reviewed-proposal");
  assert.equal(review().productionAuthorized, false);
  assert.equal(review().approval, null);
  for (const result of [
    review({ language: "tg" }),
    review({ script: ["Новый текст"] }),
    review({ route: { ...p.route, platform: "youtube" } }),
    review({ author: { ...p.author, slot: null } }),
    review({}, { sourceRevision: "new" }),
    review({}, { ending: { mode: "no-video-cta" } }),
    review({}, {}, { ...receipt, checks: {} }),
    review({}, {}, { ...receipt, reviewedAt: "2027-01-05" }),
  ])
    assert.notEqual(result.status, "reviewed-proposal");
  assert.equal(
    review({ author: { ...p.author, open: ["booked"] } }).status,
    "author-required",
  );
});
test("SHOP proposals use only the correct placement for this product and destination", () => {
  const d = {
    language: "tg",
    direction: "shop",
    type: "shop",
    route: { platform: "telegram", accountId: "a", primary: "orders" },
    offerVersion: "v2",
    stages: ["show"],
    script: ["Дафтар"],
  };
  const i = {
    locale: "tg",
    itemId: "i",
    ctaMode: "telegram-card",
    funnelLayer: "conversion-offer",
  };
  const create = (destinationId) =>
    shopCampaign(
      d,
      i,
      {
        scheduleSlots: [
          {
            itemId: "i",
            platform: "telegram",
            scheduledFor: "2027-01-05T05:30:00Z",
            destinationId,
          },
        ],
      },
      { title_tj: "Дафтар" },
      null,
      now,
    ).campaign;
  assert.deepEqual(create("b").open, ["no-future-shop-slot"]);
  assert.equal(create("a").status, "awaiting-author-review");
  assert.equal(create("a").ending.mode, "telegram-card");
});

test("an active 0-post studio trial is not falsely suppressed as previous-trial-review", () => {
  const ruExpertIg = editorialPlan(root, now, []).proposals.find(
    (p) =>
      p.language === "ru" &&
      p.type === "expert" &&
      p.route.platform === "instagram",
  );
  assert.ok(ruExpertIg, "expected RU Expert Instagram editorial proposal");
  assert.notEqual(ruExpertIg.status, "previous-trial-review");
  assert.notEqual(ruExpertIg.adaptation?.reason, "previous-trial-review");
});
