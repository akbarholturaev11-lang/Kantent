// The three dated primary formats enter here after word alignment.
import fs from "node:fs";
import path from "node:path";
import {hash} from "./studio/base.mjs";
import {actorAt, lensAt, project} from "./studio/performance.mjs";
import {contentTypeOf} from "./studio/production.mjs";

const inserts = /^(?:prop|hand|paper):/;
const moving = new Set(["away", "race", "drive"]);
const reactions = new Set(["freeze", "stuck", "shrug", "understand", "cheer"]);
const CLOSE = "close:";

export function primaryFormat(episode) {
  // A platform can remove the last CTA without turning a lesson into a series.
  const format = contentTypeOf(episode.threadsNoVideoCta === true
    ? {...episode, endingPolicy: undefined}
    : episode);
  const declared = [episode.kind, episode.contentType, episode.contentIdentity?.type].filter(Boolean);
  if (
    episode.publishingStatus !== "pending-owner-review" ||
    !["lesson", "series-part", "advertisement"].includes(format) ||
    declared.some((type) => type !== format) ||
    episode.direction === "professional"
  )
    return null;
  return format;
}

/** Only use the storyboard's available camera alternatives. The room lens
 * already eases continuously between aims, including across clip boundaries. */
export function classroomCamera(plan, format) {
  if (
    plan?.direction !== "hsk-ai" ||
    plan.set !== "stage" ||
    !plan.stage ||
    !["lesson", "series-part"].includes(format)
  )
    return plan;
  const {track, fps} = plan;
  if (track.some((shot) => shot.scene)) return plan;
  const spots = {};
  const clear = track.map((shot) => {
    Object.assign(spots, shot.props);
    return (
      !inserts.test(shot.angle) &&
      !shot.contact &&
      !Object.values(shot.does).some((action) => action === "enter" || action === "leave") &&
      !Object.values(spots).some((spot) => String(spot).startsWith("front"))
    );
  });
  const angles = track.map((s) => s.angle);
  const canFollow = (i, angle) => {
    const s = track[i];
    const actor = angle.slice(CLOSE.length);
    return (
      clear[i] && s.choices.includes(angle) && (!s.voice || s.voice === actor) && !moving.has(s.does[actor])
    );
  };
  const series = format === "series-part";
  for (const [i, shot] of track.entries()) {
    if (!clear[i]) continue;
    const close = shot.choices.find((a) => a.startsWith(CLOSE));
    if (!close || !canFollow(i, close)) continue;
    const actor = close.slice(CLOSE.length);
    if (!series) {
      // A brief target phrase can share a move with its setup or its pause.
      // Avoid cropping the object or the partner's simultaneous demonstration.
      if (!shot.voice || !shot.bubble || shot.voice !== actor) continue;
      let first = i,
        last = i;
      const before = track[i - 1],
        after = track[i + 1];
      if (
        before?.title === shot.title &&
        canFollow(i - 1, close) &&
        ["call", "think", "wait"].includes(before.does[actor])
      )
        first--;
      const pause = after?.title === shot.title && ["listen", "wait", "rest"].includes(after.does[actor]);
      if (canFollow(i + 1, close) && (angles[i + 1] === close || pause)) last++;
      if (track[last].to - track[first].from >= fps) angles.fill(close, first, last + 1);
    } else {
      // Play a turn and the speaker's line as one shot. A silent reaction
      // belongs to the same exchange, even when the following question is short.
      const next = track[i + 1];
      const reaction = reactions.has(shot.does[actor]);
      const leadsLine = next?.voice === actor && next.title === shot.title && canFollow(i + 1, close);
      const last = leadsLine ? i + 1 : i;
      const held = track[last].to - shot.from;
      if (held < fps && angles[i - 1] !== close) continue;
      // Stay with a reaction into the next line instead of briefly pulling
      // back between two views of the same actor.
      if (leadsLine || shot.voice || (reaction && (angles[i - 1] === close || held >= fps * 1.5)))
        angles.fill(close, i, last + 1);
    }
  }
  // The lens carries velocity across turns. When the next speaker is still
  // off screen at the first word, let the preceding shot show both actors.
  const aims = track.map((s, i) => ({...s, angle: angles[i]}));
  const room = {...plan.stage, track: aims};
  for (const [i, shot] of aims.entries()) {
    if (!i || !shot.voice) continue;
    const previous = aims[i - 1];
    if (
      !previous.angle.startsWith(CLOSE) ||
      previous.angle === CLOSE + shot.voice ||
      !previous.choices.includes("wide")
    )
      continue;
    const f = shot.at;
    const [x] = project(lensAt(room, f, shot), actorAt(room, shot.voice, f).head);
    if (x < 160 || x > 900) {
      previous.angle = "wide";
      angles[i - 1] = "wide";
    }
  }
  if (track.every((s, i) => s.angle === angles[i])) return plan;
  // A new angle affects the lens at subsequent cues. Keep the serialized room
  // and the episode in sync and invalidate the relevant shot contexts.
  let context = null;
  const edited = track.map((s, i) => {
    if (!context && angles[i] === s.angle) return s;
    context = hash([s.context, context, angles[i]]);
    return {...s, angle: angles[i], context};
  });
  return {...plan, track: edited, stage: {...plan.stage, track: edited}};
}

// A marked product capture has a measured aim in original pixel coordinates.
// Keep the actual capture dimensions for aligning the highlight during motion.
export async function productFocus(plan, root) {
  for (const scene of plan.scenes) {
    if (scene.cta) continue;
    for (const event of scene.events) {
      const {type, image, crop, ring, marked} = event.stage;
      if (
        type !== "screen" ||
        !crop ||
        !ring ||
        !marked ||
        event.steps.length ||
        ![crop.x, crop.y, crop.width, crop.height, ring.x, ring.y, ring.width, ring.height].every(
          Number.isFinite,
        ) ||
        Math.min(crop.x, crop.y) < 0 ||
        Math.min(ring.width, ring.height) <= 0 ||
        ring.x < crop.x ||
        ring.y < crop.y ||
        ring.x + ring.width > crop.x + crop.width ||
        ring.y + ring.height > crop.y + crop.height ||
        crop.x + crop.width > crop.sourceWidth ||
        !/^promo-captures\/[a-z]{2}\/[a-z0-9_-]+\.png$/iu.test(image)
      )
        continue;
      const start = Math.max(event.cueFrame, event.from + Math.round(plan.fps / 3));
      const duration = Math.min(Math.round(plan.fps * 0.6), Math.floor((event.to - start) / 2));
      if (duration < plan.fps / 3) continue;
      const file = await fs.promises.open(path.join(root, "public", image), "r");
      try {
        const header = Buffer.alloc(24);
        const {bytesRead} = await file.read(header, 0, 24, 0);
        if (
          bytesRead !== 24 ||
          header.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
          header.readUInt32BE(16) !== crop.sourceWidth
        )
          continue;
        const height = header.readUInt32BE(20);
        if (crop.y + crop.height > height) continue;
        event.screenFocus = {start, duration, height};
      } finally {
        await file.close();
      }
    }
  }
}
