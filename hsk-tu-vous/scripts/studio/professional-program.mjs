// The RU special accounts have their own two slots. Never change the lesson
// calendar, a booked post or a paid Expert source when revising a script.
import { weekOf } from "./cloud/keys.mjs";
import { read, hash, check, norm } from "./base.mjs";
import { SERIAL_CAST, SERIAL_ALIASES, serialVoiceFor } from "./serial-cast.mjs";
import { rendererRevision } from "./renderer-revision.mjs";

const program = () => read("content/studio/professional-program.json");
export const programId = (id) =>
  /^expert-(?:serial|practice)-[0-9]{3}$/.test(id ?? "");
export const programVisualReview = () =>
  program().visualReview ?? { status: "unreviewed" };
const dayMs = 86400000;
export function slotsFor(config, date) {
  const special = config.dailyProgram;
  const normal = { slot: "expert", time: config.preferredShanghaiTime };
  if (!special || date < special.start) return [normal];
  check(
    config.language === "ru" &&
      config.scheduleMode === "independent" &&
      special.time !== normal.time,
    "invalid independent Expert slots",
  );
  const day =
    (Date.parse(date + "T00:00:00Z") -
      Date.parse(special.start + "T00:00:00Z")) /
    dayMs;
  check(Number.isInteger(day) && day >= 0, "invalid program date");
  const season = program();
  const serial = season.episodes[day],
    practice = season.practice[day];
  return [
    {
      slot: "serial",
      time: special.time,
      episodeId: serial?.id ?? null,
      title: serial?.title ?? null,
      scriptReady: !!serial?.beats,
    },
    {
      ...normal,
      episodeId: practice?.id ?? null,
      sourceId: practice?.source ?? null,
      scriptReady: !!practice?.beats,
    },
  ];
}

export function professionalBrief(id) {
  if (!programId(id)) return null;
  const season = program();
  const isSerial = id.startsWith("expert-serial-");
  const list = isSerial ? season.episodes : season.practice;
  const part = list.find((p) => p.id === id);
  check(part?.beats?.length >= 3, "professional script required for " + id);
  const { title, beats } = part;
  if (!isSerial) {
    check(/^expert-100day-\d{3}$/.test(part.source), "missing Expert source");
    const draft = part.sourceKind === "editorialDraft.ru";
    const original = draft
      ? read("content/expert-videos-20261202.json").items.find(
          (e) => e.id === part.source,
        )?.editorialDraft?.ru
      : read("content/episodes/" + part.source + ".json");
    check(
      original &&
        (draft || original.id === part.source) &&
        hash(original) === part.sourceRevision,
      "review revised Expert source",
    );
  }
  const scenes = beats.map(([narration], index) => ({
    id: "beat-" + (index + 1),
    narration,
  }));
  const spoken = scenes.map((s) => s.narration).join(" ");
  check(
    !/напиши(?:те)?|комментари|скину ссылку|подпиши|в описании|перейди по/iu.test(
      spoken,
    ),
    "description CTA cannot be spoken",
  );
  if (!isSerial)
    check(
      /HSK AI/u.test(scenes.at(-1).narration) &&
        spoken.match(/HSK AI/gu)?.length === 1,
      "one practical product close required",
    );
  const caption = [
    isSerial ? season.name + " · " + part.part + " · " + title : title,
    part.description,
    isSerial ? season.disclosure : null,
    season.reply,
  ]
    .filter(Boolean)
    .join("\n\n");
  const episode = {
    id,
    kind: "expert",
    languageCode: "ru-RU",
    title,
    caption,
    scenes,
    endingPolicy: "no-cta",
    sourceRevision: part.sourceRevision ?? null,
  };
  const cast = part.staging?.cast ?? [
    "panda",
    ...new Set(beats.map((beat) => beat[5] ?? "rabbit")),
  ];
  if (isSerial)
    check(
      cast.every(
        (actor) =>
          SERIAL_ALIASES[actor] || SERIAL_CAST.some((c) => c.id === actor),
      ),
      "unknown serial role",
    );
  const props = {};
  const words = [];
  const shots = beats.map(
    ([line, lead, other, angle, placement, actor = "rabbit"]) => {
      const tokens = line.split(/\s+/u).filter(norm);
      check(tokens.length > 0, "empty beat");
      const cue = tokens.slice(0, 3).join(" ");
      const start = words.length;
      words.push(...tokens.map(norm));
      const match = cue.split(/\s+/u).map(norm);
      let occurrence = 0;
      for (let i = 0; i <= start; i++)
        if (match.every((x, j) => words[i + j] === x)) occurrence++;
      for (const key of Object.keys(placement ?? {})) {
        check(Object.hasOwn(season.props, key), "missing prop " + key);
        props[key] = season.props[key];
      }
      return {
        idea: "story",
        cue,
        occurrence,
        angle,
        does: { panda: lead, [actor]: other },
        props: placement ?? {},
      };
    },
  );
  const story = {
    id,
    set: "stage",
    direction: "professional",
    language: "ru",
    location: part.staging?.location ?? part.location ?? "desk",
    cast,
    props: part.staging ? { ...props, ...part.staging.props } : props,
    ideas: {
      story: {
        cause: scenes[0].narration,
        action: part.description,
        effect: scenes.at(-1).narration,
      },
    },
    shots: part.staging?.shots ?? shots,
  };
  if (isSerial) {
    const person = (id) => SERIAL_ALIASES[id] ?? id;
    const place = (value) =>
      String(value)
        .split(":")
        .map((s, i, parts) =>
          i === 0 || (i === 1 && parts[0] === "floor") ? person(s) : s,
        )
        .join(":");
    story.presentation = "professional-serial";
    story.characterRevision = hash(SERIAL_CAST);
    story.rendererRevision = rendererRevision();
    story.cast = cast.map(person);
    // Lock each spoken beat to its character's one-time season voice and merge
    // consecutive same-speaker beats into natural continuous speech turns.
    const speechTurns = [];
    for (const beat of beats) {
      const speaker = beat[6] ? person(beat[6]) : "akbar";
      const voice = serialVoiceFor(speaker);
      const text = beat[0];
      const prev = speechTurns.at(-1);
      if (prev && prev.speaker === speaker && prev.voiceName === voice.voiceName) {
        prev.text += " " + text;
      } else {
        speechTurns.push({ speaker, voiceName: voice.voiceName, text });
      }
    }
    check(
      speechTurns.map((t) => t.text).join(" ") === spoken,
      "speech turns must exactly cover episode narration",
    );
    story.speechTurns = speechTurns;
    story.shots = story.shots.map((s) => ({
      ...s,
      angle: s.angle
        .split(":")
        .map((v, i) =>
          i === 1 && ["close", "hand"].includes(s.angle.split(":")[0])
            ? person(v)
            : v,
        )
        .join(":"),
      does: Object.fromEntries(
        Object.entries(s.does ?? {}).map(([k, v]) => [person(k), v]),
      ),
      props: Object.fromEntries(
        Object.entries(s.props ?? {}).map(([k, v]) => [k, place(v)]),
      ),
      ...(s.voice ? { voice: person(s.voice) } : {}),
      ...(s.contact
        ? {
            contact: Object.fromEntries(
              Object.entries(s.contact).map(([k, v]) => [
                k,
                { ...v, actor: person(v.actor) },
              ]),
            ),
          }
        : {}),
      ...(s.scene
        ? {
            scene: {
              ...s.scene,
              cast: s.scene.cast.map(person),
              marks: Object.fromEntries(
                Object.entries(s.scene.marks ?? {}).map(([k, v]) => [
                  person(k),
                  v,
                ]),
              ),
            },
          }
        : {}),
    }));
  }
  return { story, episode };
}
export function programIds(week) {
  const season = program();
  const { dailyProgram } = read(
    "content/publication-destinations.json",
  ).expertDuplicateDestinations;
  return [season.episodes, season.practice].flatMap((list) =>
    list.flatMap((part, index) => {
      const date = new Date(Date.parse(dailyProgram.start) + index * dayMs);
      return part.beats && (!week || weekOf(date) === week) ? [part.id] : [];
    }),
  );
}

// Account-specific proposals may never fall back to the other half of a day.
// A newly written caption invalidates a previous proposal.
export function programTime(config, date, id, caption) {
  if (!programId(id)) return null;
  const slots = slotsFor(config, date);
  const slot = slots.find((s) => s.episodeId === id);
  check(slot?.scriptReady, "missing or wrong daily Expert episode");
  check(
    professionalBrief(id).episode.caption === caption,
    "review the exact program caption",
  );
  return date + "T" + slot.time + ":00+08:00";
}

// A program request and its direct story ID resolve to the same review order.
export function programSelection({
  lane,
  language,
  week,
  storyId,
  trial,
  programDate,
  programSlot,
}) {
  if (!programDate && !programSlot && !programId(storyId)) return null;
  check(
    lane === "professional" && language === "ru" && !trial,
    "expected a single RU Professional program",
  );
  const cfg = read(
    "content/publication-destinations.json",
  ).expertDuplicateDestinations;
  const season = program();
  let date = programDate;
  let slot = programSlot;
  if (storyId) {
    check(
      !date && !slot && programId(storyId),
      "select a story or a program slot",
    );
    slot = storyId.startsWith("expert-serial-") ? "serial" : "expert";
    const day = (
      slot === "serial" ? season.episodes : season.practice
    ).findIndex((p) => p.id === storyId);
    check(day >= 0, "unknown program story");
    date = new Date(
      Date.parse(cfg.dailyProgram.start + "T00:00:00Z") + day * dayMs,
    )
      .toISOString()
      .slice(0, 10);
  }
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(date ?? "") &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().slice(0, 10) === date &&
      weekOf(date) === week,
    "program date must be in the requested week",
  );
  const row = slotsFor(cfg, date).find((x) => x.slot === slot);
  check(row?.scriptReady, "daily script required");
  return {
    storyId: row.episodeId,
    slot,
    scheduledFor: date + "T" + row.time + ":00+08:00",
    accounts: Object.entries(cfg.platforms).map(([platform, spec]) => ({
      platform,
      account: spec.account,
    })),
  };
}
