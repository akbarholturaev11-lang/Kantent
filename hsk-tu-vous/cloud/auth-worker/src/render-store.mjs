import {
  channels,
  marketKey,
  refreshFromFeeds,
} from "../../../scripts/studio/market.mjs";
import { createRemoteJWKSet, jwtVerify } from "jose";
const issuer = "https://token.actions.githubusercontent.com";
const keyset = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"));
const toHex = (buf) =>
  Array.from(new Uint8Array(buf), (v) => v.toString(16).padStart(2, "0")).join(
    "",
  );
const sha = async (value) =>
  toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const hex = /^[a-f0-9]{64}$/;
const deny = (code = 403) => new Response(null, { status: code });
export function trustedWorkflow(p, expected) {
  const ref = "refs/heads/feat/kantent-free-render-20261229";
  return (
    /^[0-9a-f]{40}$/.test(expected) &&
    p.repository_id === "1409076378" &&
    p.repository === "akbarholturaev11-lang/Kantent" &&
    p.workflow_ref ===
      p.repository + "/.github/workflows/video-review.yml@" + ref &&
    p.ref === ref &&
    p.sha === expected &&
    p.workflow_sha === expected &&
    p.event_name === "workflow_dispatch" &&
    p.runner_environment === "github-hosted"
  );
}
// The caller may advance on main. Only this audited, immutable reusable job
// can read packets. Never trust an arbitrary checkout of the caller.
export function trustedQueue(p, pin) {
  const ref = "refs/heads/main";
  const workflows = "akbarholturaev11-lang/Kantent/.github/workflows/";
  return (
    /^[0-9a-f]{40}$/.test(pin) &&
    p.repository_id === "1409076378" &&
    p.repository === "akbarholturaev11-lang/Kantent" &&
    p.ref === ref &&
    p.workflow_ref === workflows + "studio-queue.yml@" + ref &&
    /^[0-9a-f]{40}$/.test(p.sha) &&
    p.workflow_sha === p.sha &&
    p.job_workflow_ref === workflows + "studio-private-executor.yml@" + pin &&
    p.job_workflow_sha === pin &&
    ["push", "schedule", "workflow_dispatch"].includes(p.event_name) &&
    p.runner_environment === "github-hosted"
  );
}

// The reporting job receives a short-lived token for aggregate updates only.
// It cannot request review inputs, media or the broader transfer credential.
export function trustedLearning(p) {
  const repository = "akbarholturaev11-lang/Kantent";
  const ref = "refs/heads/main";
  const workflow = repository + "/.github/workflows/studio-feedback.yml@" + ref;
  return (
    p.repository_id === "1409076378" &&
    p.repository === repository &&
    p.ref === ref &&
    p.workflow_ref === workflow &&
    p.workflow_sha === p.sha &&
    /^[a-f0-9]{40}$/.test(p.sha) &&
    (!p.job_workflow_ref || p.job_workflow_ref === workflow) &&
    ["schedule", "workflow_dispatch"].includes(p.event_name) &&
    p.runner_environment === "github-hosted"
  );
}

export async function pendingReviews(bucket, prefix, now = new Date()) {
  const slots = [];
  let completed = 0;
  for (let slot = 0; slot < 10; slot++) {
    const base = "studio/render/" + prefix + "/" + slot + "/";
    const digest = (await bucket.head(base + "input"))?.customMetadata?.sha256;
    if (!digest) continue;
    if (!hex.test(digest)) throw Error("Invalid input metadata");
    const path = base + digest + "/";
    const receipt = await bucket.get(path + "receipt");
    if (!receipt) {
      slots.push(slot);
      continue;
    }
    const row = await receipt.json();
    if (
      row.input !== digest ||
      !hex.test(row.sha256) ||
      row.sha256 !==
        (await bucket.head(path + "master"))?.customMetadata?.sha256
    )
      throw Error("Review integrity check failed");
    completed++;
  }
  // Give the daily edge collector first priority. Retry from Linux only
  // when needed, without refreshing a successful snapshot every hour.
  let ids = [];
  if ([3, 9, 16].includes(now.getUTCHours())) {
    const current = await (await bucket.get(marketKey + "current"))?.json();
    if (
      current?.at?.slice(0, 10) !== now.toISOString().slice(0, 10) ||
      !current?.report?.every((r) => r.observed)
    )
      ids = channels.map((c) => c.channel);
  }
  return { slots, completed, channels: ids };
}

export async function renderStore(request, env) {
  const b = env.ARTIFACTS;
  const endpoint = new URL(request.url).pathname;
  const feeds = endpoint === "/internal/studio/market";
  const pending = endpoint === "/internal/studio/pending";
  const learning = endpoint === "/internal/studio/learning";
  const auth = request.headers
    .get("Authorization")
    ?.match(/^Bearer ([^ ]{40,16000})$/)?.[1];
  if (
    !b ||
    !auth ||
    !hex.test(env.STUDIO_TRANSFER_HASH) ||
    request.headers.has("origin")
  )
    return deny();
  const owner = (await sha(auth)) === env.STUDIO_TRANSFER_HASH;
  let runnerSha;
  if (!owner) {
    try {
      const { payload } = await jwtVerify(auth, keyset, {
        issuer,
        audience: learning ? "kantent-feedback" : "kantent-private-review",
        algorithms: ["RS256"],
        maxTokenAge: "6m",
      });
      if (
        learning
          ? !trustedLearning(payload)
          : !trustedQueue(payload, env.STUDIO_QUEUE_SHA) &&
            (pending ||
              feeds ||
              !trustedWorkflow(payload, env.STUDIO_ACTION_SHA))
      )
        return deny();
      runnerSha = payload.sha;
    } catch {
      return deny();
    }
  }
  const root = env.STUDIO_RENDER_PREFIX ?? env.STUDIO_ACTION_SHA;
  if (pending) {
    if (request.method !== "GET" || !/^[a-f0-9]{40}$/.test(root)) return deny();
    return Response.json(await pendingReviews(b, root), {
      headers: { "cache-control": "private, no-store" },
    });
  }
  if (feeds || learning) {
    const size = Number(request.headers.get("content-length"));
    if (
      request.method !== "PUT" ||
      !(size > 0 && size <= (feeds ? 1048576 : 65536))
    )
      return deny();
    const value = await request.json();
    if (feeds) {
      const market = await refreshFromFeeds(b, value);
      return Response.json({
        at: market.at,
        samples: market.samples.length,
        stale: !!market.stale,
      });
    }
    if (
      !Array.isArray(value.channels) ||
      !value.channels.length ||
      !(Date.parse(value.asOf) <= Date.now() + 60000)
    )
      return deny(400);
    const key = "studio/learning/channels";
    const latest = await b.get(key);
    if (
      latest &&
      Date.parse((await latest.json()).asOf) >= Date.parse(value.asOf)
    )
      return deny(409);
    const result = await b.put(key, JSON.stringify(value), {
      onlyIf: latest ? { etagMatches: latest.etag } : { etagDoesNotMatch: "*" },
    });
    return deny(result ? 204 : 409);
  }
  const match = new URL(request.url).pathname.match(
    /^\/internal\/studio\/([0-9])\/(input|([a-f0-9]{64})\/(receipt|master|part-\d{1,3}))$/,
  );
  if (!match) return deny();
  const [, slot, file, digest, kind] = match;
  if (!owner && file === "input" && request.method !== "GET") return deny();
  const prefix = "studio/render/" + root + "/" + slot + "/";
  if (
    digest &&
    !owner &&
    (await b.head(prefix + "input"))?.customMetadata?.sha256 !== digest
  )
    return deny(409);
  if (request.method === "GET") {
    const item = await b.get(prefix + file);
    if (!item) return deny(404);
    return new Response(item.body, {
      headers: {
        "cache-control": "private, no-store",
        "content-type": "application/octet-stream",
        "x-sha256": item.customMetadata.sha256,
      },
    });
  }
  const len = Number(request.headers.get("Content-Length"));
  const sum = request.headers.get("x-sha256");
  const limit =
    kind === "receipt"
      ? 4096
      : kind === "master"
        ? 80 * 1024 * 1024
        : 8 * 1024 * 1024;
  if (
    request.method !== "PUT" ||
    !request.body ||
    !(len > 0 && len <= limit) ||
    !hex.test(sum) ||
    (owner && file !== "input")
  )
    return deny();
  const key = prefix + file;
  if (kind === "receipt") {
    const text = await request.text();
    const row = JSON.parse(text);
    if (
      row.input !== digest ||
      row.sha !== runnerSha ||
      !hex.test(row.sha256) ||
      !hex.test(row.audio) ||
      row.sha256 !==
        (await b.head(prefix + digest + "/master"))?.customMetadata?.sha256
    )
      return deny(409);
    return save(b, key, text, sum);
  }
  // Replacing an input requires the previous digest and its ETag. Retries
  // cannot quietly replace an active job or an already verified output.
  if (file === "input" && request.headers.has("if-match")) {
    const existing = await b.head(key);
    if (
      !existing ||
      request.headers.get("if-match") !== existing.customMetadata.sha256
    )
      return deny(409);
    return save(b, key, request.body, sum, { etagMatches: existing.etag });
  }
  return save(b, key, request.body, sum);
}
async function save(
  bucket,
  key,
  body,
  sum,
  onlyIf = { etagDoesNotMatch: "*" },
) {
  const stored = await bucket.put(key, body, {
    sha256: sum,
    customMetadata: { sha256: sum },
    onlyIf,
  });
  return stored || (await bucket.head(key))?.customMetadata?.sha256 === sum
    ? deny(204)
    : deny(409);
}
