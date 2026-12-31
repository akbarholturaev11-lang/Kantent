import { renderHandoff } from "./desk.mjs";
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
export function trustedLearning(p, file = "studio-feedback") {
  const repository = "akbarholturaev11-lang/Kantent";
  const ref = "refs/heads/main";
  const workflow = repository + "/.github/workflows/" + file + ".yml@" + ref;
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

// One decision for both OAuth inspection and the immutable GitHub runner.
// No Railway project, network probe or workstation is needed to take over.
export async function reviewStatus(bucket, prefix, slot) {
  const base = "studio/render/" + prefix + "/" + slot + "/";
  const blocked = (reason) => ({ slot, status: "blocked", reason });
  try {
    const packet = await bucket.head(base + "input");
    if (!packet) return { slot, status: "empty" };
    const digest = packet.customMetadata?.sha256;
    if (typeof digest !== "string" || !hex.test(digest))
      return blocked("input-metadata");
    const path = base + digest + "/";
    const receipt = await bucket.get(path + "receipt");
    if (!receipt) return { slot, status: "pending" };
    const row = await receipt.json();
    if (
      row?.input !== digest ||
      typeof row.sha256 !== "string" ||
      !hex.test(row.sha256) ||
      row.sha256 !==
        (await bucket.head(path + "master"))?.customMetadata?.sha256
    )
      return blocked("review-integrity");
    const { sha256, frames, parts, reused, elapsed, run } = row;
    return {
      slot,
      status: "technical-review",
      sha256,
      frames,
      parts,
      reused,
      elapsed,
      run,
    };
  } catch (error) {
    return blocked(
      error instanceof SyntaxError ? "invalid-receipt" : "storage-unavailable",
    );
  }
}

export async function pendingReviews(bucket, prefix, now = new Date()) {
  const slots = [],
    blocked = [];
  let completed = 0;
  for (let slot = 0; slot < 10; slot++) {
    const row = await reviewStatus(bucket, prefix, slot);
    if (row.status === "pending") slots.push(slot);
    if (row.status === "technical-review") completed++;
    if (row.status === "blocked") blocked.push(slot);
  }
  if (blocked.length) console.warn("Studio slots held", blocked);
  if (blocked.length === 10) throw Error("All review slots unavailable");
  // A failed market read must never stop renders. Only one poll per
  // recovery hour should query the external feeds.
  let ids = [];
  if (
    [3, 9, 16].includes(now.getUTCHours()) &&
    now.getUTCMinutes() >= 20 &&
    now.getUTCMinutes() < 35
  ) {
    try {
      const current = await (await bucket.get(marketKey + "current"))?.json();
      if (
        current?.at?.slice(0, 10) !== now.toISOString().slice(0, 10) ||
        !current?.report?.every((r) => r.observed)
      )
        ids = channels.map((c) => c.channel);
    } catch {
      console.warn("Studio market snapshot unavailable");
    }
  }
  return { slots, completed, channels: ids, blocked };
}

export const trustedFactory = (p) => trustedLearning(p, "studio-factory");

// Separate namespace for automatic, unpublished cuts. A caller never obtains
// the owner credential or access to the previous production packets.
export async function factoryStore(request, b, root, owner, runnerSha) {
  const path = new URL(request.url).pathname;
  const noCache = { "cache-control": "private, no-store" };
  if (path === "/internal/studio/factory/product" && request.method === "GET") {
    const packet = await b.get("studio/render/" + root + "/3/input");
    if (!packet) return deny(404);
    const { asset, plan } = await packet.json();
    if (plan?.direction !== "shop" || !asset) return deny(409);
    return new Response(asset, { headers: noCache });
  }
  const match = path.match(
    /^\/internal\/studio\/factory\/(hsk-ai|professional|shop)\/([a-f0-9]{64})\/(script|claim|voice|words|packet|part-\d{1,3}|master|receipt)$/,
  );
  if (!match) return deny();
  const [, lane, id, file] = match;
  const base = "studio/factory/v1/" + lane + "/" + id + "/";
  const key = base + file;
  if (request.method === "GET") {
    const item = await b.get(key);
    if (!item) return deny(404);
    return new Response(item.body, {
      headers: { ...noCache, "x-sha256": item.customMetadata.sha256 },
    });
  }
  const size = Number(request.headers.get("content-length")),
    sum = request.headers.get("x-sha256");
  const max =
    file === "master"
      ? 80 * 1024 ** 2
      : file === "receipt" || file === "claim"
        ? 4096
        : 8 * 1024 ** 2;
  if (
    owner ||
    !runnerSha ||
    request.method !== "PUT" ||
    !hex.test(sum) ||
    !(size > 0 && size <= max) ||
    !request.body
  )
    return deny();
  if (file === "claim") {
    const stored = await b.put(key, request.body, {
      sha256: sum,
      customMetadata: { sha256: sum },
      onlyIf: { etagDoesNotMatch: "*" },
    });
    return deny(stored ? 204 : 409);
  }
  if (file === "receipt") {
    const body = await request.text(),
      row = JSON.parse(body);
    if (
      row.input !== id ||
      row.sha !== runnerSha ||
      !hex.test(row.audio) ||
      !hex.test(row.sha256) ||
      row.sha256 !== (await b.head(base + "master"))?.customMetadata?.sha256
    )
      return deny(409);
    return save(b, key, body, sum);
  }
  return save(b, key, request.body, sum);
}

export async function renderStore(request, env) {
  const b = env.ARTIFACTS;
  const endpoint = new URL(request.url).pathname;
  const factory = endpoint.startsWith("/internal/studio/factory/");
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
  let runnerSha, runner;
  if (!owner) {
    try {
      const { payload } = await jwtVerify(auth, keyset, {
        issuer,
        audience: factory
          ? "kantent-factory"
          : learning
            ? "kantent-feedback"
            : "kantent-private-review",
        algorithms: ["RS256"],
        maxTokenAge: "6m",
      });
      if (
        factory
          ? !trustedFactory(payload)
          : learning
            ? !trustedLearning(payload)
            : !trustedQueue(payload, env.STUDIO_QUEUE_SHA) &&
              (pending ||
                feeds ||
                !trustedWorkflow(payload, env.STUDIO_ACTION_SHA))
      )
        return deny();
      runnerSha = payload.sha;
      if (
        factory &&
        payload.event_name === "schedule" &&
        env.STUDIO_DESK === "1"
      )
        runner = "gh-" + payload.run_id + "-" + payload.run_attempt;
    } catch {
      return deny();
    }
  }
  const root = env.STUDIO_RENDER_PREFIX ?? env.STUDIO_ACTION_SHA;
  const desk =
    /^\/internal\/studio\/factory\/desk\/([a-z0-9][a-z0-9_-]{0,79})\/(claim|finish|block)\/([0-9a-f]{64})$/.exec(
      endpoint,
    );
  if (desk) {
    if (!runner || request.method !== "POST") return deny();
    try {
      return Response.json(
        await renderHandoff(b, desk[1], desk[2], desk[3], runner),
        { headers: { "cache-control": "no-store" } },
      );
    } catch {
      return deny(409);
    }
  }
  if (factory) return factoryStore(request, b, root, owner, runnerSha);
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
