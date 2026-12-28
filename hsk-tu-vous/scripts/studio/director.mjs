import { groupTimedCaptions } from "../caption-utils.mjs";
import {
  check,
  hash,
  norm,
  read,
  existingTake,
  shopItem,
  shopTake,
} from "./source.mjs";
import { assertActive } from "../ai-operations.mjs";
import { root, publicFile } from "./source.mjs";
import { voiceEnvelope } from "../live-event-render.mjs";
import { inspectAdvertisedPrice } from "../shop-factory/shop-qa-gates.mjs";
const policy = read("content/visual-system.json").liveEventMotion;
const angles = {
  cafe: ["wide", "speaker", "reverse", "insert"],
  desk: ["wide", "insert"],
};
const actions = {
  cafe: "finish call demand freeze coins bill listen speak serve option settle comment link stuck read understand repeat sort shelf think timer pick close combine".split(
    " ",
  ),
  desk: "overflow edge product locate center one two three margin result next retry".split(
    " ",
  ),
};
export function locate(words, cue, occurrence) {
  const target = cue.split(/\s+/u).map(norm);
  const hits = words.filter((_, i) =>
    target.every((v, j) => v && norm(words[i + j]?.text ?? "") === v),
  );
  check(
    occurrence === undefined
      ? hits.length === 1
      : Number.isInteger(occurrence) &&
          occurrence > 0 &&
          hits.length >= occurrence,
    "missing or ambiguous cue: " + cue,
  );
  return hits[(occurrence ?? 1) - 1].startMs;
}
export function shotSections(track, frames, fps) {
  return track.map((s, i) => ({
    startMs: s.words[0].startMs,
    endMs: track[i + 1]?.words[0].startMs ?? (frames * 1000) / fps,
    styleId: "pill",
  }));
}
export function direct(story, take, { camera = {} } = {}) {
  const { set, cast, props, shots, language, direction } = story;
  check(
    story.scriptHash === hash(take.narration),
    "script changed, review the storyboard",
  );
  const fps = take.liveEvents?.fps ?? 30;
  check(fps === 30, "unsupported timebase");
  const frames = take.frames ?? Math.ceil((take.audioDurationMs * fps) / 1000);
  const levels = take.audioSrc
    ? voiceEnvelope(publicFile(take.audioSrc), frames)
    : new Array(frames).fill(0);
  const castList = read("content/characters/hsk-ai-characters.json").characters;
  check(
    actions[set] &&
      shots.length &&
      cast.length === (set === "cafe" ? 2 : 1) &&
      cast.every((id) => castList.some((c) => c.id === id)) &&
      new Set(cast).size === cast.length,
    "invalid cast or environment",
  );
  check(
    Object.keys(camera).every((k) => shots[k]),
    "unknown shot",
  );
  const continuity = hash([
    set,
    cast,
    props,
    take.imageSha256,
    castList.filter((c) => cast.includes(c.id)),
  ]);
  const track = shots.map(
    ([cue, angle, action, title, bubble, pinyin, occurrence], i) => {
      const at = Math.round((locate(take.words, cue, occurrence) * fps) / 1000);
      check(
        actions[set].includes(action) && angles[set].includes(angle) && title,
        "missing stage " + action,
      );
      const choices = [
        ...new Set([
          angle,
          angle === "wide" ? (set === "desk" ? "insert" : "speaker") : "wide",
        ]),
      ];
      const cameraId = camera[i] ?? angle;
      check(choices.includes(cameraId), "invalid camera");
      return {
        id: String(i),
        cue,
        at,
        from: i ? at : 0,
        action,
        angle: cameraId,
        choices,
        title,
        bubble,
        pinyin,
        continuity,
      };
    },
  );
  for (const [i, s] of track.entries()) {
    s.to = track[i + 1]?.from ?? frames;
    check(
      s.at >= s.from &&
        s.at < s.to &&
        s.to - s.from >= policy.minEventFrames &&
        ((s.to - s.from) * 1000) / fps <= policy.maxEventHoldMs,
      "shot duration: " + s.cue,
    );
    s.speech = levels.slice(s.from, s.to);
    s.review = [Math.max(0, s.at - 1), s.at, Math.min(s.at + 12, s.to - 1)];
    s.words = take.words
      .map((w) => ({ ...w, frame: Math.round((w.startMs * fps) / 1000) }))
      .filter((w) => w.frame >= s.from && w.frame < s.to);
    check(s.words.length, "empty shot");
  }
  check(
    track.flatMap((s) => s.words).length === take.words.length,
    "caption coverage",
  );
  const style = read("content/visual-system.json").captions;
  const sections = shotSections(track, frames, fps);
  for (const [i, s] of track.entries()) {
    s.pages = groupTimedCaptions(s.words, {
      ...style,
      sections: [sections[i]],
    }).map((page) => ({
      from: Math.round((page.startMs * fps) / 1000),
      to: Math.round((page.endMs * fps) / 1000),
    }));
  }
  return {
    direction,
    language,
    id: story.id,
    canonicalSource: take.canonicalSource ?? null,
    durationTarget: take.targetDurationSec ?? null,
    set,
    cast,
    props,
    track,
    frames,
    fps,
    image: take.image ?? null,
    audioSha256: take.audioSha256,
    scriptHash: hash(take.narration),
    source: hash(take.liveEvents),
  };
}
export async function prepare(story, options = {}) {
  const { direction, language, id } = story;
  check(
    ["hsk-ai", "professional", "shop"].includes(direction),
    "unknown direction",
  );
  assertActive(root, language);
  let take;
  if (direction === "shop") {
    const snapshot = options.snapshot ?? read("review/studio/catalog.json");
    const item = shopItem(snapshot, id, language);
    check(
      story.scriptHash === hash(item.narration),
      "review new script before requesting audio",
    );
    check(
      /ErichKrause/iu.test(snapshot.productPayload.product.title_ru),
      "product shown differs from storyboard",
    );
    check(
      story.set === "desk" && item.formatId === "F07",
      "product treatment required",
    );
    check(
      inspectAdvertisedPrice(JSON.stringify(story.shots)).kind === "none",
      "evergreen cut contains a price",
    );
    check(
      story.cast.length === 1 &&
        story.cast[0] === "panda" &&
        story.shots.every(
          (row) =>
            actions.desk.includes(row[2]) &&
            norm(item.narration).includes(norm(row[0])),
        ),
      "review SHOP scene plan before speech",
    );
    const voice = await shopTake(item, options.freeVoice);
    take = {
      ...voice,
      image: snapshot.productImagePublicPath,
      imageSha256: item.imageSha256,
      liveEvents: { ...item.liveEvents, audioSha256: voice.audioSha256 },
      offer: item.offerBinding,
      targetDurationSec: item.targetDurationSec,
    };
  } else take = await existingTake(id, language, direction);
  if (direction !== "shop")
    check(
      take.canonicalSource === story.canonicalSource,
      "review updated product or lesson source",
    );
  return { plan: direct(story, take, options), take };
}
