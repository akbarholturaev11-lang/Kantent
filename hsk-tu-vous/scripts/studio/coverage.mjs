import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
export function latestCoverage(root, asOf) {
  const dir = join(root, "content/feedback/reports");
  if (!existsSync(dir)) return null;
  for (const file of readdirSync(dir)
    .filter((f) => /^accounts-.*\.json$/.test(f))
    .sort()
    .reverse()) {
    if (file.slice(9, 19) > asOf.toISOString().slice(0, 10)) continue;
    const {
      asOf: at,
      channels,
      history,
      coverage,
    } = JSON.parse(readFileSync(join(dir, file), "utf8"));
    if (Date.parse(at) <= +asOf)
      return { asOf: at, channels, history, coverage };
  }
  return null;
}
export function incompleteAccounts(report, asOf) {
  return new Set(
    report?.channels
      .filter(
        (c) => c.state !== "ok" || +asOf - Date.parse(report.asOf) > 7 * 864e5,
      )
      .map((c) => c.accountId) ?? [],
  );
}
