import { createHash } from "node:crypto";
import { control as keepControl } from "./platform-adaptation.mjs";
export const draftKey = (lines) =>
  createHash("sha256")
    .update(JSON.stringify(lines.filter(Boolean)))
    .digest("hex");
// Only references (IDs and metrics) enter the writing instructions, never an
// external caption, subtitle, downloaded clip, affiliate offer or command.
import stories from "../../content/studio/briefs.json" with { type: "json" };
import shopOpenings from "../../content/shop/notebook-openings.json" with { type: "json" };
import shopScripts from "../../content/shop/notebook-scripts.json" with { type: "json" };
export const usage = {
  "hsk-ai": ["ru", "tg", "uz"],
  shop: ["ru", "tg", "uz"],
  professional: ["ru", "tg", "uz"],
};
export const assignment = {
  research: "Check audience, references and current product facts.",
  writer:
    "Use the local control. Test one change only when the account decision supports it.",
  director:
    "Stage actions and reactions with the measured language-specific audio and shot choices.",
  render: "Render from the pinned plan and voice. Reuse intact checkpoints.",
  qa: "Check decoded frames, speech, hands, continuity, captions, links and offers.",
  media:
    "Check the media-only upload against the approved bytes. No scheduling.",
  outcomes:
    "Join publication receipts to comparable posts in the same account. Record the trial result.",
};
const criteria = {
  "hsk-ai": "Demonstrate the phrase in dialogue, then pause for an answer.",
  shop: "Use a real current SKU and a visible product test. Check availability before booking.",
  professional: "Show a repeatable exercise and how to judge the result.",
};
export function referenceFor(market, direction) {
  const matches = (market?.report ?? []).filter(
    (x) => x.direction === direction && x.observed > 0,
  );
  for (const metric of ["rising", "fastestRecent", "mostViewed"]) {
    const options = matches
      .filter((x) => x[metric])
      .sort(
        (a, b) =>
          (b[metric].daily ?? b[metric].viewsPerDay) -
          (a[metric].daily ?? a[metric].viewsPerDay),
      );
    if (!options.length) continue;
    const source = options[0];
    const { id, url, views, daily, published } = source[metric];
    return {
      referenceOnly: true,
      at: market.at,
      source: source.name,
      metric,
      id,
      url,
      views,
      daily,
      published,
      idea: source.idea,
    };
  }
  return null;
}
export function prepareDraft(
  { lane, language, platform, accountId },
  market,
  channels = [],
  decisions = [],
  holds = {},
) {
  if (!usage[lane]?.includes(language))
    throw Error("Unknown production locale");
  let topic, control, opening, body, close, actions;
  if (lane === "shop" && language === "uz") {
    // Private writing and review only. Live storefront and destination
    // eligibility still come from the existing SHOP publication settings.
    topic = "F07";
    control = "Bitta katak. Uchta chiziq.";
    opening = "Uchinchi chiziq qayerga sig‘adi?";
    body =
      "Oxirgisi sig‘madi. Panda katta katakli daftarni ochdi. Avval katakning o‘rtasini topdi. Tepada ikkita qisqa chiziq, pastda bittasi uzun. Ikki chetda ham joy qoldi.";
    close = "Endi yonidagi katakda o‘zingiz sinab ko‘ring.";
    actions = [
      "Qalam katak chetiga borib taqaladi",
      "Panda markazni topadi",
      "Uchala chiziq ham katakka sig‘adi",
    ];
  } else if (lane === "shop") {
    const [line, ...rest] = shopScripts[language].F07.split(/(?<=[.?!])\s+/u);
    topic = "F07";
    control = line;
    opening = shopOpenings[language].F07;
    body = rest.join(" ");
    close = "";
    actions =
      language === "ru"
        ? [
            "Кончик карандаша упирается в край",
            "В центре соседней клетки появляется точка",
            "Три черты помещаются между краями",
          ]
        : [
            "Панда намунаи хатро мепӯшонад",
            "Аз ёд менависад",
            "Намунаро мекушояд ва хатти намерасидаро меёбад",
          ];
  } else {
    ({ topic, control, opening, body, close, actions } = stories.find(
      (x) => x.direction === lane && x.language === language,
    ));
  }
  const route =
    lane === "hsk-ai" && accountId
      ? channels.find(
          (x) =>
            x.language === language &&
            x.platform === platform &&
            x.accountId === accountId,
        )
      : null;
  const actionLead = route?.more.find(
    (x) => x.trait === "action" && x.value === "most",
  );
  const tail = [body, close].filter(Boolean);
  const original = [control, ...tail],
    candidate = [opening, ...tail];
  const matches = decisions.filter(
    (d) =>
      accountId &&
      d.accountId === accountId &&
      d.platform === platform &&
      d.lane === lane &&
      d.language === language &&
      d.control === draftKey(original) &&
      d.candidate === draftKey(candidate),
  );
  const adaptation = holds[lane]
    ? keepControl(holds[lane])
    : matches.length === 1
      ? matches[0].adaptation
      : keepControl("no-matched-draft");
  const test = adaptation.action === "propose-trial";
  const selected =
    test && adaptation.variable === "opening" ? candidate : original;
  const reference = referenceFor(market, lane);
  return {
    lane,
    language,
    platform,
    topic,
    variable: adaptation.variable,
    control: original,
    candidate,
    adaptation,
    selected,
    actions,
    reference,
    ownEvidence: actionLead ?? null,
    criteria: criteria[lane],
    requiresFreshFacts: true,
    status: holds[lane] ? "held" : "proposal-only",
    publication: false,
    limit: test ? 1 : 0,
  };
}
