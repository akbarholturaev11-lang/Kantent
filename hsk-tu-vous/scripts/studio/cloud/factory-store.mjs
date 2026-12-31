import { sha, check } from "../base.mjs";
import { lanes } from "./issue.mjs";
const base =
  "https://kantent-cloud.hsk-ai-shop.workers.dev/internal/studio/factory/";
export function store(lane, owner) {
  check(lanes.includes(lane), "unknown lane");
  let token = owner,
    expires = 0;
  return async (key, body) => {
    if (!owner && Date.now() >= expires) {
      token = await runnerToken();
      expires = Date.now() + 150000;
    }
    const product = key === "product";
    const r = await fetch(base + (product ? key : lane + "/" + key), {
      method: body ? "PUT" : "GET",
      redirect: "error",
      headers: {
        authorization: "Bearer " + token,
        ...(body ? { "x-sha256": sha(body) } : {}),
      },
      body,
      // The deadline covers streaming the body too. A private long master
      // may be up to 80 MiB. Keep server writes and small reads unchanged.
      signal: AbortSignal.timeout(
        owner && !body && key.endsWith("/master") ? 600000 : 120000,
      ),
    });
    if (r.status === 404 && !body) return null;
    check(r.ok, "factory storage " + r.status + " " + key.split("/").at(-1));
    if (body) return;
    const data = Buffer.from(await r.arrayBuffer());
    if (product) return Buffer.from(data.toString(), "base64");
    check(sha(data) === r.headers.get("x-sha256"), "factory integrity");
    return data;
  };
}

async function runnerToken() {
  const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set("audience", "kantent-factory");
  const r = await fetch(url, {
    headers: {
      authorization: "Bearer " + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
    },
    redirect: "error",
    signal: AbortSignal.timeout(25000),
  });
  check(r.ok, "identity unavailable");
  return (await r.json()).value;
}

export async function handoff(requestId, op, decision) {
  check(
    /^[a-z0-9][a-z0-9_-]{0,79}$/.test(requestId) &&
      ["claim", "finish", "block"].includes(op) &&
      /^[a-f0-9]{64}$/.test(decision),
    "invalid handoff",
  );
  const r = await fetch(
    base + "desk/" + requestId + "/" + op + "/" + decision,
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: { authorization: "Bearer " + (await runnerToken()) },
    },
  );
  check(r.ok, "desk handoff " + r.status);
  return r.json();
}
