import {privatePreparationRenderOptions} from "./cloud-private-preparation.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { liveEventActive, liveEventPolicy } from "./live-event-plan.mjs";
import { languageFromCode } from "./language-context.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hanzi = /^\p{Script=Han}{1,8}$/u;
const clean = (text) => String(text ?? "").replace(/\s+/gu, " ").trim();
const displayTitle = (text, languageCode) => {
  const trimmed = clean(text);
  return languageCode === "ru-RU" ? trimmed.replace(/[\u0300\u0301]/gu, "") : trimmed;
};
const artName = /^[a-z][a-z0-9-]{1,40}$/;
const lessonArt = (id, name) => `lesson-art/${id}/${name}.jpg`;
const STAGE_SPOTLIGHT = {
  dark: "#3B82F6", night: "#2F5BD8", blue: "#2F6BFF", sky: "#38BDF8",
  red: "#EF4444", green: "#22C55E", warm: "#E9A916", purple: "#8B5CF6",
  light: "#60A5FA", brand: "#E9A916",
};

function splitHookTension(headline, languageCode) {
  const full = displayTitle(headline, languageCode);
  if ([...full].length <= 18) return { kicker: undefined, title: full };
  for (const sep of [", но ", ", а ", " — ", " - ", ": "]) {
    const idx = full.lastIndexOf(sep);
    if (idx >= 6 && idx + sep.length < full.length - 3) {
      return {
        kicker: full.slice(0, idx).trim(),
        title: full.slice(idx + sep.length).trim(),
      };
    }
  }
  return { kicker: undefined, title: full };
}

/** Pick one real scene and one compact teaching contrast, never a CTA. */
export function planVideoCover(episode) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(episode.id ?? ""))
    throw new Error("Invalid cover episode ID.");
  const scenes = episode.scenes.filter((scene) => scene.kind !== "cta");
  const illustrations = scenes.flatMap(scene => (scene.motionBeats ?? [])
    .map(beat => beat.visual?.illustration).filter(Boolean));
  const imagesOf = (ill) => Array.isArray(ill?.images) && ill.images.every(name => artName.test(name))
    ? ill.images.map(name => lessonArt(episode.id, name)) : [];
  const pair = illustrations.find(ill => ill.layout === "pair" && imagesOf(ill).length === 2);
  const sceneArt = illustrations.find(ill => ill.layout !== "pair" && imagesOf(ill).length);
  const promoArt = scenes.map(s => s.promoVisual?.assetPath)
    .find(src => /^public\/promo-art\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:jpg|png)$/u.test(src ?? ""));
  if(episode.kind==="expert"){
    const shot=scenes[0]?.expertShots?.[0];
    const hookSplit = splitHookTension(scenes[0]?.headline, episode.languageCode);
    const mainTitle = displayTitle(episode.coverTitle || episode.title, episode.languageCode);
    const title = episode.coverTitle ? mainTitle
      : (mainTitle && [...mainTitle].length <= 28 && [...clean(scenes[0]?.headline)].length > 28 ? mainTitle : hookSplit.title || mainTitle);
    if(!title||!shot||!/^lesson-art\/[a-z0-9-]+\/[a-z0-9-]+\.jpg$/.test(shot.assetPath)||!shot.assetPath.startsWith("lesson-art/"+episode.id+"/"))throw Error("Expert cover requires a registered opening frame");
    return {
      title,
      ...(episode.coverKicker ? { kicker: displayTitle(episode.coverKicker, episode.languageCode) } : {}),
      terms:[],images:[],background:shot.assetPath,pandaMood:null,
    };
  }
  const isPromo = episode.kind === "advertisement";
  const headline = displayTitle(episode.coverTitle || (isPromo ? episode.title : scenes[0]?.headline), episode.languageCode);
  const title = headline && [...headline].length <= 52 ? headline : displayTitle(episode.title, episode.languageCode);
  if (!title) throw new Error("Cover requires a title in the episode language.");

  const cardGroups = scenes.map(s => [...new Set((s.cards ?? [])
    .map(card => clean(card.hanzi)).filter(text => hanzi.test(text)))]);
  const comparison = cardGroups.find(group => group.length === 2 && group.every(text => [...text].length <= 4));
  const primary = cardGroups.flat().find(Boolean) ?? scenes.flatMap(s => (s.motionBeats ?? [])
    .map(beat => clean(beat.visual?.hanzi))).find(text => hanzi.test(text));
  const terms = isPromo ? [] : comparison ?? (primary ? [primary] : []);
  const images = pair ? imagesOf(pair) : sceneArt ? imagesOf(sceneArt) : [];
  const background = imagesOf(sceneArt)[0] ?? (promoArt ? promoArt.slice(7) : images[0]) ?? null;
  return {
    ...(episode.coverKicker ? { kicker: displayTitle(episode.coverKicker, episode.languageCode) } : {}),
    title, terms, images: pair ? images : [], background,
    pandaMood: !isPromo && (images.length > 0 || terms.length > 0)
      ? (pair ? "dismissive" : title.endsWith("?") ? "talk" : "proud")
      : null };
}

function eventReactionMood(event) {
  const states = (event.steps ?? []).map((s) => s.set?.state).filter(Boolean);
  if (states.some((st) => ["spilled", "wrong", "missing", "missing-x", "crossed", "confused"].includes(st))) return "wrong";
  if (event.cast?.id === "panda" && event.cast?.mood) return event.cast.mood;
  const moodChange = event.cast?.moods?.find((m) => ["wrong", "dismissive", "one-heart", "talk"].includes(m.mood));
  if (moodChange) return moodChange.mood;
  if (event.mood === "red") return "wrong";
  return null;
}

function eventStageState(event) {
  return (event.steps ?? []).map((s) => s.set?.state).filter(Boolean).at(-1) ?? event.stage?.state;
}

const SCENE_PLACE_COVER_OBJECT = {
  cafe: "cup",
  taxi: "car",
  station: "train",
  desk: "open-book",
  street: "shop",
};

function stripDuplicateHanziTerms(title, terms) {
  if (!title || !Array.isArray(terms) || !terms.length) return terms;
  const normalizedTitle = clean(title);
  // If every Hanzi tag is already written verbatim inside the title, drop redundant pills.
  const allInsideTitle = terms.every((term) => {
    const pure = clean(term).replace(/^✕\s*/u, "");
    return pure.length > 0 && normalizedTitle.includes(pure);
  });
  return allInsideTitle ? [] : terms;
}

async function resolveLiveEventCoverVisual(episode, plan, publicDir) {
  const lang = languageFromCode(episode.languageCode);
  let track = episode.liveEvents ?? null;
  try {
    track = JSON.parse(await fs.readFile(path.join(root, "content", "live-events", `${episode.id}.${lang}.json`), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const authoredCover = track?.cover ?? episode.cover;
  if (authoredCover && typeof authoredCover === "object") {
    const { kicker, title, hanzi: coverHanzi, badIndex, mood, cast, stage } = authoredCover;
    const spotlight = STAGE_SPOTLIGHT[mood ?? "dark"] ?? STAGE_SPOTLIGHT.dark;
    if (title) plan.title = displayTitle(title, episode.languageCode);
    if (kicker) plan.kicker = displayTitle(kicker, episode.languageCode);
    if (Array.isArray(coverHanzi) && coverHanzi.length) {
      plan.terms = stripDuplicateHanziTerms(plan.title, coverHanzi.map(clean).filter(Boolean));
    }
    if (Number.isInteger(badIndex) && plan.terms.length > badIndex) plan.badTermIndex = badIndex;
    if (cast?.mood) plan.pandaMood = cast.mood;
    if (stage?.type === "object" && stage.kind) {
      plan.coverVisual = {
        objectKind: stage.kind,
        ...(stage.state ? { stageState: stage.state } : {}),
        ...(Array.isArray(stage.chars) ? { chars: stage.chars } : {}),
        spotlight,
      };
    } else if (stage?.type === "book") {
      plan.coverVisual = {
        objectKind: "open-book",
        ...(stage.state ? { stageState: stage.state } : {}),
        ...(Array.isArray(stage.chars) ? { chars: stage.chars } : {}),
        spotlight,
      };
    } else if (stage?.type === "screen" && stage.image) {
      await fs.access(path.join(publicDir, stage.image));
      plan.screenCard = { image: stage.image, crop: stage.crop ?? null };
      plan.spotlight = spotlight;
    } else if (stage?.type === "scene" && SCENE_PLACE_COVER_OBJECT[stage.place]) {
      // Render a clean native vector prop instead of cropping a duplicate video frame.
      plan.coverVisual = {
        objectKind: SCENE_PLACE_COVER_OBJECT[stage.place],
        spotlight,
      };
    } else if (stage) {
      // Never fall back to cropping a duplicate text/hanzi/link video screenshot onto an authored cover.
      plan.coverVisual = { spotlight };
    }
    if (!plan.pandaMood && episode.kind !== "advertisement") plan.pandaMood = "wrong";
    return;
  }
  if (!track) return;
  const hookEvents = track.scenes?.[episode.scenes[0]?.id] ?? [];
  const otherEvents = episode.scenes.filter((s) => s.kind !== "hook" && s.kind !== "cta").flatMap((s) => track.scenes?.[s.id] ?? []);
  const events = [...hookEvents, ...otherEvents];
  if (!events.length) return;
  if (!plan.kicker && [...plan.title].length > 20 && hookEvents[0]?.headline) {
    const split = splitHookTension(hookEvents[0].headline, episode.languageCode);
    if (split.kicker) { plan.kicker = split.kicker; plan.title = split.title; }
  }
  if (episode.kind === "advertisement") {
    const screenEvent = events.find((e) => e.stage?.type === "screen" && typeof e.stage?.image === "string");
    if (screenEvent) {
      await fs.access(path.join(publicDir, screenEvent.stage.image));
      plan.screenCard = { image: screenEvent.stage.image, crop: screenEvent.stage.crop ?? null };
      plan.spotlight = STAGE_SPOTLIGHT[screenEvent.mood] ?? STAGE_SPOTLIGHT.dark;
    }
  }
  const dramaticObject = events.find((e) => e.stage?.type === "object" && typeof e.stage?.kind === "string" && eventReactionMood(e));
  const objectEvent = dramaticObject ?? events.find((e) => e.stage?.type === "object" && typeof e.stage?.kind === "string");
  const chatEvent = !plan.terms.length
    ? events.find((e) => e.stage?.type === "chat" && Array.isArray(e.stage?.messages) &&
      e.stage.messages.some((m) => /[\p{Script=Han}]/u.test(m?.text ?? "") && [...clean(m.text)].length <= 8))
    : null;
  const chatLine = chatEvent?.stage?.messages?.find((m) => /[\p{Script=Han}]/u.test(m?.text ?? "") && [...clean(m.text)].length <= 8)?.text;
  const hanziEvent = !plan.terms.length ? events.find((e) => e.stage?.type === "hanzi" && e.stage?.text) : null;
  const linkEvent = !plan.terms.length ? events.find((e) => e.stage?.type === "link" && e.stage?.left?.hanzi && e.stage?.right?.hanzi) : null;
  if (linkEvent && !plan.terms.length) plan.terms = [linkEvent.stage.left.hanzi, linkEvent.stage.right.hanzi];
  if (!plan.screenCard && (objectEvent || chatLine || hanziEvent)) {
    const focalEvent = objectEvent ?? chatEvent ?? hanziEvent;
    const state = objectEvent ? eventStageState(objectEvent) : undefined;
    plan.coverVisual = {
      ...(objectEvent ? { objectKind: objectEvent.stage.kind, ...(state ? { stageState: state } : {}) }
        : chatLine && !plan.terms.length ? { hanziBubble: clean(chatLine) }
        : hanziEvent ? { hanziBubble: clean(hanziEvent.stage.text) } : {}),
      spotlight: STAGE_SPOTLIGHT[focalEvent?.mood] ?? STAGE_SPOTLIGHT.dark,
    };
  }
  const inferredMood = events.map(eventReactionMood).find(Boolean);
  if (episode.kind !== "advertisement") {
    plan.pandaMood = inferredMood ?? plan.pandaMood ?? (plan.terms.length === 2 ? "dismissive" : plan.title.endsWith("?") ? "talk" : "proud");
  } else if (!plan.pandaMood && events.some((e) => e.cast?.id === "panda")) {
    plan.pandaMood = inferredMood ?? events.find((e) => e.cast?.id === "panda")?.cast?.mood ?? "proud";
  }
}

const digest = bytes => createHash("sha256").update(bytes).digest("hex");

export async function verifyVideoCover(filename, expectedHash) {
  if (!/^[a-f0-9]{64}$/u.test(expectedHash ?? ""))
    throw new Error("Missing cover hash. Generate and review the cover again.");
  const actual = digest(await fs.readFile(filename));
  if (actual !== expectedHash) throw new Error("Review cover changed. Generate and review it again.");
  return actual;
}

/** Resolve cover background/assets, using native stage vectors or a safe stage frame for live-event episodes. */
export async function prepareCoverPlan(episode, publicDir = path.join(root, "public")) {
  const plan = planVideoCover(episode);
  let liveMotion = null;
  const isLiveMotion = async () => {
    if (liveMotion === null) {
      const visualSystem = JSON.parse(await fs.readFile(path.join(root, "content", "visual-system.json"), "utf8"));
      liveMotion = liveEventActive(episode, liveEventPolicy(visualSystem));
    }
    return liveMotion;
  };
  if (plan.background) {
    try {
      await fs.access(path.join(publicDir, plan.background));
    } catch (error) {
      if (error.code === "ENOENT" && await isLiveMotion()) plan.background = null;
      else throw error;
    }
  }
  for (const asset of new Set([plan.background, ...plan.images].filter(Boolean)))
    await fs.access(path.join(publicDir, asset));
  if (!plan.background && !plan.images.length && await isLiveMotion()) {
    await resolveLiveEventCoverVisual(episode, plan, publicDir);
  }
  return plan;
}

/** Render a still through the same bundled browser used for production video. */
export async function renderVideoCover({ episode, video, output }) {
  const plan = await prepareCoverPlan(episode);
  const work = await fs.mkdtemp(path.join(path.dirname(output), ".cover-"));
  const run = (executable, args) => {
    const proc = spawnSync(executable, args, { cwd: root, encoding: "utf8" });
    if (proc.error) throw proc.error;
    if (proc.status !== 0) throw new Error("Cover render failed: " + (proc.stderr || proc.stdout || executable).slice(-2500));
  };
  try {
    if (!plan.background && !plan.coverVisual && !plan.screenCard) {
      // Sample at 28% into the teaching scene (never 50%, which hits the mid-scene crossfade of 2-event scenes).
      const scene = episode.scenes.find(s => s.kind !== "hook" && s.kind !== "cta") ?? episode.scenes[0];
      const start = (scene.startMs ?? 0) / 1000;
      const end = (scene.endMs ?? (start + 1) * 1000) / 1000;
      const frame = path.join(work, "context.jpg");
      run("ffmpeg", ["-nostdin", "-v", "error", "-ss", String(start + (end - start) * 0.28), "-i", video,
        "-frames:v", "1", "-vf", "crop=iw:ih*0.30:0:ih*0.285,scale=900:-2", frame]);
      plan.frameData = "data:image/jpeg;base64," + (await fs.readFile(frame)).toString("base64");
    }
    const props = path.join(work, "props.json");
    await fs.writeFile(props, JSON.stringify(plan));
    const temp = path.join(work, "cover.jpg");
    const browser = process.env.HSK_REMOTION_BROWSER_EXECUTABLE;
    run(path.join(root, "node_modules", ".bin", "remotion"), [
      "still", "src/cover-entry.tsx", "HSKAI-Cover", temp, "--props", props,
      "--image-format", "jpeg", "--jpeg-quality", "95", "--log", "error",
      ...(browser ? ["--browser-executable", browser] : []),
      ...privatePreparationRenderOptions().filter(x=>x!=='--concurrency=2'),
    ]);
    const bytes = await fs.readFile(temp);
    if (bytes.length < 8000 || bytes[0] !== 0xff || bytes[1] !== 0xd8)
      throw new Error("Cover export is not a valid JPEG.");
    await fs.rename(temp, output);
    return { cover: output, coverSha256: digest(bytes) };
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}
