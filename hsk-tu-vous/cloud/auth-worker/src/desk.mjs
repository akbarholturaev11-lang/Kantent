// The object ETag fences concurrent changes. The private lease key fences stale
// holders even when one OAuth client runs several agents with the same name.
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
const id = z.string().uuid();
export const briefSchema = z.strictObject({
  lane: z.enum(["hsk-ai", "shop", "professional", "owner"]),
  language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z]{2,8})?$/),
  platform: slug,
  topic: short,
  style: short,
  brief: z.string().trim().max(3500).optional(),
  requestId: slug,
  targetWeek: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && date.getUTCDay() === 1;
  }).optional(),
});
const evidence = z.string().trim().min(1).max(3500);
const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("claim"), holder: slug, role: z.enum(roles) }),
  ...["checkpoint", "finish", "block", "release"].map((op) =>
    z.strictObject({ op: z.literal(op), lease: id, note: evidence }),
  ),
  z.strictObject({ op: z.literal("retry"), note: short }),
]);
const prefix = "studio/desk/";
const duration = 20 * 60 * 1000;
const demand = (ok) => {
  if (!ok) throw Error("desk_conflict");
};
export function view(task, now = Date.now()) {
  const { lease, ...out } = task;
  return {
    ...out,
    ...(lease ? { holder: lease.holder, until: lease.until } : {}),
    state: lease && lease.until <= now ? "expired" : task.state,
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
) {
  const key = prefix + slug.parse(requestId);
  const object = await bucket.get(key);
  const task = await object.json();
  demand(task.revision === revision && task.state !== "complete");
  const act = command.parse(action);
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
    entry.holder = act.holder;
    task.lease = {
      id: crypto.randomUUID(),
      holder: act.holder,
      until: now + duration,
    };
    task.state = "active";
  } else {
    if (act.op === "retry") demand(task.state === "blocked");
    else demand(task.lease?.id === act.lease && task.lease.until > now);
    entry.note = act.note;
    if (act.op === "checkpoint") task.lease.until = now + duration;
    else {
      delete task.lease;
      task.state = act.op === "block" ? "blocked" : "ready";
      if (act.op === "finish") {
        const next = roles[roles.indexOf(task.role) + 1];
        if (next) task.role = next;
        else task.state = "complete";
      }
    }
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
export async function listTasks(bucket, { requestId, cursor, role } = {}) {
  if (requestId)
    return view(
      await (await bucket.get(prefix + slug.parse(requestId))).json(),
    );
  const page = await bucket.list({ prefix, cursor, delimiter: "/", limit: 20 });
  const rows = await Promise.all(
    page.objects.map(async (o) => {
      const { brief, state, role, revision, changedAt, generation } = view(
        await (await bucket.get(o.key)).json(),
      );
      return {
        requestId: brief.requestId,
        ...(brief.targetWeek ? { targetWeek: brief.targetWeek } : {}),
        lane: brief.lane,
        language: brief.language,
        platform: brief.platform,
        state,
        role,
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
    "Read current specialist, lease expiry and checkpoints. Page by cursor.",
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
    "Claim the current role, checkpoint to renew, finish with handoff, release, block or retry. Always send the last revision.",
    z.strictObject({
      requestId: slug,
      revision: z.number().int().positive(),
      action: command,
    }),
    (args) => advance(bucket, args),
    write,
  );
}
