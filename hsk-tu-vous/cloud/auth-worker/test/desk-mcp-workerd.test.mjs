import test from "node:test";
import assert from "node:assert/strict";
import {
  createHash,
  randomBytes,
  generateKeyPairSync,
  sign,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { encodeCBOR } from "@levischuck/tiny-cbor";
import { bundle } from "./build.mjs";

const origin = "https://kantent-cloud.hsk-ai-shop.workers.dev";
const resource = origin + "/mcp";
const callback = "https://client.example.test/desk-callback";
const b64 = (x) => Buffer.from(x).toString("base64url");
const hash = (x) => createHash("sha256").update(x).digest();
const studioJSON = JSON.stringify({
  version: 1,
  entries: [
    {
      story: "test.uz",
      language: "uz",
      direction: "hsk-ai",
      revision: "b".repeat(64),
      frames: 150,
      fps: 30,
      shots: [{ at: 10 }],
    },
  ],
});
const studioPin = hash(studioJSON).toString("hex");
const challengeKey = b64(randomBytes(32));
const secret = b64(randomBytes(32));
const verifier = b64(randomBytes(32));
const challenge = b64(hash(verifier));
const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = pair.publicKey.export({ format: "jwk" });
const cred = randomBytes(32);
const rp = hash(new URL(origin).hostname);

function webAuthn(options, kind, counter = 0) {
  const client = Buffer.from(
    JSON.stringify({
      type: kind === "enroll" ? "webauthn.create" : "webauthn.get",
      challenge: options.challenge,
      origin,
      crossOrigin: false,
    }),
  );
  const count = Buffer.alloc(4);
  count.writeUInt32BE(counter);
  if (kind === "enroll") {
    const cose = encodeCBOR(
      new Map([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(jwk.x, "base64url")],
        [-3, Buffer.from(jwk.y, "base64url")],
      ]),
    );
    const len = Buffer.alloc(2);
    len.writeUInt16BE(cred.length);
    const authData = Buffer.concat([
      rp,
      Buffer.from([0x45]),
      count,
      Buffer.alloc(16),
      len,
      cred,
      cose,
    ]);
    const att = encodeCBOR(
      new Map([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", authData],
      ]),
    );
    return {
      id: b64(cred),
      rawId: b64(cred),
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: b64(client),
        attestationObject: b64(att),
      },
    };
  }
  const authData = Buffer.concat([rp, Buffer.from([0x05]), count]);
  return {
    id: b64(cred),
    rawId: b64(cred),
    type: "public-key",
    clientExtensionResults: {},
    response: {
      clientDataJSON: b64(client),
      authenticatorData: b64(authData),
      signature: b64(
        sign("sha256", Buffer.concat([authData, hash(client)]), pair.privateKey),
      ),
      userHandle: null,
    },
  };
}

const request = (mf, path, options = {}) =>
  mf.dispatchFetch(origin + path, {
    ...options,
    headers: { "cf-connecting-ip": "198.51.100.22", ...options.headers },
  });
const post = (mf, path, body, authorization) =>
  request(mf, path, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify(body),
  });

async function makeDeskWorker(t) {
  await bundle();
  const mf = new Miniflare({
    workers: [
      {
        config: {
          name: "kantent-desk-mcp-local",
          compatibilityDate: "2026-12-17",
          compatibilityFlags: ["nodejs_compat"],
          manifest: {
            mainModule: "worker.mjs",
            modulesRoot: process.cwd(),
            modules: {
              "worker.mjs": {
                type: "esm",
                contents: await readFile("test/worker.bundle.mjs", "utf8"),
              },
            },
          },
          env: {
            ARTIFACTS: { type: "r2" },
            JOBS: { type: "d1", id: "jobs" },
            OAUTH_KV: { type: "kv", id: "auth" },
            KANTENT_RATE: {
              type: "rate-limit",
              namespace: "1",
              simple: { limit: 240, period: 60 },
            },
            KANTENT_ENABLED: { type: "text", value: "1" },
            KANTENT_ISSUER: { type: "text", value: origin },
            KANTENT_SETUP: { type: "text", value: "1" },
            KANTENT_BOOTSTRAP_SHA256: { type: "text", value: b64(hash(secret)) },
            KANTENT_CHALLENGE_KEY: { type: "text", value: challengeKey },
            KANTENT_STUDIO_INDEX_SHA256: { type: "text", value: studioPin },
            STUDIO_DESK: { type: "text", value: "1" },
          },
        },
      },
    ],
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("JOBS");
  for (const f of [
    "../migrations/0001_cloud_jobs.sql",
    "../migrations/0002_cloud_owner_auth.sql",
  ]) {
    const sql = await readFile(f, "utf8");
    for (const stmt of sql.split(/;\s*(?=CREATE |$)/g).filter((s) => s.trim())) {
      await db.prepare(stmt).run();
    }
  }
  const r2 = await mf.getR2Bucket("ARTIFACTS");
  await r2.put("studio/review/" + studioPin + ".json", studioJSON);
  return { mf, db };
}

test("Task 3.4 real Workerd HTTP MCP E2E: studio.order -> studio.work (handoff metadata + return-to-author) -> studio.tasks + scope & revocation enforcement", async (t) => {
  const { mf } = await makeDeskWorker(t);

  // Unauthenticated MCP request rejected with 401
  assert.equal((await request(mf, "/mcp")).status, 401);

  // Enroll owner WebAuthn credential, open DCR, register client, close DCR
  const enOpt = await (
    await post(mf, "/owner/enroll/options", {}, "Bearer " + secret)
  ).json();
  const enRes = await post(
    mf,
    "/owner/enroll/finish",
    { id: enOpt.id, response: webAuthn(enOpt.options, "enroll") },
    "Bearer " + secret,
  );
  assert.equal(enRes.status, 200);

  let ownerCounter = 0;
  const openOpt = await (
    await post(mf, "/owner/registration/options", { action: "open" })
  ).json();
  assert.equal(
    (
      await post(mf, "/owner/registration/finish", {
        id: openOpt.id,
        response: webAuthn(openOpt.options, "consent", ++ownerCounter),
      })
    ).status,
    200,
  );
  const reg = await request(mf, "/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      redirect_uris: [callback],
      client_name: "Desk E2E Client",
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
  assert.equal(reg.status, 201);
  const { client_id: clientId } = await reg.json();

  async function obtain(scope) {
    const authUrl =
      "/authorize?" +
      new URLSearchParams({
        client_id: clientId,
        redirect_uri: callback,
        response_type: "code",
        state: "desk-state",
        code_challenge: challenge,
        code_challenge_method: "S256",
        resource,
        scope,
        kantent_term: "90d",
      });
    const ar = await (
      await request(mf, authUrl, { headers: { accept: "application/json" } })
    ).json();
    const cr = await (
      await post(mf, "/owner/consent/finish", {
        id: ar.id,
        response: webAuthn(ar.options, "consent", ++ownerCounter),
      })
    ).json();
    const code = new URL(cr.redirect).searchParams.get("code");
    const tokenRes = await request(mf, "/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        redirect_uri: callback,
        code,
        code_verifier: verifier,
        resource,
      }).toString(),
    });
    assert.equal(tokenRes.status, 200);
    return { ...(await tokenRes.json()), grantId: cr.grantId };
  }

  async function connectMcp(accessToken) {
    const client = new Client({ name: "desk-e2e-test", version: "1.0.0" });
    const trans = new StreamableHTTPClientTransport(new URL(resource), {
      requestInit: {
        headers: {
          authorization: "Bearer " + accessToken,
          "cf-connecting-ip": "198.51.100.23",
          host: new URL(origin).hostname,
        },
      },
      fetch: (input, init) =>
        mf.dispatchFetch(input instanceof Request ? input.url : input, init),
    });
    await client.connect(trans);
    t.after(() => client.close().catch(() => {}));
    return client;
  }

  // 1. Read-only token exposes studio.tasks but NOT studio.order or studio.work
  const readTokens = await obtain("kantent.read");
  const readClient = await connectMcp(readTokens.access_token);
  const readTools = (await readClient.listTools()).tools.map((x) => x.name);
  assert.ok(readTools.includes("studio.tasks"));
  assert.ok(readTools.includes("studio.prepare_access"));
  const needs = await readClient.callTool({name:"studio.prepare_access",arguments:{}});
  assert.equal(needs.isError,true);
  assert.match(needs._meta["mcp/www_authenticate"][0], /scope="kantent.read kantent.prepare"/);
  assert.equal(JSON.parse(needs.content[0].text).error,"insufficient_scope");
  assert.ok(!readTools.includes("studio.order"));
  assert.ok(!readTools.includes("studio.work"));

  // 2. Prepare-scoped token walks studio.order -> studio.work (with return-to-author) -> studio.tasks
  const prepTokens = await obtain("kantent.read kantent.prepare");
  const prepClient = await connectMcp(prepTokens.access_token);
  const prepTools = (await prepClient.listTools()).tools.map((x) => x.name);
  assert.ok(prepTools.includes("studio.order"));
  assert.ok(prepTools.includes("studio.work"));
  assert.ok(prepTools.includes("studio.tasks"));

  const callJson = async (client, name, args) => {
    const res = await client.callTool({ name, arguments: args });
    assert.notEqual(res.isError, true, `${name} failed: ${JSON.stringify(res)}`);
    return JSON.parse(res.content[0].text);
  };

  assert.deepEqual(await callJson(prepClient,"studio.prepare_access",{}),{canPrepare:true,createdOrder:false});
  const created = await callJson(prepClient, "studio.order", {
    lane: "owner",
    language: "uz",
    platform: "instagram",
    topic: "Yomg'irli bekat",
    style: "tumanli akvarel",
    requestId: "desk-e2e-order",
  });
  assert.equal(created.role, "writer");
  assert.equal(created.stageStatus, "working");
  assert.equal(created.publication, false);

  const wClaim = await callJson(prepClient, "studio.work", {
    requestId: "desk-e2e-order",
    revision: created.revision,
    action: { op: "claim", role: "writer", holder: "writer-uz" },
  });
  const sha1 = "a".repeat(64);
  const wDone = await callJson(prepClient, "studio.work", {
    requestId: "desk-e2e-order",
    revision: wClaim.revision,
    action: {
      op: "finish",
      lease: wClaim.lease,
      note: "first draft ready",
      outputDigest: sha1,
      costUsd: 0,
      nextAction: "director-shot-check",
    },
  });
  assert.equal(wDone.role, "director");
  assert.equal(wDone.roleLedger.writer.outputDigest, sha1);
  assert.equal(wDone.roleLedger.writer.costUsd, 0);

  // Director detects missing creative prop and sends back to author via return-to-author
  const dClaim = await callJson(prepClient, "studio.work", {
    requestId: "desk-e2e-order",
    revision: wDone.revision,
    action: { op: "claim", role: "director", holder: "director-1" },
  });
  const returned = await callJson(prepClient, "studio.work", {
    requestId: "desk-e2e-order",
    revision: dClaim.revision,
    action: {
      op: "return-to-author",
      lease: dClaim.lease,
      note: "shot 2 prop missing",
      missingCreative: ["custom umbrella prop"],
      error: "missing-prop",
    },
  });
  assert.equal(returned.role, "writer");
  assert.equal(returned.stageStatus, "blocked");
  assert.equal(returned.error, "missing-prop");
  assert.equal(returned.brief.topic, "Yomg'irli bekat");
  assert.equal(returned.brief.style, "tumanli akvarel");

  // Invalid negative costUsd rejected by strict MCP Zod schema
  const badCost = await prepClient.callTool({
    name: "studio.work",
    arguments: {
      requestId: "desk-e2e-order",
      revision: returned.revision,
      action: { op: "retry", note: "nope", costUsd: -5 },
    },
  });
  assert.equal(badCost.isError, true);

  // List & inspect via studio.tasks (both prepare and read-only clients see exact ledger without private lease)
  const listed = await callJson(readClient, "studio.tasks", {});
  assert.equal(listed.rows.length, 1);
  assert.equal(listed.rows[0].requestId, "desk-e2e-order");
  assert.equal(listed.rows[0].stageStatus, "blocked");
  assert.equal(listed.rows[0].error, "missing-prop");
  assert.equal(listed.rows[0].nextAction, "author-complete-missing-creative");

  const detail = await callJson(readClient, "studio.tasks", {
    requestId: "desk-e2e-order",
  });
  assert.equal(detail.lease, undefined);
  assert.equal(detail.roleLedger.writer.outputDigest, sha1);
  assert.deepEqual(detail.roleLedger.director.missingCreative, [
    "custom umbrella prop",
  ]);
  assert.equal(detail.publication, false);

  // 3. Revoke prepare grant via owner WebAuthn endpoint and confirm MCP immediately denies further calls
  const revOpt = await (
    await post(mf, "/owner/connections/options", {})
  ).json();
  const revList = await (
    await post(mf, "/owner/connections/finish", {
      id: revOpt.id,
      response: webAuthn(revOpt.options, "consent", ++ownerCounter),
    })
  ).json();
  assert.ok(revList.connections.some((g) => g.grantId === prepTokens.grantId));

  const killOpt = await (
    await post(mf, "/owner/revoke/options", { grantId: prepTokens.grantId })
  ).json();
  const killRes = await post(mf, "/owner/revoke/finish", {
    id: killOpt.id,
    response: webAuthn(killOpt.options, "consent", ++ownerCounter),
  });
  assert.equal(killRes.status, 200);

  // Revoked token MUST fail at /mcp HTTP layer
  const afterRevoke = await request(mf, "/mcp", {
    method: "POST",
    headers: {
      authorization: "Bearer " + prepTokens.access_token,
      "content-type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  assert.equal(afterRevoke.status, 401);
});
