// Small shared helpers of the studio. Nothing here knows a product or a provider.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readJson } from "../publication-control.mjs";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const sha = (x) => createHash("sha256").update(x).digest("hex");
export const hash = (x) => sha(JSON.stringify(x));
/** One clip belongs to one renderer version and one exact shot. */
export const shotKey = (base, shot) => hash([base, shot]);
export const read = (file) => readJson(path.join(root, file));
export const fileHash = (file) => sha(fs.readFileSync(file));
export const norm = (text) =>
  text
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/[^\p{L}\p{N}]/gu, "");
export function check(ok, why) {
  if (!ok) throw Error(why);
}
export const durationMs = (file) =>
  Math.round(
    1000 *
      Number(
        execFileSync(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "csv=p=0",
            file,
          ],
          { encoding: "utf8" },
        ),
      ),
  );
export function publicFile(rel) {
  check(
    /^generated\/[a-z0-9/_-]+\.(webp|mp3)$/i.test(rel),
    "generated asset required",
  );
  const file = fs.realpathSync(path.join(root, "public", rel));
  check(
    file.startsWith(path.join(root, "public", "generated") + path.sep),
    "asset path outside generated",
  );
  return file;
}
/** A recognizer may let two words overlap. A caption leaves when the next begins. */
export const clipOverlaps = (words) =>
  words.map((w, i) => {
    const next = words[i + 1]?.startMs ?? Infinity;
    return next > w.startMs && next < w.endMs ? { ...w, endMs: next } : w;
  });
export function checkWords(narration, words, duration) {
  check(
    words.length &&
      norm(words.map((w) => w.text).join(" ")) === norm(narration),
    "transcript mismatch",
  );
  for (const [i, w] of words.entries())
    check(
      norm(w.text) &&
        Number.isInteger(w.startMs) &&
        Number.isInteger(w.endMs) &&
        w.startMs >= (words[i - 1]?.startMs ?? 0) &&
        w.endMs > w.startMs &&
        w.endMs <= duration + 40,
      "invalid measured cue " + i,
    );
}
