// Computed author checks for an independent script, and its place in the
// existing calendar. It proposes; it never moves a date or grants approval.
import fs from "node:fs";
import path from "node:path";
import { readJson } from "../publication-control.mjs";
import { digest } from "../ai-operations.mjs";

const HANZI = /[㐀-鿿]+/gu;
const letters = {
  ru: { yes: /[а-яё]/iu, no: /[ғӣқӯҳҷ]|[a-z]{4,}/iu },
  tg: { yes: /[ғӣқӯҳҷ]/iu, no: /[ыщ]|[a-z]{4,}/iu },
  uz: { yes: /[a-z]/iu, no: /[а-яёғӣқӯҳҷ]/iu },
};
const text = (b) => [b.opening, b.body, b.close].join(" ");
const plain = (t) => t.replace(/HSK|AI/gu, "");
export function calendarSlot(calendar, reference) {
  const item = calendar.items.find((i) => i.id === reference);
  if (item)
    return {
      queue: "calendar",
      id: item.id,
      date: item.date,
      status: item.status,
      contentType: item.contentType,
    };
  const expert = calendar.expertQueue?.items.find((i) => i.id === reference);
  return expert
    ? {
        queue: "expert",
        id: expert.id,
        date: expert.date,
        status: expert.status,
        contentType: "expert",
      }
    : null;
}
export function reviewBrief(
  brief,
  {
    siblings = [],
    source = null,
    calendar,
    cta = null,
    voice,
    today,
    selectedOpening,
    sourceErrors = [],
  },
) {
  const candidate = brief.opening;
  if (selectedOpening !== undefined) {
    brief = { ...brief, opening: selectedOpening };
    if (selectedOpening === brief.control)
      siblings = siblings.map((other) => ({
        ...other,
        opening: other.control,
      }));
  }
  const open = [...sourceErrors];
  const need = (ok, reason) => ok || open.push(reason);
  const own = text(brief),
    set = letters[brief.language];
  need(
    set.yes.test(own) && !set.no.test(plain(own.replace(HANZI, ""))),
    "language: another alphabet or language is mixed in",
  );
  need(candidate !== brief.control, "opening: repeats the control");
  need(
    (brief.actions?.length ?? 0) >= 4,
    "actions: fewer than four visible steps",
  );
  need(
    [
      brief.audience,
      brief.opening,
      brief.body,
      brief.close,
      ...(brief.actions ?? []),
    ].every((part) => typeof part === "string" && part.trim()),
    "script: incomplete local story",
  );
  // A translation keeps the sentence plan. Independent scripts differ in it.
  const shape = (b) =>
    text(b)
      .split(/[.!?…]+/u)
      .filter((s) => s.trim())
      .map((s) => s.trim().split(/\s+/).length);
  for (const other of siblings) {
    const a = shape(brief),
      b = shape(other);
    const same =
      a.length === b.length &&
      a.filter((n, i) => Math.abs(n - b[i]) <= 1).length >= a.length * 0.7;
    need(
      !same,
      `independence: follows the ${other.language} script sentence by sentence`,
    );
    need(
      digest(brief.actions) !== digest(other.actions),
      `independence: same actions as ${other.language}`,
    );
  }
  if (source) {
    const known = JSON.stringify(source);
    for (const phrase of new Set(own.match(HANZI) ?? []))
      need(
        known.includes(phrase),
        "facts: " + phrase + " is not in the verified source",
      );
  } else need(false, "facts: the verified source is missing");
  need(
    !/коммент|kommentga|шарҳ навис|директ|подпис|obuna|обуна/iu.test(own),
    "closing: a call to action is written into the script",
  );
  if (brief.type !== "expert")
    need(Boolean(cta), "closing: the local CTA lab has no approved text");
  const slot = calendarSlot(calendar, brief.reference);
  need(slot, "calendar: no matching slot, propose one for review");
  if (slot) {
    need(
      ["planned", "queued"].includes(slot.status),
      `calendar: ${slot.id} is already ${slot.status}, take the next free topic`,
    );
    need(
      !slot.date || slot.date >= today,
      "calendar: the slot date has passed",
    );
  }
  return {
    status: open.length ? "author-required" : "ready-for-human-review",
    open,
    slot,
    voice: voice === "approved" ? "ready" : "closed: " + voice,
    factVersion: source ? digest(source.learningFactSources ?? source) : null,
    scriptVersion: digest([
      brief.opening,
      brief.body,
      brief.close,
      brief.actions,
    ]),
    // Idiom and natural speech stay with a person who speaks the language.
    humanReview: ["idiom", "spoken rhythm", "local example"],
    calendarChanged: false,
    approval: null,
  };
}
export function sourceFor(root, brief) {
  const file =
    brief.type === "expert"
      ? path.join(root, "content/expert-videos-20261202.json")
      : path.join(root, "content/episodes", brief.reference + ".json");
  if (!fs.existsSync(file)) return null;
  const data = readJson(file);
  if (brief.type !== "expert") return data;
  const list = Array.isArray(data) ? data : (data.items ?? data.videos ?? []);
  return list.find((v) => v.id === brief.reference) ?? null;
}
