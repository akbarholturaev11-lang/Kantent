import {recommendSkillsFromCatalog} from "./skill-router-core.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function loadSkillCatalog(root = DEFAULT_ROOT) {
  return JSON.parse(fs.readFileSync(path.join(root, "content/skill-catalog.json"), "utf8"));
}

export function registeredSkills(root = DEFAULT_ROOT) {
  return new Map(Object.entries(loadSkillCatalog(root).skills).map(([name, item]) => [name, item.route]));
}

export function recommendSkills(task, {existingEngine = "unknown", root = DEFAULT_ROOT} = {}) {
  return recommendSkillsFromCatalog(loadSkillCatalog(root), task, {existingEngine});
}
