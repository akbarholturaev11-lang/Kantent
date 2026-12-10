import fs from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { zernioTargetAccount, zernioRoute } from "./video-credentials.mjs";

const canonical = JSON.parse(fs.readFileSync(new URL("../content/publication-destinations.json", import.meta.url), "utf8"));
const hash = value => createHash("sha256").update(value).digest("hex");
const normalize = value => String(value ?? "").trim().replace(/^@/, "").toLowerCase();
const safeId = value => typeof value === "string" && /^[A-Za-z0-9_.:-]{1,250}$/.test(value);
const failure = code => { throw Error(code); };

export function targets(config = canonical, env = process.env) {
  const rows = [];
  const add = (language, platform, destination) => {
    if (destination.ownerAuthorized !== true) return;
    rows.push(zernioTargetAccount(language, platform, env, destination.verifiedAccountId));
  };
  for (const [language, entry] of Object.entries(config.videoDestinations)) {
    for (const [platform, destination] of Object.entries(entry.platforms)) add(language, platform, destination);
  }
  const expert = config.expertDuplicateDestinations;
  for (const [platform, destination] of Object.entries(expert?.platforms ?? {})) add(expert.language, platform, destination);
  if (new Set(rows.map(x => x.accountId)).size !== rows.length) failure("duplicate-account");
  return rows;
}

export async function request(secret, path, query = {}, body, idempotencyKey) {
  const url = new URL("https://zernio.com/api/v1/" + path);
  for (const [key, value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(key, String(value));
  const headers = { Authorization: "Bearer " + secret, Accept: "application/json" };
  if (body) headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  let response;
  try {
    response = await fetch(url, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined,
      redirect: "error", signal: AbortSignal.timeout(20000) });
  } catch { failure("transport-error"); }
  if (!response.ok) failure("HTTP-" + response.status);
  try { return await response.json(); } catch { failure("invalid-json"); }
}

export async function pages(api, path, query, field, cursorField, cap = 5) {
  const items = [], seen = new Set();
  let cursor;
  for (let page = 0; page < cap; page++) {
    const data = await api(path, { ...query, limit: 50, cursor });
    if (!Array.isArray(data[field]) || typeof data.pagination?.hasMore !== "boolean") failure("invalid-page");
    if (field === "data" && (data.meta?.accountsQueried !== 1 ||
        data.meta?.accountsFailed !== 0 || data.meta?.accountsSkipped?.length)) failure("account-inbox-not-queried");
    items.push(...data[field]);
    if (!data.pagination.hasMore) return { items, complete: true };
    const next = data.pagination[cursorField];
    if (typeof next !== "string" || !next || seen.has(next)) failure("invalid-cursor");
    seen.add(next); cursor = next;
  }
  return { items, complete: false };
}

export function eligible(comment, target) {
  if (!safeId(comment?.id) || comment.canReply !== true || comment.from?.isOwner === true ||
      comment.replyCount !== 0 || (Array.isArray(comment.replies) && comment.replies.length)) return false;
  if (typeof comment.message !== "string" || !comment.message.trim()) return false;
  // Leave all keyword automation and its near-matches to Zernio / human reconciliation.
  if (["instagram", "facebook"].includes(target.platform) && /\bhs[kc]\b/i.test(comment.message)) return false;
  return true;
}

async function verifyAccount(api, target) {
  const response = await api("accounts", { platform: target.platform });
  const account = response.accounts?.find(x => (x._id ?? x.id) === target.accountId && x.platform === target.platform);
  const status = account?.status ?? account?.platformStatus;
  if (!account || normalize(account.username) !== normalize(target.expectedUsername) ||
      account.isActive === false || ["error", "disconnected", "needs_reconnection"].includes(status) ||
      !(account.isActive === true || ["connected", "active"].includes(status))) failure("account-not-verified");
}

function checkedPost(post, target) {
  if (!safeId(post.id) || post.accountId !== target.accountId || post.platform !== target.platform) failure("post-account-mismatch");
}

async function thread(api, target, postId) {
  return pages(api, "inbox/comments/" + encodeURIComponent(postId), { accountId: target.accountId }, "comments", "cursor");
}

export async function scan(api, target, since) {
  await verifyAccount(api, target);
  const posts = await pages(api, "inbox/comments", { accountId: target.accountId, minComments: 1, since }, "data", "nextCursor");
  const candidates = [], checked = new Set();
  let complete = posts.complete, comments = 0, other = 0;
  for (const post of posts.items) {
    checkedPost(post, target);
    const result = await thread(api, target, post.id);
    complete &&= result.complete;
    for (const comment of result.items) {
      const key = post.id + ":" + comment.id;
      if (checked.has(key)) continue;
      checked.add(key); comments++;
      if (!eligible(comment, target)) { other++; continue; }
      candidates.push({ accountId: target.accountId, platform: target.platform, language: target.language,
        postId: post.id, commentId: comment.id, message: comment.message, commentHash: hash(comment.message) });
    }
  }
  return { complete, posts: posts.items.length, comments, other, candidates };
}

export async function reply(api, target, draft, since) {
  if (draft.accountId !== target.accountId || draft.platform !== target.platform ||
      draft.language !== target.language || !safeId(draft.postId) || !safeId(draft.commentId) ||
      typeof draft.reply !== "string" || !draft.reply.trim() || draft.reply.length > 500 ||
      !/^[a-f0-9]{64}$/.test(draft.commentHash ?? "")) failure("invalid-draft");
  const current = await scan(api, target, since);
  if (!current.complete) failure("incomplete-scan");
  const match = current.candidates.find(x => x.postId === draft.postId && x.commentId === draft.commentId &&
      x.commentHash === draft.commentHash);
  if (!match) return { status: "skipped-stale-or-already-replied" };
  // Recheck immediately before a single write. Never blindly retry an ambiguous write.
  const fresh = await thread(api, target, draft.postId);
  const comment = fresh.items.find(x => x.id === draft.commentId);
  if (!fresh.complete || !eligible(comment, target) || hash(comment.message) !== draft.commentHash)
    return { status: "skipped-stale-or-already-replied" };
  const body = { accountId: target.accountId, commentId: draft.commentId, message: draft.reply.trim() };
  const key = hash(target.accountId + ":" + draft.postId + ":" + draft.commentId);
  const receipt = await api("inbox/comments/" + encodeURIComponent(draft.postId), {}, body, key);
  if (receipt.success !== true || receipt.data?.isReply !== true || !safeId(receipt.data?.commentId))
    failure("unconfirmed-write-no-retry");
  const readback = await thread(api, target, draft.postId);
  const verified = readback.items.some(x => x.id === draft.commentId &&
    x.replies?.some(y => y.id === receipt.data.commentId && y.from?.isOwner === true));
  return { status: verified ? "verified" : "accepted-readback-unconfirmed", replyId: receipt.data.commentId };
}

export async function main(args = process.argv.slice(2), env = process.env) {
  const mode = args[0] ?? "--summary";
  const ci = env.GITHUB_ACTIONS === "true";
  if (!["--summary", "--local-collect", "--local-reply"].includes(mode) ||
      (ci && mode !== "--summary")) failure("mode-not-authorized");
  const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const drafts = mode === "--local-reply" ? JSON.parse(fs.readFileSync(args[1], "utf8")) : [];
  if (!Array.isArray(drafts) || drafts.length > 20) failure("invalid-draft-batch");
  const routes = targets(canonical, env);
  if (drafts.some(d => !routes.some(t => t.accountId === d.accountId))) failure("unknown-draft-account");
  const seenDrafts = new Set();
  for (const d of drafts) {
    const k = d.accountId + ":" + d.postId + ":" + d.commentId;
    if (seenDrafts.has(k)) failure("duplicate-draft");
    seenDrafts.add(k);
  }
  const report = [];
  for (const target of routes) {
    try {
      const route = zernioRoute(target.language, env, target.platform, target.accountId);
      const api = (...parameters) => request(route.secret, ...parameters);
      if (mode === "--local-reply") {
        for (const draft of drafts.filter(x => x.accountId === target.accountId)) {
          try { report.push({ accountId: target.accountId, commentId: draft.commentId, ...await reply(api, target, draft, since) }); }
          catch { report.push({ accountId: target.accountId, commentId: draft.commentId, status: "blocked-or-uncertain-no-retry" }); }
        }
      } else {
        const result = await scan(api, target, since);
        report.push({ accountId: target.accountId, platform: target.platform, language: target.language,
          status: result.complete ? "scanned" : "partial", posts: result.posts, comments: result.comments,
          skippedOrReview: result.other, candidates: mode === "--summary" ? result.candidates.length : result.candidates });
      }
    } catch { report.push({ accountId: target.accountId, platform: target.platform, language: target.language, status: "blocked" }); }
  }
  // In Actions this is aggregate-only; no raw comment text, sender or comment IDs.
  console.log(JSON.stringify(report, null, 2));
  if (report.some(x => !["scanned", "verified", "skipped-stale-or-already-replied"].includes(x.status))) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error("Comment operation blocked; no automatic retry."); process.exitCode = 1; });
}
