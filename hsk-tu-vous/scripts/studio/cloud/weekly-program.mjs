// One Sunday run. Both social destinations share a private master per slot.
// The original run date pins retries to the same week, including on a rerun.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { check, read, root } from "../base.mjs";
import { professionalCoverage } from "../../professional-coverage.mjs";
import { programVisualReview } from "../professional-program.mjs";
import { planProduction } from "../production-control.mjs";
import { store } from "./factory-store.mjs";
import { inspectProduction } from "./receipt.mjs";

export function nextProgramWeek(createdAt) {
  const date = new Date(createdAt);
  check(Number.isFinite(+date), "original GitHub run date required");
  const local = new Date(+date + 8 * 3600000);
  check(local.getUTCDay() === 0, "expected Sunday in Shanghai");
  local.setUTCDate(local.getUTCDate() + 1);
  return local.toISOString().slice(0, 10);
}

export function weeklyProgram(
  week,
  records = read("content/feedback/publications.json").records,
  visualReview = programVisualReview(),
) {
  const config = read(
    "content/publication-destinations.json",
  ).expertDuplicateDestinations;
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(week) && new Date(week).getUTCDay() === 1,
    "Monday required",
  );
  const { rows } = professionalCoverage({ config, records, start: week });
  const entries = [];
  for (const row of rows.filter(
    (x) => x.platform === "instagram" && x.date >= config.dailyProgram.start,
  )) {
    const targets = rows.filter(
      (x) => x.date === row.date && x.slot === row.slot,
    );
    const entry = {
      date: row.date,
      slot: row.slot,
      episodeId: row.proposedId,
      scheduledFor: row.scheduledFor,
    };
    if (visualReview.status === "rejected") {
      entries.push({
        ...entry,
        status: "visual-format-rejected",
        reason: visualReview.reason,
      });
      continue;
    }
    const prior = records.some(
      (r) =>
        r.content?.id === row.proposedId &&
        targets.some(
          (t) => t.accountId === r.accountId && t.platform === r.platform,
        ) &&
        Date.parse(r.scheduledFor) !== Date.parse(row.scheduledFor),
    );
    if (prior) {
      entries.push({ ...entry, status: "reconcile" });
      continue;
    }
    const hold = targets.find(
      (t) => t.reason && t.reason !== "missing-reservation",
    );
    if (hold || targets.some((t) => t.status === "booked")) {
      entries.push({
        ...entry,
        status:
          hold?.reason ??
          (targets.every((t) => t.status === "booked")
            ? "booked"
            : "reconcile"),
      });
      continue;
    }
    try {
      const plan = planProduction({
        lane: "professional",
        language: "ru",
        week,
        programDate: row.date,
        programSlot: row.slot,
      });
      check(
        plan.maximumAdditionalCostMicros === 0 &&
          !plan.publication &&
          !plan.dispatched &&
          plan.episodeId === row.proposedId &&
          plan.calendar.scheduledFor === row.scheduledFor,
        "program changed",
      );
      entries.push({ ...entry, status: "planned", plan });
    } catch (error) {
      entries.push({ ...entry, status: "source-review", error: error.message });
    }
  }
  return entries;
}

export async function scanProgram(entries, inspect) {
  const ready = [];
  const result = [];
  for (const { plan, ...entry } of entries) {
    if (!plan) {
      result.push(entry);
      continue;
    }
    try {
      const receipt = await inspect(plan);
      check(
        receipt.id === plan.id && receipt.publication === false,
        "wrong order",
      );
      if (
        ["waiting", "script", "recorded", "measured", "rendering"].includes(
          receipt.status,
        )
      ) {
        ready.push({
          episodeId: entry.episodeId,
          week: plan.week,
          source: plan.source,
          decision: plan.decision,
          measured: ["measured", "rendering"].includes(receipt.status),
        });
        result.push({ ...entry, status: "pending" });
      } else
        result.push({
          ...entry,
          status:
            receipt.status === "technical-review"
              ? "technical-review"
              : "reconcile",
        });
    } catch (error) {
      result.push({
        ...entry,
        status: "inspection-failed",
        error: error.message,
      });
    }
  }
  return { ready, result };
}

function render(order) {
  execFileSync(
    process.execPath,
    ["scripts/studio/cloud/factory.mjs", "professional", order.week, "ru"],
    {
      cwd: root,
      stdio: "inherit",
      timeout: 40 * 60 * 1000,
      env: {
        ...process.env,
        STUDIO_SOURCE: order.source,
        STUDIO_DECISION: order.decision,
      },
    },
  );
  // The private master remains in R2. Restore its exact publication files on
  // this runner for the existing review and approval path.
  const plan = planProduction({
    lane: "professional",
    language: "ru",
    week: order.week,
    storyId: order.episodeId,
  });
  const args = [
    "scripts/studio/program-export.mjs",
    order.episodeId,
    plan.calendar.scheduledFor.slice(0, 10),
  ];
  execFileSync(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    timeout: 120000,
    env: process.env,
  });
}

export async function runProgram(orders, run = render) {
  const done = [];
  check(
    orders.length <= 14 &&
      new Set(orders.map((o) => o.episodeId)).size === orders.length &&
      new Set(orders.map((o) => o.week)).size <= 1,
    "expected a single non-repeating program week",
  );
  for (const order of orders) {
    try {
      const plan = planProduction({
        lane: "professional",
        language: "ru",
        week: order.week,
        storyId: order.episodeId,
      });
      check(
        plan.source === order.source &&
          plan.decision === order.decision &&
          plan.calendar,
        "stale order",
      );
      await run(order);
      done.push({ episodeId: order.episodeId, status: "technical-review" });
    } catch {
      done.push({ episodeId: order.episodeId, status: "production-failed" });
    }
  }
  return done;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [op, date] = process.argv.slice(2);
  if (op === "plan") {
    console.log(
      JSON.stringify(
        weeklyProgram(date).map(({ plan, ...row }) => ({
          ...row,
          decision: plan?.decision,
        })),
        null,
        2,
      ),
    );
  } else {
    const { GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, RUNNER_TEMP } = process.env;
    const file = RUNNER_TEMP + "/expert-week.json";
    if (op === "scan") {
      const weekly = read("content/weekly-autopilot.json");
      check(
        weekly.enabled &&
          weekly.fourthFormat.prepareDuringWeeklyRun &&
          weekly.fourthFormat.prepareLanguages.ru.active,
        "weekly Expert disabled",
      );
      const week = nextProgramWeek(date);
      const io = store("professional");
      const batch = await scanProgram(weeklyProgram(week), (plan) =>
        inspectProduction(io, plan),
      );
      fs.writeFileSync(file, JSON.stringify(batch));
      fs.appendFileSync(
        GITHUB_OUTPUT,
        "pending=" +
          (batch.ready.length > 0) +
          "\nalign=" +
          batch.ready.some((o) => !o.measured) +
          "\n",
      );
      console.log("Private program", week, "pending", batch.ready.length);
    } else if (op === "produce") {
      const batch = JSON.parse(fs.readFileSync(file, "utf8"));
      const finished = await runProgram(batch.ready);
      const summary = batch.result.map((row) => ({
        ...row,
        status:
          finished.find((r) => r.episodeId === row.episodeId)?.status ??
          row.status,
      }));
      const lines = summary.map((r) =>
        [r.scheduledFor, r.slot, r.episodeId ?? "—", r.status].join(" | "),
      );
      fs.appendFileSync(
        GITHUB_STEP_SUMMARY,
        [
          "## Professional RU · private review only",
          "Shanghai | Slot | Episode | Result",
          "---|---|---|---",
          ...lines,
          "",
        ].join("\n"),
      );
      for (const row of summary)
        if (!["technical-review", "booked"].includes(row.status)) {
          console.error(row.date, row.slot, row.status, row.error ?? "");
          process.exitCode = 1;
        }
    } else throw Error("expected plan, scan or produce");
  }
}
