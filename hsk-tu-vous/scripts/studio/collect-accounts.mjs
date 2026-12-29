import fs from "node:fs";
import path from "node:path";
import { accounts, collectAccount } from "./account-feedback.mjs";
import { read, root } from "./base.mjs";
import { loadObservations, validateDataset } from "../feedback-analyzer.mjs";
import { applyPublicationMappings } from "../content-attribution.mjs";
import { LEDGER_PATH } from "../publication-ledger.mjs";
import {
  readScenarioPolicy,
  whatWasMissed,
  readEvidence,
} from "./scenario.mjs";
import { postKey, collectTimelines, saveTimelines } from "./timelines.mjs";
import { summary } from "./learning-sync.mjs";

const map = read("content/publication-destinations.json");
const registry = read(LEDGER_PATH);
const policy = readScenarioPolicy();
const days = read("content/hook-lab.json").policy.analysisLookbackDays;
const existing = loadObservations();
const now = new Date();
const channels = [],
  observations = [],
  connected = new Set(),
  limited = new Set();
const targets = accounts(map);
for (const target of targets) {
  const {
    health,
    observations: added,
    connected: ok,
  } = await collectAccount({
    target,
    map,
    registry,
    existing,
    now,
    days,
    reading: policy.reading,
    env: limited.has(target.credentialGroup) ? {} : process.env,
  });
  if (limited.has(target.credentialGroup)) health.state = "rate-limited";
  if (health.state === "http-429" || health.historyError === "http-429")
    limited.add(target.credentialGroup);
  else if (ok) connected.add(target.accountId);
  console.log(
    "Coverage",
    health.language,
    health.platform,
    health.state,
    health.matched,
    health.expected,
    health.updated,
    health.inserted,
    health.recovered,
    health.history,
    health.historyError,
  );
  channels.push(health);
  observations.push(...added);
}
const stamp = now.toISOString().replace(/[:.]/g, "-");
const save = (file, data) =>
  fs.writeFileSync(
    path.join(root, file),
    JSON.stringify(data, null, 2) + "\n",
    { flag: "wx" },
  );
const data = { schemaVersion: 1, observations };
applyPublicationMappings(validateDataset(data), registry.records);
if (channels.some((c) => c.updated))
  fs.writeFileSync(
    path.join(root, LEDGER_PATH),
    JSON.stringify(registry, null, 2) + "\n",
  );
if (observations.length)
  save("content/feedback/observations/accounts-" + stamp + ".json", data);
const missing = whatWasMissed(root, now).filter((r) =>
  connected.has(r.accountId),
);
const priorFiles = fs
  .readdirSync(path.join(root, "content/feedback/reports"))
  .filter((f) => /^accounts-.*\.json$/.test(f))
  .sort();
const prior = priorFiles.length
  ? read("content/feedback/reports/" + priorFiles.at(-1))
  : null;
const retry = missing.filter(
  (r) =>
    !prior?.attempts?.[postKey(r)] ||
    +now - Date.parse(prior.attempts[postKey(r)]) >= 7 * 864e5,
);
const attempts = {};
for (const r of missing)
  if (prior?.attempts?.[postKey(r)])
    attempts[postKey(r)] = prior.attempts[postKey(r)];
const history = await collectTimelines({ missing: retry, now });
const useful = history.data.posts.filter((p) =>
  p.days.some((d) => {
    const age =
      (Date.parse(d.date + "T12:00:00Z") - Date.parse(p.publishedAt)) / 36e5;
    return (
      age >= policy.reading.from &&
      age <= policy.reading.to &&
      Date.parse(d.date + "T12:00:00Z") <= +now
    );
  }),
);
if (useful.length) saveTimelines({ ...history.data, posts: useful });
for (const p of history.data.posts)
  if (!useful.includes(p)) attempts[postKey(p)] = now.toISOString();
for (const r of history.left)
  if (r.why === "the provider has no daily row")
    attempts[r.post] = now.toISOString();
const evidence = readEvidence(root, { asOf: now });
const gaps = whatWasMissed(root, now);
for (const c of channels) {
  const previous = prior?.channels.find((x) => x.accountId === c.accountId);
  c.consecutiveGaps =
    c.state === "ok" ? 0 : (previous?.consecutiveGaps ?? 0) + 1;
  if (c.consecutiveGaps === 2)
    console.log(
      "::warning::Check " +
        c.language +
        " " +
        c.platform +
        " " +
        c.state +
        " — verify connection and receipt coverage",
    );
  c.lastSuccess = c.checkedAt ?? previous?.lastSuccess ?? null;
  c.lastSync ??= previous?.lastSync ?? null;
  c.lagHours = c.lastSync
    ? Math.round((+now - Date.parse(c.lastSync)) / 36e5)
    : null;
  c.missed = gaps.filter((r) => r.accountId === c.accountId).length;
}
const report = {
  asOf: now.toISOString(),
  channels,
  attempts,
  history: {
    requested: retry.length,
    returned: history.data.posts.length,
    useful: useful.length,
    unavailable: history.left.length,
  },
  coverage: evidence.skipped,
  scripts: evidence.scripts.length,
  readings: evidence.posts,
  outsideScenario:
    "Expert and advertising use their own fixed-window objectives. SHOP receipts remain separate.",
  window: "lifetime",
  actions:
    "Check inactive connections, pending receipts and missing platform IDs. Gaps cannot promote a trial.",
};
save("content/feedback/reports/accounts-" + stamp + ".json", report);
const plan = summary(root, now);
console.log(
  "Result",
  observations.length,
  report.history,
  report.coverage,
  plan.posts,
  plan.scripts,
  plan.channels.length,
  plan.decisions.length,
);
if (!channels.some((c) => c.checkedAt))
  throw Error("No verified source account");
