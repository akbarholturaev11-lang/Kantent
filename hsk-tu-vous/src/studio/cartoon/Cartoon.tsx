import {
  actorAt,
  lensAt,
  project,
  propAt,
  settle,
  type Actor,
  type Stage,
} from "../../../scripts/studio/performance.mjs";
import { FONT, HANZI_FONT, LIVE, clamp01 } from "../../live-event/theme";
import { Cast, type Kind } from "../train/Cast";
import type { PropSpec, Scene, Shot } from "../Stage";
import { Page } from "./Page";
import { Backdrop, Front } from "./Places";
import { PropArt } from "./Props";
import { HumanCast } from "./HumanCast";
import { isSerialHuman } from "../../../scripts/studio/serial-cast.mjs";

// A single object in front is large, a pair shares the width.
const frontScale = (spec: PropSpec, pair: boolean) =>
  spec.capture
    ? 2.45
    : ["timer", "tone"].includes(spec.kind)
      ? pair
        ? 1.16
        : 1.34
      : pair
        ? 1.28
        : 1.62;
// Paws rest on a flat page, but reach behind an object that stands up.
const flat = (spec: PropSpec) => spec.kind === "notebook" || spec.flat;

function Mark({ actor, f }: { actor: Actor; f: number }) {
  const { fx, side, s, age } = actor,
    [x, y] = actor.head;
  const r = 34 * s,
    pop = clamp01((age - 3) / 9);
  if (!fx || !pop) return null;
  if (fx === "sweat")
    return (
      <path
        transform={`translate(${x - side * r * 0.86} ${y - r * 0.5 + 26 * ((age % 34) / 34)}) scale(${pop})`}
        d="M0 -30Q25 4 0 14Q-25 4 0 -30Z"
        fill="#8fdcf3"
        stroke="#2f6d8c"
        strokeWidth="5"
        opacity={1 - ((age % 34) / 34) * 0.55}
      />
    );
  if (fx === "dots")
    return (
      <g>
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            cx={x + side * (r * 0.7 + i * 26)}
            cy={y - r * 1.02 - i * 21}
            r={(7 + i * 5) * pop * (0.9 + 0.1 * Math.sin(f * 0.2 + i))}
            fill="#fff8e4"
            stroke="#3a2230"
            strokeWidth="5"
          />
        ))}
      </g>
    );
  const lines = fx === "shock" ? [-52, -26, 0, 26, 52] : [-46, 0, 46];
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${fx === "shock" ? 0 : side * 24})`}
      opacity={
        fx === "shock" ? clamp01((30 - age) / 8) : clamp01((38 - age) / 10)
      }
    >
      {lines.map((a) => (
        <path
          key={a}
          transform={`rotate(${a})`}
          d={`M0 ${-r * 1.12 - 8 * pop}V${-r * 1.12 - (fx === "shock" ? 50 : 36) * pop}`}
          stroke={fx === "shock" ? "#ffdf7e" : "#fff2ba"}
          strokeWidth="13"
          strokeLinecap="round"
        />
      ))}
    </g>
  );
}

const artFor = (
  a: Actor,
  layer: "body" | "arms",
  f: number,
  cinematic = false,
) =>
  isSerialHuman(a.id) ? (
    <HumanCast actor={a} f={f} layer={layer === "body" ? "body" : "hands"} />
  ) : (
    <Cast
      id={a.id as Kind}
      f={f}
      x={a.x}
      y={a.y}
      s={a.s}
      // The crane is drawn in profile, everybody else faces the lens.
      face={a.id === "crane" && a.side < 0 ? -1 : 1}
      walk={a.walk}
      distance={a.distance}
      tilt={a.tilt * (a.id === "crane" && a.side < 0 ? -1 : 1)}
      nod={a.nod * (a.id === "crane" && a.side < 0 ? -1 : 1)}
      look={a.look * (a.id === "crane" && a.side < 0 ? -0.6 : 1)}
      up={a.up}
      crouch={a.crouch}
      eyesClosed={a.eyes}
      expression={a.expr}
      voice={a.voice}
      cinematic={cinematic}
      seated={a.seated}
      back={a.back}
      gesture={a.gesture}
      gestureLeft={a.side < 0 && a.id !== "crane"}
      left={a.side > 0 || a.id === "crane" ? a.far : a.near}
      right={a.side > 0 || a.id === "crane" ? a.near : a.far}
      layer={layer}
    />
  );

export function Cartoon({
  shot,
  f,
  cast,
  image,
  stage,
  props = {},
}: Scene & { stage: Stage }) {
  // What was on screen just before leaves gradually, so no picture is cut away.
  const row = (stage.track as Shot[]).findIndex((s) => s.id === shot.id);
  const before = (stage.track as Shot[])[row - 1];
  const age = f - shot.from;
  // The previous speaker releases the line before the next word starts.
  const next = (stage.track as Shot[])[row + 1];
  const hasLine = (s?: Shot) => Boolean(s?.bubble || s?.think);
  const release = hasLine(next) ? clamp01(1 - (next.at - f) / 5) : 0;
  const step = (s?: Shot) =>
    s?.angle.startsWith("paper") ? s.angle.split(":")[1] : undefined;
  const page = step(shot),
    pageBefore = step(before);
  const melt = clamp01(age / 11),
    soft = melt * melt * (3 - 2 * melt);
  const pageShown = page
    ? pageBefore || !before
      ? 1
      : soft
    : pageBefore
      ? 1 - soft
      : 0;
  const lens = lensAt(stage, f, shot);
  const actors = cast
    .map((id) => actorAt(stage, id, f))
    .filter((a) => !a.absent);
  const items = Object.entries(props)
    .map(([id, spec]) => ({ id, spec, at: propAt(stage, id, f) }))
    .filter((p) => p.at && p.at.opacity > 0);
  const supporting = (a: Actor) => {
    const hands = new Set<"near" | "far">();
    for (const contact of Object.values(shot.contact ?? {}))
      if (contact.actor === a.id) hands.add(contact.hand ?? "near");
    for (const p of items.filter(
      (p) => p.at!.held && p.at!.spot.split(/[.:]/)[0] === a.id,
    )) {
      const part = p.at!.spot.split(/[.:]/)[1];
      hands.add(part === "far" ? "far" : "near");
      if (part === "both") hands.add("far");
    }
    return [...hands];
  };
  const draw = (p: (typeof items)[number]) => (
    <g
      key={p.id}
      transform={`translate(${p.at!.x} ${p.at!.y}) rotate(${p.at!.turn}) scale(${(p.spec.scale ?? 1) * p.at!.scale * (p.at!.front ? frontScale(p.spec, p.at!.pair) : (stage.scale / 6.35) * (p.spec.kind === "horse" ? 1.35 : 1))})`}
      opacity={p.at!.opacity}
    >
      <PropArt
        held={p.at!.held}
        spec={p.spec}
        f={f}
        age={p.at!.drawAge ?? p.at!.age}
        image={image}
        open={shot.shut === p.id ? 1 - 0.88 * settle(f - shot.at) : 1}
      />
    </g>
  );
  return (
    <>
      {pageShown < 1 && (
        <svg
          viewBox="0 0 1080 1920"
          width="1080"
          height="1920"
          style={{ position: "absolute", inset: 0, fontFamily: FONT }}
        >
          <g
            transform={`translate(507 975) scale(${lens.z}) translate(${-lens.x} ${-lens.y})`}
          >
            <Backdrop place={stage.location} f={f} shot={shot} />
            {items.filter((p) => p.spec.kind === "chair").map(draw)}
            {actors.map((a) => (
              <g key={a.id}>
                {artFor(a, "body", f, stage.cinematic)}
                {isSerialHuman(a.id) && (
                  <>
                    <HumanCast actor={a} f={f} layer="limbs" />
                    <HumanCast actor={a} f={f} layer="hands" />
                  </>
                )}
              </g>
            ))}
            <Front place={stage.location} f={f} tableY={stage.tableY} />
            {items
              .filter((p) => !p.at!.held && !p.at!.front && flat(p.spec))
              .map(draw)}
            {actors.map((a) => (
              <g key={a.id}>
                {isSerialHuman(a.id) &&
                  supporting(a).map((part) => (
                    <HumanCast
                      key={part}
                      actor={a}
                      f={f}
                      layer="limbs"
                      part={part}
                    />
                  ))}
                {items
                  .filter(
                    (p) =>
                      p.at!.held &&
                      p.at!.spot.startsWith(a.id) &&
                      p.spec.kind !== "chair",
                  )
                  .map(draw)}
                {isSerialHuman(a.id)
                  ? supporting(a).map((part) => (
                      <HumanCast
                        key={part}
                        actor={a}
                        f={f}
                        layer="hands"
                        part={part}
                      />
                    ))
                  : artFor(a, "arms", f, stage.cinematic)}
                {!stage.cinematic && !(a.fx === "dots" && shot.think) && (
                  <g opacity={a.fade}>
                    <Mark actor={a} f={f} />
                  </g>
                )}
              </g>
            ))}
            {items
              .filter(
                (p) =>
                  p.at!.held &&
                  !cast.some((id) => p.at!.spot.startsWith(id)) &&
                  p.spec.kind !== "chair",
              )
              .map(draw)}
            {items
              .filter(
                (p) =>
                  !p.at!.held &&
                  !p.at!.front &&
                  !flat(p.spec) &&
                  p.spec.kind !== "chair",
              )
              .map(draw)}
            {items.filter((p) => p.at!.front).map(draw)}
          </g>
        </svg>
      )}
      {pageShown > 0 && (
        <div style={{ position: "absolute", inset: 0, opacity: pageShown }}>
          <Page
            shot={page ? shot : before}
            f={f}
            kind={(page ?? pageBefore)!}
            after={page ? pageBefore : step((stage.track as Shot[])[row - 2])}
          />
        </div>
      )}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: stage.cinematic
            ? "linear-gradient(180deg,#16212b24,transparent 24%,transparent 67%,#182126b0 79%,#18212670 100%),radial-gradient(ellipse at 50% 45%,transparent 50%,#14222c30)"
            : "linear-gradient(180deg,#0c0b1d66,#15102833 15%,transparent 30%,transparent 65%,#150f20b8 73%,#150f2099 79%,#110b1f33 88%),radial-gradient(ellipse 82% 66% at 47% 50%,transparent 55%,#130c2470 100%)",
        }}
      />
      {before && !hasLine(shot) && age < 8 && (
        <Speech shot={before} f={f} stage={stage} lens={lens} leave={age / 8} />
      )}
      <Speech shot={shot} f={f} stage={stage} lens={lens} leave={release} />
      <Caption shot={shot} f={f} />
    </>
  );
}

function Speech({
  shot,
  f,
  stage,
  lens,
  leave = 0,
}: Pick<Scene, "shot" | "f"> & {
  stage: Stage;
  leave?: number;
  lens: ReturnType<typeof lensAt>;
}) {
  const age = f - shot.at,
    text = shot.bubble || shot.think;
  if (!text || age < 0) return null;
  const thought = !shot.bubble;
  const speaker = shot.voice ?? Object.keys(stage.marks)[0];
  const actor = actorAt(stage, speaker, f);
  const [hx, hy] = project(lens, actor.head);
  const crown = hy - 34 * stage.scale * lens.z;
  const size = shot.pinyin ? 74 : text.length > 15 ? 48 : 60;
  const letters = shot.pinyin || text;
  const wide =
    Math.max(
      shot.pinyin ? [...text].length * size : 0,
      letters.length * (shot.pinyin ? 25 : size * 0.6),
    ) + 92;
  const left = LIVE.layout.stageLeftPx,
    right = 1080 - LIVE.layout.stageRightPx;
  const width = Math.min(wide, right - left);
  const x = Math.min(
    right - width / 2,
    Math.max(left + width / 2, hx + actor.side * 30),
  );
  const height = shot.pinyin ? 170 : 104;
  const top = Math.max(334, Math.min(crown - height - 46, 1000));
  const pop = clamp01(age / 12) ** 0.6;
  const tail = Math.min(x + width / 2 - 70, Math.max(x - width / 2 + 70, hx));
  return (
    <div
      style={{
        position: "absolute",
        left: x - width / 2,
        top,
        width,
        height,
        transform: `scale(${(0.92 + 0.08 * pop) * (1 - 0.05 * leave)})`,
        transformOrigin: `${tail - x + width / 2}px ${height + 34}px`,
        opacity: Math.min(clamp01(age / 7), 1 - leave),
      }}
    >
      <svg
        width={width}
        height={height + 60}
        style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}
      >
        {thought ? (
          <g fill="#fffbec" stroke="#493033" strokeWidth="5">
            <circle cx={tail - x + width / 2} cy={height + 17} r="13" />
            <circle cx={tail - x + width / 2 - 5} cy={height + 43} r="7" />
          </g>
        ) : (
          <path
            d={`M${tail - x + width / 2 - 27} ${height - 6}L${tail - x + width / 2 - 4} ${height + 36}L${tail - x + width / 2 + 25} ${height - 6}Z`}
            fill="#fffbec"
            stroke="#493033"
            strokeWidth="5"
            strokeLinejoin="round"
          />
        )}
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          whiteSpace: "nowrap",
          background: "#fffbec",
          border: "5px solid #493033",
          borderRadius: thought ? 60 : 44,
          boxShadow: "0 9px 0 #43282140",
        }}
      >
        <div
          style={{
            fontFamily: /[㐀-鿿]/u.test(text) ? HANZI_FONT : FONT,
            fontSize: size,
            lineHeight: 1.14,
            fontWeight: 820,
            color: "#17364a",
          }}
        >
          {text}
        </div>
        {shot.pinyin && (
          <div
            style={{
              fontFamily: FONT,
              fontSize: 43,
              fontWeight: 750,
              color: "#a23720",
            }}
          >
            {shot.pinyin}
          </div>
        )}
      </div>
    </div>
  );
}

function Caption({ shot, f }: Pick<Scene, "shot" | "f">) {
  const page = shot.pages.find((p) => p.from <= f && f < p.to);
  if (!page) return null;
  const words = shot.words.filter(
    (w) =>
      w.frame >= page.from && w.frame < page.to && !/[㐀-鿿]/u.test(w.text),
  );
  const left = LIVE.layout.stageLeftPx;
  return (
    <div
      style={{
        position: "absolute",
        left,
        top: 1383,
        width: 1080 - left - LIVE.layout.stageRightPx,
        height: 127,
        display: "grid",
        placeItems: "center",
        textAlign: "center",
        fontFamily: FONT,
        fontSize: words.map((w) => w.text).join(" ").length > 36 ? 42 : 51,
        fontWeight: 760,
        letterSpacing: "-.018em",
        lineHeight: 1.14,
        color: "#fffcf2",
        textShadow: "0 2px 5px #152237,0 4px 12px #140e25",
      }}
    >
      <div>
        {words.map((w, i) => (
          <span
            key={i}
            style={{
              color:
                f >= w.frame && f < (words[i + 1]?.frame ?? shot.to)
                  ? "#ffdc81"
                  : undefined,
            }}
          >
            {w.text}{" "}
          </span>
        ))}
      </div>
    </div>
  );
}
