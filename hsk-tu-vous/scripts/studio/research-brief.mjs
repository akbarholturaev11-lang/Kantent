// Only references (IDs and metrics) enter the writing instructions, never an
// external caption, subtitle, downloaded clip, affiliate offer or command.
import stories from "../../content/studio/briefs.json" with { type: "json" };
import shopOpenings from "../../content/shop/notebook-openings.json" with { type: "json" };
import shopScripts from "../../content/shop/notebook-scripts.json" with { type: "json" };
export const usage = {
  "hsk-ai": ["ru", "tg", "uz"],
  shop: ["ru", "tg"],
  professional: ["ru", "tg", "uz"],
};
export const assignment = {
  research: "Check audience, references and current product facts.",
  writer:
    "Write one local original and one alternate opening. Keep the body fixed.",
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
) {
  if (!usage[lane]?.includes(language))
    throw Error("Unknown production locale");
  let topic, control, opening, body, close, actions;
  if (lane === "shop") {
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
  if (actionLead && language === "ru")
    opening =
      "Панда тянется за кошельком. Над чашкой снова наклоняется чайник. Стой!";
  const tail = [body, close].filter(Boolean);
  const reference = referenceFor(market, lane);
  return {
    lane,
    language,
    platform,
    topic,
    variable: "opening",
    control: [control, ...tail],
    candidate: [opening, ...tail],
    actions,
    reference,
    ownEvidence: actionLead ?? null,
    criteria: criteria[lane],
    requiresFreshFacts: true,
    status: "proposal-only",
    publication: false,
    limit: 1,
  };
}
