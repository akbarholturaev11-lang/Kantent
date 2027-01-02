// Turns an authored story and its measured words into a shot-by-shot plan.
import { groupTimedCaptions } from "../caption-utils.mjs";
import { voiceEnvelope } from "../live-event-render.mjs";
import { check, clipOverlaps, hash, norm, publicFile, read } from "./base.mjs";
import { stageOf } from "./performance.mjs";
import { castForStory, independentSerial } from "./serial-cast.mjs";
import { stageSounds, trainSounds } from "./sound.mjs";
import { calmAngles, checkStory, readShot } from "./storyboard.mjs";

const policy = read("content/visual-system.json").liveEventMotion;
const trainRoles = {
  "keyi-ma-seat-20270102": ["panda", "rabbit", "crane"],
  "buhaoyisi-sanhao-seat-20270103": ["panda", "crane"],
};
const angles = ["wide", "reverse", "speaker", "insert"];
const actions =
  "board seat approach ask wait smile reply invite drop turn sit depart arrive claim doubt challenge wave reach draw lift sorry courtesy point three sign explain soften check four laugh apology leave home".split(
    " ",
  );
export function cueIndex(words, cue, occurrence) {
  const target = cue.split(/\s+/u).map(norm);
  const hits = [];
  for (let i = 0; i < words.length; i++) {
    const match = target.every((v, j) => {
      if (!v) return false;
      const text = words[i + j]?.text ?? "";
      if (norm(text) === v) return true;
      // A measured token can contain a whole Chinese utterance. The first
      // clause shares its onset. Never infer timing for an interior clause.
      return (
        j === target.length - 1 &&
        /\p{Script=Han}/u.test(v) &&
        norm(text.split(/[，。！？；：、,!?]/u, 1)[0]) === v
      );
    });
    if (match) hits.push(i);
  }
  check(
    occurrence === undefined
      ? hits.length === 1
      : Number.isInteger(occurrence) &&
          occurrence > 0 &&
          hits.length >= occurrence,
    "missing or ambiguous cue: " + cue,
  );
  return hits[(occurrence ?? 1) - 1];
}
export function locate(words, cue, occurrence) {
  return words[cueIndex(words, cue, occurrence)].startMs;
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
  const castList = castForStory(
    story,
    read("content/characters/hsk-ai-characters.json").characters,
  );
  if (set === "stage") checkStory(story);
  check(
    ["stage", "train"].includes(set) &&
      shots.length &&
      (set === "stage" ||
        (language === "uz" &&
          direction === "hsk-ai" &&
          !!trainRoles[story.id] &&
          hash(cast) === hash(trainRoles[story.id]))) &&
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
  const classic = (
    [cue, angle, action, title, bubble, pinyin, occurrence],
    i,
  ) => {
    const at = Math.round((locate(take.words, cue, occurrence) * fps) / 1000);
    check(
      actions.includes(action) && angles.includes(angle) && title,
      "missing stage " + action,
    );
    const choices = [angle, angle === "wide" ? "speaker" : "wide"];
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
  };
  const onCue = (row) =>
    Math.round((locate(take.words, row.cue, row.occurrence) * fps) / 1000);
  const rows =
    set === "stage" && !independentSerial(story)
      ? calmAngles(
          shots,
          shots.map((row, i) => (i ? onCue(row) : 0)),
        )
      : shots;
  const track = rows.map((row, i) => {
    if (set !== "stage") return classic(row, i);
    const shot = readShot(row, story, camera[i]);
    const at = onCue(row);
    // A pose and the lens start from what came before, so an earlier edit
    // renews this clip.
    const context = hash([
      story.location,
      story.marks,
      rows
        .slice(0, i + 1)
        .map((s, k) => [
          s.cue,
          s.does,
          s.props,
          s.scene,
          s.contact,
          camera[k] ?? s.angle,
        ]),
    ]);
    return {
      id: String(i),
      at,
      from: i ? at : 0,
      ...shot,
      continuity,
      context,
    };
  });
  if (set === "train") {
    check(
      new Set(track.map((s) => s.action)).size === track.length,
      "duplicate train action",
    );
    const marks = Object.fromEntries(track.map((s) => [s.action, s.at]));
    const details = cast.includes("rabbit")
      ? { release: "qo‘yadi", bag: "sumkasini", crane: "Turna" }
      : { number: "to‘rtinchi", pocket: "chiqarib", nod: "yumshoq" };
    for (const [role, cue] of Object.entries(details))
      marks[role] = Math.round((locate(take.words, cue) * fps) / 1000);
    if (marks.challenge !== undefined) {
      const pre = read("review/keyi-ma-seat-20270102/uz/episode.json");
      marks.join =
        pre.scenes.reduce((sum, s) => sum + s.durationFrames, 0) -
        Math.round((locate(pre.captions, "Poyezd qo‘zg‘aladi") * fps) / 1000);
    }
    const lenses = read("src/studio/train/framing.json");
    for (const [i, s] of track.entries()) {
      s.marks = marks;
      // The carriage lens is one continuous move. The platform is another place.
      s.path = track
        .slice(track[0].action === "board" && i ? 1 : 0, i + 1)
        .map((t) => ({ from: t.from, aim: lenses[t.action] }));
      if (i) {
        const { from, at, action, bubble, pinyin } = track[i - 1];
        s.before = { from, at, to: s.from, action, bubble, pinyin };
      }
    }
  }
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
    s.review = [Math.max(0, s.at - 1), s.at, Math.min(s.at + 24, s.to - 1)];
    s.words = clipOverlaps(take.words)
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
    ...(story.rendererRevision
      ? { rendererRevision: story.rendererRevision }
      : {}),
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
    ...(set === "train" && { sound: trainSounds(track[0].marks, frames) }),
    ...(set === "stage" && {
      stage: stageOf({ ...story, track }),
      sound: stageSounds(stageOf({ ...story, track }), frames),
    }),
    audioSha256: take.audioSha256,
    scriptHash: hash(take.narration),
    source: hash(take.liveEvents),
  };
}
