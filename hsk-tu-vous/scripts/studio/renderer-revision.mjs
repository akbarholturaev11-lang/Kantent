// A portable visual source identity: the Mac planner and Linux producer see
// the same code bytes. Speech keeps its separate narration/profile key.
import fs from "node:fs";
import path from "node:path";
import { fileHash, hash, root } from "./base.mjs";

export function rendererRevision(at = root) {
  const files = ["src", "scripts/studio"]
    .flatMap((dir) =>
      fs
        .readdirSync(path.join(at, dir), {
          recursive: true,
          withFileTypes: true,
        })
        .filter(
          (f) =>
            f.isFile() &&
            /\.(?:[cm]?js|tsx?|css|json|svg)$/.test(f.name) &&
            !/\.(?:test|spec)\./.test(f.name),
        )
        .map((f) =>
          path
            .relative(at, path.join(f.parentPath, f.name))
            .split(path.sep)
            .join("/"),
        ),
    )
    .sort();
  const inputs = [
    ...files,
    "package-lock.json",
    "remotion.config.ts",
    "content/visual-system.json",
  ];
  return hash(inputs.map((name) => [name, fileHash(path.join(at, name))]));
}
