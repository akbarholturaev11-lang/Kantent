import type {CSSProperties, ReactNode} from "react";
import {Img} from "remotion";
import {svgUri} from "../IllustratedLessonScene";
import {ACCENT, Badge, FONT, HANZI_FONT, clamp01, easeOut, pop, spring} from "./theme";
import {Train} from "./Objects";
import type {StageInput} from "./Stages";

/**
 * Scene stage (owner rule 2026-12-08, content/EDITING_SPEC.md#live-event-motion
 * item 12): the places a narration names — a taxi with its driver, a cafe
 * counter, a desk with a notebook, a street, a station — drawn as original flat
 * vector illustrations with HSK AI characters acting in them. Steps change what
 * happens on later words: `count` sends the next speech bubble, `marks` puts
 * ✓/✕/? on an actor, `moods` changes faces, `items` brings props in.
 * Places, slots and items are mirrored in scripts/live-event-plan.mjs
 * (LIVE_SCENE_PLACES / LIVE_SCENE_SLOTS / LIVE_SCENE_ITEMS).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Actor = {id: string; slot: string; mood?: string};
type Line = {by: string; text: string; pinyin?: string; sub?: string};
type Ctx = {s: StageInput; p: Record<string, any>; age: number; has: (item: string) => boolean; itemAge: (item: string) => number};
type Slot = {x: number; y: number; size: number; flip?: boolean; behind?: boolean};
type Place = {
  slots: Record<string, Slot>;
  /** Bubble anchor (tail tip) and the side the bubble grows to. */
  bubbles: Record<string, {x: number; y: number; side: "left" | "right"}>;
  /** Width of a bubble when it is the only one on screen (keeps the other actor's face free). */
  wideBubble?: number;
  back: (c: Ctx) => ReactNode;
  /** Drawn over the actors that stand behind something (counter, car body, desk). */
  middle?: (c: Ctx) => ReactNode;
  /** HTML layer between `middle` and the actors in front (drawings that are HTML components). */
  html?: (c: Ctx) => ReactNode;
  front?: (c: Ctx) => ReactNode;
  /** Clip for the actors behind (e.g. the windshield). */
  clip?: string;
};

export const SCENE_W = 800, SCENE_H = 880;
const R = 56;
const sceneAge = (s: StageInput, key: string) => s.f - (s.changed[key] ?? s.from);
const list = (v: unknown) => [v ?? []].flat().filter(Boolean) as string[];

const Txt: React.FC<{x: number; y: number; size: number; fill: string; children: ReactNode; anchor?: "start" | "middle" | "end"; weight?: number; opacity?: number; han?: boolean}> =
  ({x, y, size, fill, children, anchor = "middle", weight = 800, opacity = 1, han = true}) =>
    <text x={x} y={y} textAnchor={anchor} fontSize={size} fontWeight={weight} fill={fill} opacity={opacity} fontFamily={han ? HANZI_FONT : FONT}>{children}</text>;

/** Pops an item in around its own centre when it is added on a later word. */
const Appear: React.FC<{c: Ctx; item: string; cx: number; cy: number; children: ReactNode}> = ({c, item, cx, cy, children}) => {
  if (!c.has(item)) return null;
  const a = c.itemAge(item), t = spring(Math.max(0, a), 3, .55);
  return <g transform={`translate(${cx} ${cy}) scale(${Math.max(.001, t)}) translate(${-cx} ${-cy})`} opacity={clamp01(a / 3)}>{children}</g>;
};

/* ------------------------------------------------------------------ taxi */
const taxi: Place = {
  slots: {driver: {x: 258, y: 546, size: 290, behind: true}, passenger: {x: 542, y: 546, size: 290, behind: true, flip: true}},
  bubbles: {driver: {x: 250, y: 262, side: "left"}, passenger: {x: 550, y: 262, side: "right"}},
  clip: "polygon(150px 372px, 650px 372px, 708px 620px, 92px 620px)",
  back: (c) => {
    const {age, p} = c;
    const speed = p.drive === false ? 0 : 1;
    return <>
      <defs>
        <linearGradient id="taxiSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7DB8F7"/><stop offset="1" stopColor="#D7E9FB"/></linearGradient>
      </defs>
      <rect width={SCENE_W} height={SCENE_H} fill="url(#taxiSky)"/>
      {[[20, 210, 90], [118, 150, 70], [196, 240, 110], [318, 180, 80], [410, 120, 96], [520, 200, 84], [612, 160, 110], [730, 230, 70]].map(([x, h, w], i) =>
        <g key={i}><rect x={x} y={540 - h - 120} width={w} height={h + 120} fill={i % 2 ? "#9FB6D3" : "#B5C8E0"}/>
          {Array.from({length: Math.floor((h + 100) / 42)}, (_, r) => <rect key={r} x={x + 14} y={540 - h - 100 + r * 42} width={w - 28} height="14" rx="4" fill="#E8F1FB" opacity=".7"/>)}</g>)}
      {/* the destination: a station with its clock and sign, beside the road ahead */}
      <Appear c={c} item="station" cx={110} cy={250}>
        <rect x="16" y="170" width="200" height="190" fill="#F3E6D1"/>
        <path d="M4 174 L116 112 L228 174 Z" fill="#B5543C"/>
        <circle cx="116" cy="150" r="20" fill="#FFFFFF" stroke="#3A2416" strokeWidth="4"/>
        <path d="M116 150 L116 137 M116 150 L126 154" stroke="#3A2416" strokeWidth="4" strokeLinecap="round"/>
        <rect x="26" y="186" width="180" height="60" rx="8" fill="#1E7A4C"/>
        <Txt x={116} y={230} size={44} fill="#FFFFFF">{p.station ?? "火车站"}</Txt>
        {[0, 1, 2].map((i) => <rect key={i} x={36 + i * 58} y="270" width="42" height="90" rx="18" fill="#7B8CA3"/>)}
      </Appear>
      <path d="M0 580 L800 580 L800 880 L0 880 Z" fill="#4B5361"/>
      <path d="M0 580 L800 580" stroke="#D8DDE5" strokeWidth="6"/>
      {[0, 1, 2, 3, 4].map((k) => {
        const t = ((age * .045 * speed + k / 5) % 1);
        const y = 600 + t * t * 280, w = 10 + t * 34, h = 14 + t * 60;
        return <rect key={k} x={400 - w / 2} y={y} width={w} height={h} rx="4" fill="#F2F2EC" opacity={.3 + .7 * t}/>;
      })}
    </>;
  },
  middle: ({has}) => <>
    {/* dashboard seen through the glass */}
    <path d="M100 604 L700 604 L708 624 L92 624 Z" fill="#20242C"/>
    {has("button") && <circle cx="400" cy="612" r="9" fill="#FF4D4D"/>}
  </>,
  front: (c) => {
    const {age, p} = c;
    const bob = Math.sin(age / 4.5) * 2.2 * (p.drive === false ? 0 : 1);
    const buttonAge = c.itemAge("button");
    return <g transform={`translate(0 ${bob})`}>
      {/* roof + taxi light */}
      <path d="M160 372 Q170 318 240 312 L560 312 Q630 318 640 372 Z" fill="#F4C21F"/>
      <rect x="300" y="262" width="200" height="56" rx="16" fill="#FFF4C8" stroke="#2A2A2A" strokeWidth="5"/>
      <foreignObject x={308} y={268} width={184} height={44}>
        <div style={{width: "100%", height: "100%", display: "grid", placeItems: "center",
          fontFamily: HANZI_FONT, fontSize: Math.min(34, 168 / Math.max(1, Array.from(String(p.roof ?? "出租车")).length)),
          fontWeight: 800, lineHeight: 1, whiteSpace: "nowrap", color: "#2A2A2A"}}>{p.roof ?? "出租车"}</div>
      </foreignObject>
      {/* windshield frame + reflection */}
      <path d="M150 372 L650 372 L708 620 L92 620 Z" fill="none" stroke="#2A2A2A" strokeWidth="14" strokeLinejoin="round"/>
      <path d="M196 384 L292 384 L214 608 L130 608 Z" fill="#FFFFFF" opacity=".08"/>
      {/* body */}
      <path d="M40 628 L760 628 Q790 632 790 676 L790 816 Q790 852 754 852 L46 852 Q10 852 10 816 L10 676 Q10 632 40 628 Z" fill="#F7C928"/>
      {Array.from({length: 10}, (_, i) => <rect key={i} x={56 + i * 70} y="716" width="35" height="22" fill={i % 2 ? "#F7C928" : "#2A2A2A"}/>)}
      {Array.from({length: 10}, (_, i) => <rect key={"b" + i} x={91 + i * 70} y="738" width="35" height="22" fill={i % 2 ? "#F7C928" : "#2A2A2A"}/>)}
      <rect x="250" y="776" width="300" height="56" rx="18" fill="#2F3540"/>
      {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={272 + i * 44} y="786" width="30" height="36" rx="6" fill="#4A5260"/>)}
      {[110, 690].map((x) => <g key={x}><ellipse cx={x} cy="676" rx="62" ry="34" fill="#FFF8DD" stroke="#2A2A2A" strokeWidth="5"/>
        <ellipse cx={x} cy="676" rx="34" ry="18" fill="#FFFFFF"/></g>)}
      <rect x="40" y="852" width="120" height="28" rx="10" fill="#22252B"/><rect x="640" y="852" width="120" height="28" rx="10" fill="#22252B"/>
      {/* the unfamiliar dashboard button, zoomed in a call-out over the bonnet */}
      <Appear c={c} item="button" cx={640} cy={740}>
        <path d="M404 616 L566 712" stroke="#FFFFFF" strokeWidth="6" strokeDasharray="10 10" strokeLinecap="round"/>
        <circle cx="640" cy="740" r="104" fill="#FFFFFF" stroke="#2A2A2A" strokeWidth="6"/>
        <circle cx="640" cy="740" r="86" fill="#EEF1F5"/>
        <circle cx="640" cy="748" r="58" fill="#B31E1E"/>
        <circle cx="640" cy="736" r="58" fill="#FF4D4D"/>
        <circle cx="640" cy="736" r={58 + (Math.max(0, buttonAge) % 24) * 1.4} fill="none" stroke="#FF4D4D" strokeWidth="5" opacity={1 - (Math.max(0, buttonAge) % 24) / 24}/>
        <Txt x={640} y={756} size={54} fill="#FFFFFF">{p.button ?? "?"}</Txt>
      </Appear>
      {/* a road sign by the road */}
      <Appear c={c} item="sign" cx={690} cy={180}>
        <rect x="682" y="230" width="16" height="140" fill="#8A97A8"/>
        <rect x="580" y="120" width="210" height="116" rx="16" fill="#1E7A4C" stroke="#FFFFFF" strokeWidth="6"/>
        <Txt x={685} y={196} size={54} fill="#FFFFFF">{p.sign ?? "火车站"}</Txt>
      </Appear>
    </g>;
  },
};

/* ------------------------------------------------------------------ cafe */
const Register: React.FC<{p: Record<string, any>}> = ({p}) => <g>
  <path d="M300 520 L470 520 L486 584 L284 584 Z" fill="#3B4250"/>
  <rect x="318" y="446" width="134" height="80" rx="12" fill="#2A2F3A"/>
  <rect x="328" y="456" width="114" height="54" rx="8" fill="#9BE7B0"/>
  <Txt x={385} y={496} size={34} fill="#14532D" han={false}>{p.price ?? "¥ 12"}</Txt>
  {[0, 1, 2].map((r) => [0, 1, 2, 3].map((k) => <rect key={r + "-" + k} x={314 + k * 38} y={532 + r * 16} width="30" height="11" rx="3" fill="#59616F"/>))}
</g>;
const MiniCup: React.FC<{x: number; y: number; age: number}> = ({x, y, age}) => <g transform={`translate(${x} ${y})`}>
  {[0, 1].map((k) => { const t = ((age + k * 12) % 24) / 24; return <path key={k} d={`M${-10 + k * 20} -78 q-8 -10 0 -20 q8 -10 0 -20`} stroke="#FFFFFF" strokeWidth="5" fill="none" strokeLinecap="round" opacity={Math.sin(Math.PI * t) * .9} transform={`translate(0 ${-t * 14})`}/>; })}
  <path d="M-40 -66 L40 -66 L30 0 L-30 0 Z" fill="#FBF6EE"/>
  <path d="M-36 -40 L36 -40 L32 -14 L-32 -14 Z" fill="#B77B45"/>
  <rect x="-46" y="-80" width="92" height="16" rx="6" fill="#3B2B22"/>
</g>;
const WaterGlass: React.FC<{x: number; y: number}> = ({x, y}) => <g transform={`translate(${x} ${y})`}>
  <path d="M-34 -96 L34 -96 L28 0 L-28 0 Z" fill="#E6F4FF" stroke="#9CC7EA" strokeWidth="4"/>
  <path d="M-31 -64 L31 -64 L28 -4 L-28 -4 Z" fill="#5DB4F2" opacity=".75"/>
  <path d="M-20 -88 L-14 -10" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" opacity=".8"/>
</g>;
const cafe: Place = {
  slots: {staff: {x: 210, y: 430, size: 270, behind: true}, customer: {x: 600, y: 560, size: 330, flip: true}},
  bubbles: {staff: {x: 250, y: 296, side: "left"}, customer: {x: 600, y: 372, side: "right"}},
  wideBubble: 430,
  back: (c) => {
    const {p} = c;
    const menu: string[] = (p.menu ?? ["茶", "咖啡", "水"]).map(String);
    return <>
      <defs><linearGradient id="cafeWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F4E2C8"/><stop offset="1" stopColor="#E7CBA6"/></linearGradient></defs>
      <rect width={SCENE_W} height={SCENE_H} fill="url(#cafeWall)"/>
      <rect y="700" width={SCENE_W} height="180" fill="#C79A6B"/>
      {Array.from({length: 9}, (_, i) => <path key={i} d={`M${i * 100} 700 L${i * 100 - 60} 880`} stroke="#B3875A" strokeWidth="4"/>)}
      {[150, 400, 650].map((x) => <g key={x}><path d={`M${x} 0 L${x} 40`} stroke="#3B2B22" strokeWidth="4"/>
        <path d={`M${x - 36} 70 Q${x} 26 ${x + 36} 70 Z`} fill="#2F4A3A"/><circle cx={x} cy="74" r="10" fill="#FFE7A3"/></g>)}
      <Appear c={c} item="menu" cx={400} cy={190}>
        <rect x="190" y="96" width="420" height="200" rx="18" fill="#6B4A2E"/>
        <rect x="204" y="110" width="392" height="172" rx="12" fill="#233127"/>
        <Txt x={400} y={150} size={30} fill="#FFD25C">{p.menuTitle ?? "菜单"}</Txt>
        {menu.slice(0, 3).map((item, i) => <g key={i} opacity={easeOut((c.itemAge("menu") - 4 - i * 3) / 6)}>
          <Txt x={236} y={196 + i * 36} size={30} fill="#F2F5F0" anchor="start">{item}</Txt>
          <path d={`M${250 + item.length * 30} ${188 + i * 36} L540 ${188 + i * 36}`} stroke="#F2F5F0" strokeWidth="3" strokeDasharray="4 8" opacity=".5"/>
          <Txt x={568} y={196 + i * 36} size={26} fill="#F2F5F0" anchor="end" han={false}>{["12", "18", "5"][i]}</Txt>
        </g>)}
      </Appear>
    </>;
  },
  middle: (c) => <>
    {/* counter in front of the staff */}
    <rect x="0" y="560" width="520" height="40" rx="10" fill="#8A5A36"/>
    <rect x="0" y="596" width="500" height="250" fill="#A8744A"/>
    {[0, 1, 2, 3].map((i) => <rect key={i} x={24 + i * 120} y="624" width="96" height="196" rx="10" fill="#B9845A"/>)}
    <Appear c={c} item="register" cx={385} cy={520}><Register p={c.p}/></Appear>
    <Appear c={c} item="cup" cx={130} cy={520}><MiniCup x={130} y={562} age={c.age}/></Appear>
    <Appear c={c} item="water" cx={210} cy={520}><WaterGlass x={210} y={562}/></Appear>
  </>,
};

/* ------------------------------------------------------------------ desk */
const desk: Place = {
  slots: {writer: {x: 400, y: 410, size: 300, behind: true}},
  bubbles: {writer: {x: 470, y: 250, side: "right"}},
  back: (c) => {
    const clockAge = c.itemAge("clock");
    return <>
      <defs><linearGradient id="deskWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#E3ECF7"/><stop offset="1" stopColor="#CBD9EA"/></linearGradient></defs>
      <rect width={SCENE_W} height={SCENE_H} fill="url(#deskWall)"/>
      <rect x="560" y="60" width="190" height="230" rx="14" fill="#FFFFFF" opacity=".55"/>
      <path d="M655 60 L655 290 M560 175 L750 175" stroke="#CBD9EA" strokeWidth="8"/>
      <Appear c={c} item="clock" cx={130} cy={150}>
        <circle cx="130" cy="150" r="86" fill="#FFFFFF" stroke="#2F3A4C" strokeWidth="10"/>
        {Array.from({length: 12}, (_, i) => <rect key={i} x="127" y="74" width="6" height="16" fill="#2F3A4C" transform={`rotate(${i * 30} 130 150)`}/>)}
        {/* time runs fast: the minute hand sweeps a full turn every second */}
        <path d="M130 150 L130 92" stroke="#E04A40" strokeWidth="7" strokeLinecap="round" transform={`rotate(${Math.max(0, clockAge) * 12} 130 150)`}/>
        <path d="M130 150 L130 112" stroke="#2F3A4C" strokeWidth="9" strokeLinecap="round" transform={`rotate(${Math.max(0, clockAge) + 120} 130 150)`}/>
        <circle cx="130" cy="150" r="9" fill="#2F3A4C"/>
      </Appear>
    </>;
  },
  middle: (c) => {
    const {p, s} = c;
    const char = String(p.char ?? "字");
    const cells = 24;
    // Copies are written one by one (one per 6 frames) up to `written`; a later step that raises
    // `written` keeps writing from where the pencil is. `when` gives the frame each count is reached.
    const reach = Array.from({length: cells + 1}, (_, v) => s.when((q) => Math.min(cells, Number(q.written ?? 0)) >= v));
    let shown = 0;
    for (let t = s.from, next = s.from; t <= s.f; t++)
      if (t >= next && shown < reach.filter((at) => at <= t).length - 1) { shown++; next = t + 6; }
    const pencil = c.has("pencil");
    const k = Math.min(shown, cells - 1), col = k % 6, row = Math.floor(k / 6);
    const page = col < 3 ? 0 : 1;
    const px = 130 + page * 290 + (col % 3) * 82 + 41, py = 610 + row * 64 + 30;
    const wobble = Math.sin(s.f / 2.2) * 8;
    return <>
      <path d="M0 520 L800 520 L800 880 L0 880 Z" fill="#B88456"/>
      <path d="M0 520 L800 520" stroke="#8E6038" strokeWidth="10"/>
      <Appear c={c} item="notebook" cx={400} cy={720}>
        <path d="M100 588 L700 588 L716 860 L84 860 Z" fill="#2F5D9A"/>
        <rect x="114" y="578" width="282" height="270" rx="8" fill="#FFFDF7"/>
        <rect x="404" y="578" width="282" height="270" rx="8" fill="#FFFDF7"/>
        <path d="M400 578 L400 848" stroke="#C9C2B2" strokeWidth="6"/>
        {Array.from({length: cells}, (_, i) => {
          const cx = 130 + (i % 6 < 3 ? 0 : 290) + (i % 3) * 82, cy = 610 + Math.floor(i / 6) * 64;
          return <g key={i}>
            <rect x={cx} y={cy} width="78" height="60" fill="none" stroke="#F2A7A0" strokeWidth="2"/>
            <path d={`M${cx + 39} ${cy} L${cx + 39} ${cy + 60} M${cx} ${cy + 30} L${cx + 78} ${cy + 30}`} stroke="#F2A7A0" strokeWidth="1.5" strokeDasharray="4 4"/>
            {i < shown && <Txt x={cx + 39} y={cy + 49} size={50} fill="#1F2937" weight={500}>{char}</Txt>}
          </g>;
        })}
      </Appear>
      {pencil && <Appear c={c} item="pencil" cx={px} cy={py}>
        <g transform={`translate(${px + 8 + wobble} ${py - 6}) rotate(-38)`}>
          <rect x="-12" y="-170" width="24" height="150" rx="4" fill="#F2C14E"/>
          <rect x="-12" y="-180" width="24" height="18" rx="4" fill="#E38FA0"/>
          <path d="M-12 -20 L12 -20 L0 14 Z" fill="#F4D9B0"/><path d="M-4 2 L4 2 L0 14 Z" fill="#333"/>
        </g>
      </Appear>}
      {p.counter && <g>
        <rect x="560" y="440" width="200" height="72" rx="36" fill={ACCENT.bad}/>
        <Txt x={660} y={490} size={40} fill="#FFFFFF" han={false}>{`× ${shown}`}</Txt>
      </g>}
    </>;
  },
};

/* ------------------------------------------------------------------ street */
const street: Place = {
  slots: {left: {x: 230, y: 640, size: 300}, right: {x: 570, y: 640, size: 300, flip: true}},
  bubbles: {left: {x: 250, y: 470, side: "left"}, right: {x: 550, y: 470, side: "right"}},
  back: (c) => {
    const signs: string[] = (c.p.signs ?? [c.p.sign ?? "书店", "饭馆"]).map(String);
    const colors = ["#E04A40", "#2F6BFF", "#16A34A"];
    return <>
      <rect width={SCENE_W} height={SCENE_H} fill="#CFE3F8"/>
      {signs.slice(0, 2).map((sign, i) => {
        const x = 30 + i * 390;
        return <g key={i}>
          <rect x={x} y="40" width="350" height="590" fill={i ? "#F5E6D3" : "#EADCF5"}/>
          <rect x={x + 40} y="330" width="270" height="300" rx="8" fill="#2D3A4F"/>
          <rect x={x + 60} y="350" width="110" height="170" rx="6" fill="#8EC5FF" opacity=".6"/>
          {Array.from({length: 7}, (_, k) => <path key={k} d={`M${x + k * 50} 186 h50 v30 a25 18 0 0 1 -50 0 z`} fill={k % 2 ? "#FFFFFF" : colors[i]}/>)}
          <Appear c={c} item="sign" cx={x + 175} cy={115}>
            <rect x={x + 30} y="62" width="290" height="110" rx="14" fill="#3A2416"/>
            <Txt x={x + 175} y={142} size={70} fill="#FFD25C">{sign}</Txt>
          </Appear>
        </g>;
      })}
      <rect y="630" width={SCENE_W} height="250" fill="#B9BFC8"/>
      {Array.from({length: 9}, (_, i) => <path key={i} d={`M${i * 100} 630 L${i * 100 - 40} 880`} stroke="#A4ABB5" strokeWidth="4"/>)}
    </>;
  },
};

/* ------------------------------------------------------------------ station */
const station: Place = {
  slots: {left: {x: 240, y: 680, size: 290}, right: {x: 580, y: 680, size: 290, flip: true}},
  bubbles: {left: {x: 260, y: 520, side: "left"}, right: {x: 560, y: 520, side: "right"}},
  back: (c) => <>
    <rect width={SCENE_W} height={SCENE_H} fill="#DCE6F2"/>
    {[0, 1, 2, 3].map((i) => <path key={i} d={`M${i * 260 - 60} 0 L${i * 260 + 70} 0 L${i * 260 + 70} 330`} fill="none" stroke="#B4C2D3" strokeWidth="16"/>)}
    <rect y="300" width={SCENE_W} height="40" fill="#9AA8BA"/>
    <Appear c={c} item="sign" cx={400} cy={160}>
      <rect x="396" y="0" width="8" height="90" fill="#59667A"/>
      <rect x="150" y="80" width="500" height="150" rx="18" fill="#1F2A3A"/>
      <Txt x={400} y={170} size={72} fill="#FFD25C">{c.p.sign ?? "火车站"}</Txt>
      <Txt x={400} y={212} size={28} fill="#C7D2E2" han={false}>{c.p.signSub ?? ""}</Txt>
    </Appear>
    <rect y="540" width={SCENE_W} height="30" fill="#59667A"/>
    <rect y="560" width={SCENE_W} height="320" fill="#C9CED6"/>
    <rect y="560" width={SCENE_W} height="14" fill="#F2C14E"/>
  </>,
  html: (c) => c.has("train") ? <div style={{position: "absolute", left: 0, right: 0, top: 268, display: "flex", justifyContent: "center"}}>
    <Train age={c.itemAge("train")} size={600}/></div> : null,
};

const PLACES: Record<string, Place> = {taxi, cafe, desk, street, station};

const fitHanzi = (text: string, width: number, max: number) =>
  Math.min(max, width / Math.max(1, Array.from(text).reduce((n, ch) => n + (/[？。！，?!.,]/u.test(ch) ? .5 : 1), 0)));
const fitLine = (text: string, width: number, max: number, min = 18) =>
  Math.max(min, Math.min(max, width / Math.max(1, Array.from(text).reduce((n, ch) =>
    n + (/\p{Script=Han}/u.test(ch) ? 1.05 : ch === " " ? .32 : /[.,!?;:'‘’]/u.test(ch) ? .35 : .6), 0))));

/** Speech bubble whose tail points at its speaker; `wide` when it is the only bubble on screen. */
const Bubble: React.FC<{line: Line; anchor: {x: number; y: number; side: "left" | "right"}; age: number; wide: number}> = ({line, anchor, age, wide}) => {
  const width = wide || 350;
  const left = Math.max(16, Math.min(SCENE_W - 16 - width, anchor.side === "left" ? anchor.x - (wide ? 140 : 200) : anchor.x + (wide ? 140 : 200) - width));
  const inner = width - 52;
  const size = fitHanzi(line.text, inner, 96);
  const pinyinSize = line.pinyin ? fitLine(line.pinyin, inner, 32, 18) : 32;
  const subSize = line.sub ? fitLine(line.sub, inner, 34, 20) : 34;
  const style: CSSProperties = {position: "absolute", left, bottom: SCENE_H - anchor.y + 26, width, boxSizing: "border-box",
    padding: "20px 26px 22px", borderRadius: 40, background: "#FFFFFF", boxShadow: "0 18px 40px rgba(20,24,40,.28)",
    textAlign: "center", ...pop(age, .5, 3, .6), transformOrigin: `${anchor.x - left}px 120%`};
  return <>
    <div style={style}>
      <div style={{fontFamily: HANZI_FONT, fontWeight: 800, fontSize: size, lineHeight: 1.1, color: "#16181D", whiteSpace: "nowrap"}}>{line.text}</div>
      {line.pinyin && <div style={{fontFamily: FONT, fontWeight: 600, fontSize: pinyinSize, color: "#5B6170", marginTop: 6, whiteSpace: "nowrap"}}>{line.pinyin}</div>}
      {line.sub && <div style={{fontFamily: FONT, fontWeight: 700, fontSize: subSize, color: "#2F6BFF", marginTop: 4, whiteSpace: "nowrap"}}>{line.sub}</div>}
    </div>
    <svg width="60" height="34" viewBox="0 0 60 34" style={{position: "absolute", left: anchor.x - 30, top: anchor.y - 30, opacity: clamp01(age / 3)}}>
      <path d={anchor.side === "left" ? "M10 0 L50 0 L18 34 Z" : "M10 0 L50 0 L42 34 Z"} fill="#FFFFFF"/>
    </svg>
  </>;
};

export const SceneStage: React.FC<{s: StageInput}> = ({s}) => {
  const p = s.props, place = PLACES[p.place];
  if (!place) throw Error(`Unknown scene place "${p.place}"`);
  const age = s.f - s.from;
  const has = (item: string) => list(p.items).includes(item);
  const itemAge = (item: string) => s.f - s.when((q) => list(q.items).includes(item));
  const c: Ctx = {s, p, age, has, itemAge};
  const k = Math.min(s.w / SCENE_W, s.h / SCENE_H);
  const actors: Actor[] = p.actors ?? [];
  const lines: Line[] = p.says ?? [];
  const count = Math.min(lines.length, p.count ?? lines.length);
  const marks: Record<string, string> = p.marks ?? {};
  const moods: Record<string, string> = p.moods ?? {};
  const markAge = sceneAge(s, "marks");
  // The latest visible bubble of each speaker.
  const latest = new Map<string, number>();
  for (let i = 0; i < count; i++) latest.set(lines[i].by, i);
  const lineAge = (i: number) => s.f - s.when((q) => Math.min(lines.length, q.count ?? lines.length) > i);
  const talking = (slot: string) => [...latest.entries()].some(([by, i]) => by === slot && lineAge(i) < 24);

  const actorEl = (actor: Actor, i: number) => {
    const slot = place.slots[actor.slot];
    if (!slot) return null;
    const enter = spring(age - 3 - i * 4, 2, .62);
    const mood = moods[actor.slot] ?? actor.mood ?? (talking(actor.slot) ? "talk" : "idle");
    const bob = Math.sin((s.f + i * 17) / 9) * 4 + (talking(actor.slot) ? Math.abs(Math.sin(s.f / 2.6)) * -8 : 0);
    return <div key={actor.slot} style={{position: "absolute", left: slot.x - slot.size / 2, top: slot.y - slot.size * .55 + (1 - enter) * 260 + bob,
      width: slot.size, height: slot.size * 1.1, opacity: clamp01((age - 3 - i * 4) / 4)}}>
      <Img src={svgUri(actor.id, mood)} style={{width: "100%", height: "100%", scale: slot.flip ? "-1 1" : undefined}}/>
    </div>;
  };
  const behind = actors.filter((a) => place.slots[a.slot]?.behind), front = actors.filter((a) => !place.slots[a.slot]?.behind);
  const svg = (node: ReactNode) => <svg width={SCENE_W} height={SCENE_H} viewBox={`0 0 ${SCENE_W} ${SCENE_H}`} style={{position: "absolute", inset: 0, overflow: "visible"}}>{node}</svg>;
  const whole = pop(age, .85, 2.4, .7);
  return <div style={{position: "absolute", left: (s.w - SCENE_W * k) / 2, top: (s.h - SCENE_H * k) / 2, width: SCENE_W, height: SCENE_H,
    transform: `scale(${k})`, transformOrigin: "0 0"}}>
    <div style={{position: "absolute", inset: 0, ...whole}}>
      <div style={{position: "absolute", inset: 0, borderRadius: R, overflow: "hidden", boxShadow: "0 40px 90px rgba(0,0,0,.35)"}}>
        {svg(place.back(c))}
        <div style={{position: "absolute", inset: 0, clipPath: place.clip}}>{behind.map((a) => actorEl(a, actors.indexOf(a)))}</div>
        {place.middle && svg(place.middle(c))}
        {place.html?.(c)}
        {front.map((a) => actorEl(a, actors.indexOf(a)))}
        {place.front && svg(place.front(c))}
      </div>
      {[...latest.entries()].map(([by, i]) => place.bubbles[by] && <Bubble key={by} line={lines[i]} anchor={place.bubbles[by]} age={lineAge(i)} wide={latest.size === 1 ? place.wideBubble ?? 520 : 0}/>)}
      {Object.entries(marks).map(([slotName, glyph]) => {
        const slot = place.slots[slotName];
        if (!slot || !["✓", "✕", "?", "!"].includes(glyph)) return null;
        return <Badge key={slotName} glyph={glyph as "✓"} age={markAge} size={110}
          style={{left: slot.x + slot.size * .18, top: slot.y - slot.size * .62}}/>;
      })}
    </div>
  </div>;
};

/**
 * Typing on a phone keyboard: pinyin letters appear, the IME offers Hanzi
 * candidates, the picked one lands in the field. A generic illustration of
 * any phone keyboard (not a product screen). Sized to the stage: 400 × 440 units.
 */
export const PhoneTyping: React.FC<{typing: {pinyin: string; candidates?: string[]; pick?: number; text?: string}; age: number; pickAge: number; w: number; h: number}> =
  ({typing, age, pickAge, w, h}) => {
  const u = Math.min(w / 400, h / 440);
  const letters = Math.min(typing.pinyin.length, Math.floor(Math.max(0, age - 4) / 4));
  const candidates = typing.candidates ?? [];
  const picked = typing.pick !== undefined && pickAge >= 0 ? candidates[typing.pick] : null;
  const rows = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
  const pressed = letters > 0 && !picked && age - 4 - (letters - 1) * 4 < 4 ? typing.pinyin[letters - 1] : null;
  return <div style={{position: "relative", width: 400 * u, height: 440 * u, borderRadius: 44 * u, background: "#0B0C10", padding: 9 * u,
    boxSizing: "border-box", boxShadow: "0 40px 90px rgba(0,0,0,.45), inset 0 0 0 2px #2A2D36", fontFamily: FONT}}>
    <div style={{position: "relative", width: "100%", height: "100%", borderRadius: 36 * u, overflow: "hidden", background: "#F2F3F7"}}>
      <div style={{position: "absolute", left: 18 * u, right: 18 * u, top: 20 * u, height: 96 * u, borderRadius: 24 * u, background: "#FFFFFF",
        padding: `0 ${22 * u}px`, boxSizing: "border-box", boxShadow: "0 6px 20px rgba(0,0,0,.08)", display: "flex", alignItems: "center", gap: 8 * u, whiteSpace: "nowrap"}}>
        <span style={{fontFamily: HANZI_FONT, fontSize: 56 * u, fontWeight: 800, color: "#16181D"}}>{typing.text ?? ""}{picked ?? ""}</span>
        {!picked && <span style={{fontSize: 48 * u, fontWeight: 700, color: "#2F6BFF", textDecoration: "underline"}}>{typing.pinyin.slice(0, letters)}</span>}
        <span style={{width: 4 * u, height: 54 * u, background: "#2F6BFF", opacity: Math.floor(age / 8) % 2 ? 0 : 1}}/>
      </div>
      <div style={{position: "absolute", left: 0, right: 0, top: 136 * u, bottom: 0, background: "#D3D6DE"}}>
        <div style={{height: 78 * u, display: "flex", alignItems: "center", gap: 18 * u, padding: `0 ${16 * u}px`, background: "#ECEEF2", whiteSpace: "nowrap"}}>
          {letters > 0 && candidates.map((cand, i) => <span key={i} style={{fontFamily: HANZI_FONT, fontSize: 46 * u, fontWeight: 800,
            color: i === typing.pick && picked ? "#FFFFFF" : "#16181D", background: i === typing.pick && picked ? ACCENT.good : "transparent",
            borderRadius: 14 * u, padding: `${2 * u}px ${12 * u}px`, opacity: easeOut((age - 6 - i * 2) / 5),
            scale: i === typing.pick && picked ? String(1 + .15 * Math.max(0, 1 - pickAge / 8)) : undefined}}>{cand}</span>)}
        </div>
        {rows.map((row, r) => <div key={r} style={{display: "flex", justifyContent: "center", gap: 6 * u, marginTop: 12 * u}}>
          {Array.from(row).map((key) => <div key={key} style={{width: 32 * u, height: 52 * u, borderRadius: 8 * u, display: "grid", placeItems: "center",
            background: key === pressed ? "#2F6BFF" : "#FFFFFF", color: key === pressed ? "#FFFFFF" : "#16181D", fontSize: 26 * u, fontWeight: 600,
            boxShadow: "0 2px 0 rgba(0,0,0,.25)", scale: key === pressed ? "1.18" : undefined}}>{key}</div>)}
        </div>)}
      </div>
    </div>
  </div>;
};

/** Natural height of a scene stage at width `w` (keeps the 800×880 design ratio). */
export const sceneNaturalHeight = (w: number) => Math.round(Math.min(w, SCENE_W) * SCENE_H / SCENE_W);
