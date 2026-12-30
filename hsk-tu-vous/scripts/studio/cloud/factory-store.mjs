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
      token = (await r.json()).value;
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
      signal: AbortSignal.timeout(120000),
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
