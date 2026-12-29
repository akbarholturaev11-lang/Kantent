import { summary, sendLearning } from "./learning-sync.mjs";
import { root } from "./base.mjs";
const data = summary(root);
if (!data.coverage || Date.now() - Date.parse(data.coverage.asOf) > 3600_000)
  throw Error("Fresh collection required");
const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
url.searchParams.set("audience", "kantent-feedback");
const response = await fetch(url, {
  redirect: "error",
  headers: {
    authorization: "Bearer " + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
  },
  signal: AbortSignal.timeout(15000),
});
if (!response.ok) throw Error("Missing identity");
const { value } = await response.json();
if (!value) throw Error("Empty identity");
const result = await sendLearning(data, value);
if (!result.synced) throw Error("Learning sync failed " + result.status);
console.log(
  "Synced verified feedback",
  result.channels,
  data.scripts,
  data.decisions.length,
);
