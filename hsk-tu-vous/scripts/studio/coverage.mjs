import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
export function latestCoverage(root, asOf) {
  const cutoff = new Date(asOf);
  const day = cutoff.toISOString().slice(0, 10);
  const dir = join(root, "content/feedback/reports");
  if (!existsSync(dir)) return null;
  for (const file of readdirSync(dir)
    .filter((f) => /^accounts-.*\.json$/.test(f))
    .sort()
    .reverse()) {
    if (file.slice(9, 19) > day) continue;
    const {
      asOf: at,
      channels,
      history,
      coverage,
    } = JSON.parse(readFileSync(join(dir, file), "utf8"));
    if (Date.parse(at) <= +cutoff)
      return { asOf: at, channels, history, coverage };
  }
  return null;
}
export function incompleteAccounts(report, asOf) {
  const cutoff = new Date(asOf).getTime();
  if (!Number.isFinite(cutoff)) throw new RangeError("Invalid coverage cutoff");
  return new Set(
    report?.channels
      .filter(
        (c) => c.state !== "ok" || cutoff - Date.parse(report.asOf) > 7 * 864e5,
      )
      .map((c) => c.accountId) ?? [],
  );
}
