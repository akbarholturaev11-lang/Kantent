// The object ETag fences concurrent changes. The private lease key fences stale
// holders even when one OAuth client runs several agents with the same name.
import { orderReview } from "./weekly-reviews.mjs";
import { z } from "zod";
export const roles = [
  "research",
  "writer",
  "director",
  "render",
  "qa",
  "media",
  "outcomes",
];
const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/);
const short = z.string().trim().min(1).max(240);
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const id = z.string().uuid();
const stageStatusSchema = z.enum(["working", "blocked", "approval-pending"]);
const costUsdSchema = z.number().min(0).max(1000).nullable();
const missingCreativeSchema = z.array(short).min(1).max(16);
export const briefSchema = z.strictObject({
  lane: z.enum(["hsk-ai", "shop", "professional", "owner"]),
  language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z]{2,8})?$/),
  platform: slug,
  topic: short,
  style: short,
  brief: z.string().trim().max(3500).optional(),
  requestId: slug,
  targetWeek: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((value) => {
      const date = new Date(value + "T00:00:00Z");
      return (
        Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value &&
        date.getUTCDay() === 1
      );
    })
    .optional(),
});
const evidence = z.string().trim().min(1).max(3500);
const handoffMeta = {
  outputDigest: sha256.optional(),
  costUsd: costUsdSchema.optional(),
  error: short.optional(),
  nextAction: short.optional(),
  stageStatus: stageStatusSchema.optional(),
  missingCreative: missingCreativeSchema.optional(),
};
const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("claim"), holder: slug, role: z.enum(roles) }),
  ...["checkpoint", "finish", "block", "release"].map((op) =>
    z.strictObject({ op: z.literal(op), lease: id, note: evidence, ...handoffMeta }),
  ),
  z.strictObject({
    op: z.literal("retry"),
    note: short,
    nextAction: short.optional(),
  }),
  z.strictObject({
    op: z.literal("return-to-director"),
    note: short,
    error: short.optional(),
    nextAction: short.optional(),
  }),
  z.strictObject({
    op: z.literal("return-to-author"),
    lease: id,
    note: evidence,
    missingCreative: missingCreativeSchema,
    error: short.optional(),
    nextAction: short.optional(),
  }),
  z.strictObject({
    op: z.literal("queue-render"),
    lease: id,
    source: z.string().regex(/^story:[a-f0-9]{64}$/),
    decision: sha256,
    note: evidence,
    outputDigest: sha256.optional(),
    costUsd: costUsdSchema.optional(),
    nextAction: short.optional(),
  }),
]);
const prefix = "studio/desk/";
const duration = 20 * 60 * 1000;
const demand = (ok) => {
  if (!ok) throw Error("desk_conflict");
};
function defaultStageStatus(task, effectiveState) {
  if (effectiveState === "blocked" || effectiveState === "expired")
    return "blocked";
  if (
    effectiveState === "complete" ||
    task.role === "qa" ||
    task.role === "media"
  )
    return "approval-pending";
  return "working";
}
function defaultNextAction(task, effectiveState) {
  if (effectiveState === "complete") return "await-owner-decision";
  if (effectiveState === "expired") return "reclaim-" + task.role;
  if (effectiveState === "blocked") return "resolve-blocker-and-retry";
  if (effectiveState === "active") return "complete-" + task.role;
  return "claim-" + task.role;
}
function buildRoleLedger(task, effectiveState) {
  const ledger = {};
  for (const ev of task.history ?? []) {
    if (!ev?.role) continue;
    const prev = ledger[ev.role] ?? {
      holder: null,
      until: null,
      outputDigest: null,
      costUsd: null,
      error: null,
      nextAction: null,
      stageStatus: null,
      missingCreative: [],
      lastOp: null,
      at: null,
    };
    ledger[ev.role] = {
      holder: ev.holder ?? prev.holder,
      until: ev.until ?? (ev.op === "claim" || ev.op === "checkpoint" ? prev.until : null),
      outputDigest:
        ev.outputDigest !== undefined ? ev.outputDigest : prev.outputDigest,
      costUsd: ev.costUsd !== undefined ? ev.costUsd : prev.costUsd,
      error:
        ev.error !== undefined
          ? ev.error
          : ["finish", "queue-render", "retry"].includes(ev.op)
            ? null
            : prev.error,
      nextAction: ev.nextAction !== undefined ? ev.nextAction : prev.nextAction,
      stageStatus:
        ev.stageStatus !== undefined ? ev.stageStatus : prev.stageStatus,
      missingCreative:
        ev.missingCreative !== undefined
          ? ev.missingCreative
          : ev.op === "finish"
            ? []
            : prev.missingCreative,
      lastOp: ev.op,
      at: ev.at,
    };
  }
  if (task.role && task.lease) {
    const cur = ledger[task.role] ?? {
      holder: null,
      until: null,
      outputDigest: null,
      costUsd: null,
      error: null,
      nextAction: null,
      stageStatus: null,
      missingCreative: [],
      lastOp: null,
      at: null,
    };
    ledger[task.role] = {
      ...cur,
      holder: task.lease.holder,
      until: task.lease.until,
      stageStatus:
        effectiveState === "expired"
          ? "blocked"
          : (cur.stageStatus ?? defaultStageStatus(task, effectiveState)),
    };
  }
  return ledger;
}
export function view(task, now = Date.now()) {
  const { lease, ...out } = task;
  const effectiveState =
    lease && lease.until <= now ? "expired" : task.state;
  const last = task.history?.at(-1) ?? null;
  const stageStatus =
    effectiveState === "expired"
      ? "blocked"
      : (task.stageStatus ??
        last?.stageStatus ??
        defaultStageStatus(task, effectiveState));
  const nextAction =
    effectiveState === "expired"
      ? "reclaim-" + task.role
      : (task.nextAction ??
        last?.nextAction ??
        defaultNextAction(task, effectiveState));
  const roleLedger = buildRoleLedger(task, effectiveState);
  const currentLedger = task.role ? roleLedger[task.role] : null;
  return {
    ...out,
    ...(lease ? { holder: lease.holder, until: lease.until } : {}),
    state: effectiveState,
    stageStatus,
    nextAction,
    outputDigest:
      currentLedger?.outputDigest ?? last?.outputDigest ?? null,
    costUsd: currentLedger?.costUsd ?? last?.costUsd ?? null,
    error:
      effectiveState === "expired"
        ? "lease-expired"
        : (task.lastError ?? last?.error ?? null),
    roleLedger,
  };
}
export async function openTask(bucket, input, now = Date.now()) {
  const brief = briefSchema.parse(input);
  const key = prefix + brief.requestId;
  const item = {
    brief,
    revision: 1,
    generation: 0,
    state: "ready",
    role: brief.lane === "owner" ? "writer" : "research",
    history: [],
    changedAt: now,
    publication: false,
  };
  if (
    await bucket.put(key, JSON.stringify(item), {
      onlyIf: { etagDoesNotMatch: "*" },
    })
  )
    return view(item, now);
  const found = await (await bucket.get(key)).json();
  demand(JSON.stringify(found.brief) === JSON.stringify(brief));
  return view(found, now);
}
export async function advance(
  bucket,
  { requestId, revision, action },
  now = Date.now(),
  runner,
) {
  const key = prefix + slug.parse(requestId);
  const object = await bucket.get(key);
  const task = await object.json();
  demand(task.revision === revision && task.state !== "complete");
  const act = command.parse(action);
  // Only the authenticated factory may finish a scheduled render. A private
  // preparation grant alone can never add a source to the approved main tree.
  if (
    task.role === "render" &&
    task.renderOrder &&
    !["retry", "return-to-director"].includes(act.op)
  )
    demand(runner);
  const entry = {
    at: now,
    role: task.role,
    op: act.op,
    holder: task.lease?.holder,
  };
  if (act.op === "claim") {
    demand(
      ["ready", "expired"].includes(view(task, now).state) &&
        task.role === act.role,
    );
    task.generation++;
    if (runner) task.renderAttempts = (task.renderAttempts ?? 0) + 1;
    entry.holder = act.holder;
    task.lease = {
      id: crypto.randomUUID(),
      holder: act.holder,
      until: now + (runner ? 45 * 60000 : duration),
    };
    entry.until = task.lease.until;
    task.state = "active";
    task.stageStatus = "working";
    task.lastError = null;
    task.nextAction = "complete-" + task.role;
    entry.stageStatus = task.stageStatus;
    entry.nextAction = task.nextAction;
  } else {
    if (act.op === "return-to-director") {
      demand(
        task.role === "render" &&
          task.renderOrder &&
          ["ready", "blocked", "expired"].includes(view(task, now).state),
      );
      delete task.renderOrder;
      task.role = "director";
    } else if (act.op === "return-to-author") {
      demand(
        ["director", "qa"].includes(task.role) &&
          task.lease?.id === act.lease &&
          task.lease.until > now,
      );
      delete task.renderOrder;
      task.role = "writer";
    } else if (act.op === "retry") demand(task.state === "blocked");
    else demand(task.lease?.id === act.lease && task.lease.until > now);
    entry.note = act.note;
    if (act.outputDigest !== undefined) entry.outputDigest = act.outputDigest;
    if (act.costUsd !== undefined) entry.costUsd = act.costUsd;
    if (act.error !== undefined) entry.error = act.error;
    if (act.missingCreative !== undefined)
      entry.missingCreative = act.missingCreative;
    if (act.op === "checkpoint") {
      task.lease.until = now + duration;
      entry.until = task.lease.until;
      task.stageStatus = act.stageStatus ?? "working";
      task.nextAction = act.nextAction ?? "complete-" + task.role;
      if (act.error !== undefined) task.lastError = act.error;
    } else {
      delete task.lease;
      task.state = act.op === "block" ? "blocked" : "ready";
      if (act.op === "queue-render") {
        const { lane, language, targetWeek: week } = task.brief;
        demand(
          task.role === "director" &&
            ["hsk-ai", "professional"].includes(lane) &&
            ["ru", "tg", "uz"].includes(language) &&
            week,
        );
        task.renderAttempts = 0;
        task.renderOrder = {
          lane,
          language,
          week,
          source: act.source,
          decision: act.decision,
        };
      }
      if (act.op === "finish" || act.op === "queue-render") {
        const next = roles[roles.indexOf(task.role) + 1];
        if (next) task.role = next;
        else task.state = "complete";
      }
      task.stageStatus =
        act.op === "return-to-author"
          ? "blocked"
          : (act.stageStatus ?? defaultStageStatus(task, task.state));
      task.lastError =
        act.error ??
        (act.op === "return-to-author"
          ? "missing-creative:" + act.missingCreative.join("; ").slice(0, 200)
          : act.op === "block"
            ? act.note.slice(0, 240)
            : null);
      task.nextAction =
        act.nextAction ??
        (act.op === "return-to-author"
          ? "author-complete-missing-creative"
          : act.op === "return-to-director"
            ? "director-revise-order"
            : defaultNextAction(task, task.state));
    }
    entry.stageStatus = task.stageStatus;
    entry.nextAction = task.nextAction;
  }
  task.changedAt = now;
  task.revision++;
  task.history.push({ ...entry, generation: task.generation });
  // Keep a bounded active record, save overflow before the CAS (unreferenced
  // tails from a lost race are never used as job state).
  if (task.history.length > 32) {
    const archive = key + "/history/" + crypto.randomUUID();
    await bucket.put(
      archive,
      JSON.stringify({
        previous: task.archive,
        events: task.history.splice(0, 16),
      }),
    );
    task.archive = archive;
  }
  demand(
    await bucket.put(key, JSON.stringify(task), {
      onlyIf: { etagMatches: object.etag },
    }),
  );
  return {
    ...view(task, now),
    ...(act.op === "claim" ? { lease: task.lease.id } : {}),
  };
}
// Signed GitHub identity is checked by renderStore. Never expose the brief,
// OAuth lease, request text, or media through the factory endpoint.
export async function renderHandoff(
  bucket,
  requestId,
  op,
  decision,
  runner,
  now = Date.now(),
) {
  demand(
    ["claim", "finish", "block"].includes(op) &&
      /^gh-[0-9]+-[0-9]+$/.test(runner) &&
      /^[a-f0-9]{64}$/.test(decision),
  );
  const item = await bucket.get(prefix + slug.parse(requestId));
  if (!item) return { accepted: false };
  const task = await item.json();
  if (task.renderOrder?.decision !== decision || task.role !== "render")
    return { accepted: false };
  const act = (action) =>
    advance(
      bucket,
      { requestId, revision: task.revision, action },
      now,
      runner,
    );
  if (op === "claim") {
    if (task.lease?.holder === runner && task.lease.until > now)
      return { accepted: true, order: task.renderOrder };
    if (!["ready", "expired"].includes(view(task, now).state))
      return { accepted: false };
    await act({ op: "claim", holder: runner, role: "render" });
    return { accepted: true, order: task.renderOrder };
  }
  demand(task.lease?.holder === runner && task.lease.until > now);
  const result = await orderReview(bucket, task.renderOrder);
  const done = result.status === "technical-review";
  demand(done || op === "block");
  const resume =
    task.renderAttempts === 1 &&
    [
      "waiting",
      "script",
      "alignment",
      "direction",
      "rendering",
      "unavailable",
    ].includes(result.status);
  await act({
    op: done ? "finish" : resume ? "release" : "block",
    lease: task.lease.id,
    ...(done && /^[a-f0-9]{64}$/.test(result.sha256 ?? "")
      ? { outputDigest: result.sha256 }
      : {}),
    costUsd: null,
    ...(done ? {} : { error: "render-stopped:" + result.status }),
    stageStatus: done ? "approval-pending" : "blocked",
    nextAction: done
      ? "qa-review-master-and-speech"
      : resume
        ? "resume-next-scheduled-check"
        : "reconcile-voice-claim-before-retry",
    note: done
      ? "Verified master " +
        result.sha256 +
        " on " +
        runner +
        ". Check picture and speech before release."
      : "Stopped at " +
        result.status +
        " on " +
        runner +
        (resume
          ? ". Resume on the next scheduled check."
          : ". Reconcile any voice claim before retrying."),
  });
  return {
    accepted: true,
    role: done ? "qa" : "render",
    status: result.status,
  };
}

export async function listTasks(bucket, { requestId, cursor, role } = {}) {
  if (requestId)
    return view(
      await (await bucket.get(prefix + slug.parse(requestId))).json(),
    );
  const page = await bucket.list({ prefix, cursor, delimiter: "/", limit: 20 });
  const rows = await Promise.all(
    page.objects.map(async (o) => {
      const {
        brief,
        state,
        role,
        revision,
        changedAt,
        generation,
        holder,
        until,
        stageStatus,
        outputDigest,
        costUsd,
        error,
        nextAction,
      } = view(await (await bucket.get(o.key)).json());
      return {
        requestId: brief.requestId,
        ...(brief.targetWeek ? { targetWeek: brief.targetWeek } : {}),
        lane: brief.lane,
        language: brief.language,
        platform: brief.platform,
        state,
        stageStatus,
        role,
        ...(holder ? { holder, until } : {}),
        outputDigest,
        costUsd,
        error,
        nextAction,
        revision,
        changedAt,
        generation,
      };
    }),
  );
  return {
    rows: rows.filter((r) => !role || r.role === role),
    cursor: page.truncated ? page.cursor : null,
  };
}
export function registerDesk(mcp, env, read, write) {
  if (!env.ARTIFACTS || env.STUDIO_DESK !== "1") return;
  const bucket = env.ARTIFACTS;
  const tool = (name, description, inputSchema, fn, guard = read) =>
    mcp.registerTool(
      name,
      {
        description,
        inputSchema,
        annotations: {
          readOnlyHint: guard === read,
          destructiveHint: false,
          openWorldHint: false,
        },
      },
      guard(fn),
    );
  tool(
    "studio.tasks",
    "Read current specialist, lease expiry, output digest, cost, error, stage status, next action and checkpoints. Page by cursor.",
    z.strictObject({
      requestId: slug.optional(),
      cursor: z.string().max(2048).optional(),
      role: z.enum(roles).optional(),
    }),
    (args) => listTasks(bucket, args),
  );
  if (!write) return;
  tool(
    "studio.order",
    "Create an idempotent review brief. Use owner lane for a custom topic and style. No spend or posting.",
    briefSchema,
    (args) => openTask(bucket, args),
    write,
  );
  tool(
    "studio.work",
    "Claim the current role, checkpoint to renew, finish with handoff metadata (outputDigest, costUsd, error, nextAction, stageStatus), release, block, retry, return-to-author for missing creative work, or queue-render/return-to-director. Always send the last revision.",
    z.strictObject({
      requestId: slug,
      revision: z.number().int().positive(),
      action: command,
    }),
    (args) => advance(bucket, args),
    write,
  );
}
