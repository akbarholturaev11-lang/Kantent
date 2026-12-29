import type {CSSProperties, ReactNode} from "react";
import {Img, staticFile} from "remotion";
import {MeaningIcon} from "../pro-motion/MeaningIcons";
import {svgUri} from "../IllustratedLessonScene";
import {ACCENT, Badge, Cursor, FONT, Glass, HANZI_FONT, cursorAt, easeIn, easeInOut, easeOut, clamp01, hanziStyle,
  isLight, lerp, moodOf, pop, reveal, spring} from "./theme";
import {Bag, Cup, Gift, LogoTile, OpenBook, PhoneFrame, Shop, Train} from "./Objects";
import {PhoneTyping, SceneStage, sceneNaturalHeight} from "./Scenes";
import {SHOP_STAGES, shopStageNaturalHeight} from "../shop-stages/ShopStages";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type StageInput = {
  props: Record<string, any>;
  changed: Record<string, number>;
  /** Earliest frame at which the merged props satisfied `pred` (Infinity if never). */
  when: (pred: (p: Record<string, any>) => boolean) => number;
  f: number; from: number; mood: string; w: number; h: number; envelope: number[];
};

const ageOf = (s: StageInput, key: string) => s.f - (s.changed[key] ?? s.from);
const Center: React.FC<{children: ReactNode; style?: CSSProperties}> = ({children, style}) =>
  <div style={{position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", ...style}}>{children}</div>;
const env = (s: StageInput, frame: number) => s.envelope[Math.max(0, Math.min(s.envelope.length - 1, Math.round(frame)))] ?? 0;
const Pill: React.FC<{text: string; age: number; mood: string; tone?: string; size?: number}> = ({text, age, mood, tone, size = 46}) => {
  const m = moodOf(mood);
  return <div style={{...reveal(age), marginTop: 30, padding: `${size * .32}px ${size * .7}px`, borderRadius: 999,
    background: tone ? ACCENT[tone] : m.surface, border: tone ? "none" : `2px solid ${m.line}`, color: tone ? "#FFF" : m.ink,
    fontFamily: FONT, fontWeight: 700, fontSize: size, whiteSpace: "nowrap"}}>{text}</div>;
};
const Avatar: React.FC<{id: string; mood?: string; size: number}> = ({id, mood = "talk", size}) =>
  <div style={{width: size, height: size, borderRadius: "50%", background: "linear-gradient(160deg,#FFFFFF,#E9EEF6)", overflow: "hidden",
    flex: "none", border: "4px solid rgba(255,255,255,.9)", boxShadow: "0 10px 24px rgba(0,0,0,.25)"}}>
    <Img src={svgUri(id, mood)} style={{width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 0%", scale: "1.5", translate: "0 22%"}}/>
  </div>;

const PUNCT = /[？。！，?!.,]/u;

/** Big Hanzi phrase: wrong (strike + ✕), fixed (drop a char + ✓), correct (✓), accent chars, pinyin, meaning, objects. */
const HanziStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const chars = Array.from(String(props.text));
  const units = chars.reduce((n, ch) => n + (PUNCT.test(ch) ? .5 : 1), 0);
  const size = Math.min(props.size ?? 230, (s.w - 40) / units);
  const state = props.state as string | undefined, stateAge = ageOf(s, "state");
  const dropIndex = props.drop ? chars.lastIndexOf(props.drop) : -1;
  const dropping = state === "fixed" && dropIndex >= 0;
  const close = dropping ? easeInOut((stateAge - 5) / 10) : 0;
  const widthOf = (ch: string) => (PUNCT.test(ch) ? .5 : 1) * size;
  const total = chars.reduce((n, ch) => n + widthOf(ch), 0) - (dropping ? widthOf(chars[dropIndex]) * close : 0);
  let x = -total / 2;
  const wrong = state === "wrong", ok = state === "fixed" || state === "correct";
  const shake = wrong && stateAge < 12 ? Math.sin(stateAge * 2.2) * 14 * (1 - stateAge / 12) : 0;
  const accent = String(props.accent ?? "");
  const accentAge = ageOf(s, "accent");
  const strikeChars = String(props.strike ?? props.text);
  const ink = wrong ? "#FF8A8A" : ok && stateAge < 14 ? ACCENT.good : m.ink;
  const rowH = size * 1.08;
  const placed = chars.map((ch, i) => {
    const wch = widthOf(ch);
    const left = x;
    if (!(dropping && i === dropIndex)) x += wch; else x += wch * (1 - close);
    return {ch, i, left, wch};
  });
  const strikeSpan = placed.filter((p) => strikeChars.includes(p.ch) && !PUNCT.test(p.ch));
  const s0 = strikeSpan.length ? strikeSpan[0].left : 0, s1 = strikeSpan.length ? strikeSpan[strikeSpan.length - 1].left + strikeSpan[strikeSpan.length - 1].wch : 0;
  const objects: string[] = props.objects ?? [];
  const objAge = ageOf(s, "objects");
  // The ✓/✕ stamp stays inside the stage box (safe band): it may overlap the last glyph's corner, never the headline or the side rail.
  const badgeAt = {right: -Math.max(0, Math.min(size * .35, (s.w - total) / 2 - 10)), top: -size * .12};
  return <Center>
    <div style={{position: "relative", width: total, height: rowH, translate: `${shake}px 0`}}>
      {placed.map(({ch, i, left, wch}) => {
        const age = f - from - 2 - i * 3;
        const isDrop = dropping && i === dropIndex;
        const dropT = isDrop ? easeIn(stateAge / 12) : 0;
        const isAccent = accent.includes(ch) && !PUNCT.test(ch);
        const color = isDrop && state === "fixed" ? ACCENT.bad : isAccent && (accentAge >= 0 || !s.changed.accent) ? ACCENT.gold : ink;
        return <div key={i} style={{position: "absolute", left: left + total / 2, top: 0, width: wch, textAlign: "center",
          ...pop(age, .5, 3, .6), opacity: (age < 0 ? 0 : clamp01(age / 4)) * (1 - dropT),
          translate: `0 ${dropT * 320}px`, rotate: `${dropT * 28}deg`, filter: age < 8 ? `blur(${(1 - clamp01(age / 8)) * 12}px)` : undefined}}>
          <div style={{...hanziStyle(PUNCT.test(ch) ? size * .7 : size, color), textShadow: isAccent ? `0 0 40px ${ACCENT.gold}88` : undefined}}>{ch}</div>
        </div>;
      })}
      {wrong && strikeSpan.length > 0 && <svg style={{position: "absolute", left: 0, top: 0, overflow: "visible"}} width={total} height={rowH}>
        <line x1={s0 + total / 2 - 10} x2={s0 + total / 2 + (s1 - s0 + 20) * easeOut(stateAge / 7)} y1={rowH * .52} y2={rowH * .48}
          stroke={ACCENT.bad} strokeWidth={Math.max(10, size * .07)} strokeLinecap="round"/>
      </svg>}
      {wrong && <Badge glyph="✕" age={stateAge - 4} size={Math.min(150, size * .7)} style={badgeAt}/>}
      {ok && <Badge glyph="✓" age={stateAge - (dropping ? 12 : 0)} size={Math.min(150, size * .7)} style={badgeAt}/>}
    </div>
    {props.pinyin && <div style={{...reveal(f - from - 8), marginTop: 26, fontFamily: FONT, fontWeight: 600, fontSize: Math.min(58, size * .32),
      color: m.muted, letterSpacing: ".02em", whiteSpace: "nowrap"}}>{props.pinyin}</div>}
    {props.meaning && <Pill text={props.meaning} age={ageOf(s, "meaning") - (s.changed.meaning === from ? 12 : 0)} mood={mood} tone={props.meaningTone}/>}
    {objects.length > 0 && <div style={{display: "flex", gap: 36, marginTop: 46}}>
      {objects.map((kind, i) => {
        const age = objAge - i * 4;
        const scan = Math.floor(Math.max(0, objAge - 10) / 9) % objects.length === i && objAge > 10;
        return <div key={kind} style={{...pop(age), width: 200, height: 200, borderRadius: 48, display: "grid", placeItems: "center",
          background: m.surface, border: `3px solid ${scan ? ACCENT.gold : m.line}`, boxShadow: scan ? `0 0 40px ${ACCENT.gold}66` : undefined}}>
          <MeaningIcon kind={kind} age={Math.max(0, age)} size={150} tint={m.ink}/>
        </div>;
      })}
    </div>}
  </Center>;
};

/** Chat bubbles that appear on their cues; `count` messages visible, `typing` shows dots. */
const ChatStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, mood} = s, m = moodOf(mood);
  const messages: {side: string; cast?: string; mood?: string; text: string; pinyin?: string; sub?: string}[] = props.messages;
  const count = props.count ?? messages.length;
  return <Center style={{gap: 40, justifyContent: "center"}}>
    {messages.slice(0, count + (props.typing ? 1 : 0)).map((msg, i) => {
      const right = msg.side === "right";
      const shown = i < count;
      const at = s.when((p) => (p.count ?? messages.length) > i);
      const typingAt = s.when((p) => Boolean(p.typing) && (p.count ?? messages.length) === i);
      const age = f - (shown ? at : typingAt);
      const bubbleBg = right ? ACCENT.info : isLight(mood) ? "#FFFFFF" : "rgba(255,255,255,.12)";
      const color = right ? "#FFF" : m.ink;
      return <div key={i} style={{display: "flex", flexDirection: right ? "row-reverse" : "row", alignItems: "flex-end", gap: 22,
        width: s.w - 40, ...pop(age, .6, 3, .62), transformOrigin: right ? "100% 100%" : "0% 100%"}}>
        {msg.cast && <Avatar id={msg.cast} mood={msg.mood} size={140}/>}
        <div style={{maxWidth: s.w - 180, padding: shown ? "38px 50px" : "40px 48px", borderRadius: 52,
          borderBottomLeftRadius: right ? 48 : 14, borderBottomRightRadius: right ? 14 : 48, background: bubbleBg,
          border: right || isLight(mood) ? "none" : `2px solid ${m.line}`, boxShadow: "0 20px 50px rgba(0,0,0,.25)"}}>
          {shown ? <>
            <div style={hanziStyle(Math.min(118, Math.floor((s.w - 284) / Math.max(1, Array.from(String(msg.text ?? "")).reduce((n, ch) => n + (PUNCT.test(ch) ? .5 : 1), 0)))), color)}>{msg.text}</div>
            {msg.pinyin && <div style={{fontFamily: FONT, fontSize: 46, fontWeight: 600, color: right ? "rgba(255,255,255,.85)" : m.muted, marginTop: 14}}>{msg.pinyin}</div>}
            {msg.sub && <div style={{fontFamily: FONT, fontSize: 40, fontWeight: 600, color: right ? "rgba(255,255,255,.85)" : m.muted, marginTop: 8}}>{msg.sub}</div>}
          </> : <div style={{display: "flex", gap: 16}}>{[0, 1, 2].map((k) =>
            <div key={k} style={{width: 28, height: 28, borderRadius: "50%", background: color, opacity: .35 + .65 * Math.sin(Math.PI * (((f + k * 5) % 18) / 18)) ** 2}}/>)}</div>}
        </div>
      </div>;
    })}
  </Center>;
};

/** Voice player: the waveform follows the real narration loudness once playing. */
const AudioStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const playing = Boolean(props.playing);
  const playAt = playing ? s.changed.playing ?? from : Infinity;
  const playAge = f - playAt;
  const cardW = Math.min(880, s.w), cardH = 500;
  const btn = {x: 120, y: 130};
  const bars = 40;
  const cursor = props.cursor && Number.isFinite(playAt) && playAt > from ? cursorAt([{frame: from + 2, x: cardW - 80, y: cardH + 80},
    {frame: playAt - 9, x: btn.x + 10, y: btn.y + 10, press: true}], f) : null;
  return <Center>
    <Glass mood={mood} style={{width: cardW, height: cardH, padding: 0, ...pop(f - from, .8, 2.6, .7)}}>
      {playing && [0, 1, 2].map((k) => {
        const t = ((playAge + k * 10) % 30) / 30;
        return playAge >= 0 && <div key={k} style={{position: "absolute", left: btn.x - 75 - 70 * t, top: btn.y - 75 - 70 * t, width: 150 + 140 * t, height: 150 + 140 * t,
          borderRadius: "50%", border: `4px solid ${ACCENT.brand}`, opacity: (1 - t) * .55}}/>;
      })}
      <div style={{position: "absolute", left: btn.x - 75, top: btn.y - 75, width: 150, height: 150, borderRadius: "50%", background: ACCENT.brand,
        display: "grid", placeItems: "center", boxShadow: `0 18px 40px ${ACCENT.brand}77`, scale: String(1 - (cursor && cursor.pressAge >= 0 && cursor.pressAge < 8 ? Math.sin(Math.PI * cursor.pressAge / 8) * .1 : 0))}}>
        <svg width="70" height="70" viewBox="0 0 40 40">{playing && playAge >= 0
          ? <g fill="#FFF"><rect x="9" y="7" width="8" height="26" rx="3"/><rect x="23" y="7" width="8" height="26" rx="3"/></g>
          : <path d="M12 7 L33 20 L12 33 Z" fill="#FFF" strokeLinejoin="round"/>}</svg>
      </div>
      <div style={{position: "absolute", left: 240, top: 66, right: 40}}>
        <div style={{display: "flex", alignItems: "center", gap: 18}}>
          {props.icon && <MeaningIcon kind={props.icon} age={f - from} size={70} tint={m.ink}/>}
          <div style={{fontFamily: props.labelHanzi ? HANZI_FONT : FONT, fontWeight: 800,
            fontSize: Math.min(60, Math.floor((cardW - (props.icon ? 310 : 230)) / Math.max(6, Array.from(String(props.label ?? "")).length * 0.56))),
            color: m.ink, whiteSpace: "nowrap"}}>{props.label ?? ""}</div>
        </div>
        <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 38, color: m.muted, marginTop: 10}}>
          {`0:${String(Math.max(0, Math.floor(playAge / 30))).length < 2 ? "0" : ""}${Math.max(0, Math.floor(playAge / 30))}`}</div>
      </div>
      <div style={{position: "absolute", left: 60, right: 60, bottom: 70, height: 200, display: "flex", alignItems: "center", gap: 8}}>
        {Array.from({length: bars}, (_, i) => {
          const live = playing && playAge >= 0;
          const amp = live ? env(s, f - (bars - 1 - i) * 1.5) : .06 + .05 * Math.sin(i * 1.7) ** 2;
          const hBar = 16 + Math.min(1, amp * 1.25) * 180;
          return <div key={i} style={{flex: 1, height: hBar, borderRadius: 99, background: live ? (i > bars - 6 ? ACCENT.brand : m.ink) : m.muted,
            opacity: live ? .45 + .55 * (i / bars) : .5}}/>;
        })}
      </div>
      {cursor && <Cursor {...cursor}/>}
    </Glass>
  </Center>;
};

const BookStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from} = s;
  const confusedAge = props.state === "confused" ? ageOf(s, "state") : -1;
  return <Center><div style={{...pop(f - from, .7, 2.4, .7)}}><OpenBook age={f - from} chars={props.chars} confusedAge={confusedAge} size={Math.min(900, s.w)}/></div></Center>;
};

/** Phone sliding up with a genuine capture, or ringing with a generic incoming-call screen. */
const PhoneStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from} = s;
  const age = f - from;
  const rise = spring(age, 1.9, .72);
  const ringing = Boolean(props.ring);
  const callScreen = ringing || Boolean(props.call);
  const typing = !callScreen && props.typing ? props.typing as {pinyin: string; candidates?: string[]; pick?: number; text?: string} : null;
  const burst = ringing ? (Math.floor(age / 16) % 2 === 0 ? 1 : .25) : 0;
  const jitter = ringing && age > 6 ? Math.sin(age * 2.6) * 9 * burst : 0;
  const insideBag = props.inside === "bag";
  // A free phone is large and may run past the stage bottom like a held device; inside the bag it peeks out.
  const width = insideBag ? Math.min(props.width ?? 420, s.h * .45) : Math.min(props.width ?? 540, s.w * .6, (s.h - 24) / 2.08);
  const logoAge = props.logo ? ageOf(s, "logo") : -99;
  const ringAge = ringing ? ageOf(s, "ring") : -1;
  if (typing) return <Center><div style={{translate: `0 ${(1 - rise) * 700}px`, filter: age < 6 ? `blur(${(1 - age / 6) * 10}px)` : undefined}}>
    <PhoneTyping typing={typing} age={s.f - s.when((q) => Boolean(q.typing?.pinyin))} w={s.w} h={s.h}
      pickAge={typing.pick === undefined ? -1 : s.f - s.when((q) => q.typing?.pick !== undefined)}/></div></Center>;
  const phone = <div style={{position: "relative", translate: `${jitter}px ${(1 - rise) * (insideBag ? 340 : 900)}px`,
    rotate: `${(1 - rise) * 9 + jitter * .25}deg`, filter: age < 6 ? `blur(${(1 - age / 6) * 10}px)` : undefined}}>
    <PhoneFrame screen={callScreen ? undefined : props.screen} crop={props.cropY ? {y: props.cropY} : undefined} width={width}>
      {callScreen && <div style={{position: "absolute", inset: 0, background: "linear-gradient(180deg,#14281F 0%,#0A0D12 70%)",
        display: "flex", flexDirection: "column", alignItems: "center", paddingTop: width * .3, fontFamily: FONT, color: "#FFF"}}>
        <div style={{fontSize: width * .07, opacity: .7, fontWeight: 600}}>{props.subtitle ?? ""}</div>
        <div style={{fontSize: width * .11, fontWeight: 800, marginTop: 10, textAlign: "center", padding: "0 20px"}}>{props.title ?? ""}</div>
        <div style={{marginTop: width * .12, width: width * .36, height: width * .36, borderRadius: "50%", background: "rgba(255,255,255,.14)",
          display: "grid", placeItems: "center", fontSize: width * .2, fontWeight: 800}}>?</div>
        <div style={{position: "absolute", bottom: width * .22, left: 0, right: 0, display: "flex", justifyContent: "space-around"}}>
          <div style={{width: width * .2, height: width * .2, borderRadius: "50%", background: "#FF3B30"}}/>
          <div style={{width: width * .2, height: width * .2, borderRadius: "50%", background: "#34C759",
            scale: String(1 + .12 * Math.sin(age / 3) ** 2), boxShadow: "0 0 30px #34C75999"}}/>
        </div>
      </div>}
    </PhoneFrame>
    {ringing && ringAge >= 0 && [0, 1, 2].map((k) => {
      const t = ((age + k * 6) % 18) / 18;
      return [-1, 1].map((side) => <svg key={k + "-" + side} width="140" height="260" viewBox="0 0 70 130"
        style={{position: "absolute", top: width * .5, [side < 0 ? "left" : "right"]: -110 - t * 40, opacity: (1 - t) * burst, scale: side < 0 ? "-1 1" : undefined}}>
        <path d={`M${10 + k * 16} 15 Q${50 + k * 16} 65 ${10 + k * 16} 115`} stroke={ACCENT.good} strokeWidth="8" fill="none" strokeLinecap="round"/>
      </svg>);
    })}
    {props.logo && logoAge >= 0 && <div style={{position: "absolute", right: -width * .32, top: width * .25, display: "flex", alignItems: "center", gap: 16,
      ...pop(logoAge, .3, 2.8, .55)}}>
      <LogoTile size={width * .42}/>
    </div>}
  </div>;
  return <Center style={{justifyContent: insideBag ? "flex-end" : "flex-start", paddingTop: insideBag ? 0 : 24}}>
    {insideBag ? <div style={{position: "relative", height: s.h, width: s.w, display: "flex", justifyContent: "center", alignItems: "flex-start", paddingTop: 10}}>
      {phone}
      <div style={{position: "absolute", bottom: -20, left: "50%", marginLeft: -330}}><Bag age={age} size={660}/></div>
    </div> : phone}
  </Center>;
};

const ObjectStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const age = f - from;
  const kind = props.kind as string;
  const stateAge = ageOf(s, "state"), state = props.state as string | undefined;
  const emerge = props.emerge ? spring(age, 2.2, .55) : 1;
  const enter: CSSProperties = props.emerge ? {translate: `0 ${(1 - emerge) * 420}px`, opacity: clamp01(age / 3)} : pop(age, .6, 2.4, .62);
  let body: ReactNode;
  if (kind === "bag") body = <Bag age={age} ribbon={props.ribbon} ribbonAge={ageOf(s, "ribbon")} tag={props.tag} tagAge={ageOf(s, "tag")} size={Math.min(640, s.w * .7)}/>;
  else if (kind === "cup") body = <Cup age={age} size={Math.min(520, s.h * .78)} spillAge={state === "spilled" ? stateAge : -1}/>;
  else if (kind === "gift") body = <Gift age={age} ghost={state === "missing" || state === "missing-x"} size={Math.min(500, s.w * .55)}/>;
  else if (kind === "train") body = <Train age={age} size={Math.min(940, s.w)}/>;
  else if (kind === "shop") body = <Shop age={age} size={Math.min(640, s.h * .82)}/>;
  else body = <div style={{width: 400, height: 400, borderRadius: 96, display: "grid", placeItems: "center", background: m.surface, border: `3px solid ${m.line}`}}>
    <MeaningIcon kind={kind} age={age} size={290} tint={m.ink}/></div>;
  const badge = state === "crossed" || state === "missing-x" ? "✕" : state === "missing" ? "?" : state === "ok" ? "✓" : null;
  const dim = state === "crossed" ? 1 - .45 * easeOut(stateAge / 8) : 1;
  return <Center>
    <div style={{position: "relative", ...enter, opacity: (enter.opacity as number ?? 1) * dim}}>
      {body}
      {badge && <Badge glyph={badge} age={stateAge} size={140} style={{right: -30, top: -20}}/>}
      {state === "crossed" && <svg style={{position: "absolute", inset: 0, overflow: "visible"}} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <line x1="8" y1="90" x2={8 + 84 * easeOut(stateAge / 8)} y2={90 - 80 * easeOut(stateAge / 8)} stroke={ACCENT.bad} strokeWidth="3.5" strokeLinecap="round"/></svg>}
    </div>
    {props.label && <Pill text={props.label} age={ageOf(s, "label") - (s.changed.label === from ? 10 : 0)} mood={mood} tone={props.labelTone}/>}
  </Center>;
};

/** Two identical objects trade places along arcs: the mix-up happens on screen. */
const SwapStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from} = s;
  const age = f - from, swapAge = props.state === "swap" ? ageOf(s, "state") : -1;
  const t = swapAge >= 0 ? easeInOut(swapAge / 18) : 0;
  const spread = Math.min(250, s.w * .27);
  const item = (side: number, tint: string) => {
    const x = lerp(side * spread, -side * spread, t), y = -Math.sin(Math.PI * t) * 150 * side;
    return <div style={{position: "absolute", left: "50%", top: "50%", translate: `${x - 200}px ${y - 170}px`, ...pop(age - (side > 0 ? 4 : 0), .5, 2.6, .6)}}>
      <Bag age={age} size={400} tint={tint}/></div>;
  };
  return <div style={{position: "absolute", inset: 0}}>
    {item(-1, "#17A08E")}{item(1, "#169A89")}
    {swapAge >= 0 && <svg width="300" height="200" viewBox="0 0 300 200" style={{position: "absolute", left: "50%", top: "50%", marginLeft: -150, marginTop: -100, overflow: "visible"}}>
      <path d="M40 70 Q150 -10 260 70" stroke="#FFF" strokeWidth="10" fill="none" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - easeOut(swapAge / 10)}/>
      <path d="M260 130 Q150 210 40 130" stroke="#FFF" strokeWidth="10" fill="none" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - easeOut((swapAge - 4) / 10)}/>
      <path d="M232 46 L262 72 L226 84" stroke="#FFF" strokeWidth="10" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={easeOut((swapAge - 8) / 4)}/>
      <path d="M68 154 L38 128 L74 116" stroke="#FFF" strokeWidth="10" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={easeOut((swapAge - 12) / 4)}/>
    </svg>}
    {swapAge >= 18 && <Badge glyph="?" age={swapAge - 18} size={130} style={{left: "50%", top: "50%", marginLeft: -65, marginTop: -230}}/>}
  </div>;
};

const bezier = (p: number[][], t: number) => {
  const u = 1 - t;
  return [0, 1].map((k) => u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]);
};

/** Two places joined by a dashed path that draws; a traveller moves along it. */
const RouteStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const age = f - from;
  const pts = [[190, s.h - 190], [180, s.h * .25], [s.w - 360, s.h - 100], [s.w - 190, 190]];
  const d = `M${pts[0][0]} ${pts[0][1]} C${pts[1][0]} ${pts[1][1]} ${pts[2][0]} ${pts[2][1]} ${pts[3][0]} ${pts[3][1]}`;
  const draw = easeInOut((age - 4) / 16);
  const travel = easeInOut((age - 12) / 22);
  const at = bezier(pts, props.reverse ? 1 - travel : travel);
  const node = (p: number[], n: {icon: string; label?: string}, k: number, target: boolean) =>
    <div key={k} style={{position: "absolute", left: p[0] - 120, top: p[1] - 120, width: 240, display: "flex", flexDirection: "column", alignItems: "center", ...pop(age - k * 5)}}>
      <div style={{width: 240, height: 240, borderRadius: "50%", background: isLight(mood) ? "#FFF" : "rgba(255,255,255,.1)", display: "grid", placeItems: "center",
        border: `5px solid ${target ? ACCENT.gold : m.line}`, boxShadow: target ? `0 0 ${30 + 20 * Math.sin(age / 4) ** 2}px ${ACCENT.gold}88` : "0 20px 40px rgba(0,0,0,.25)"}}>
        <MeaningIcon kind={n.icon} age={Math.max(0, age - k * 5)} size={150} tint={m.ink}/></div>
      {n.label && <div style={{marginTop: 16, fontFamily: FONT, fontWeight: 800, fontSize: 42, color: m.ink, whiteSpace: "nowrap", ...reveal(age - 8 - k * 4)}}>{n.label}</div>}
    </div>;
  return <div style={{position: "absolute", inset: 0}}>
    <svg width={s.w} height={s.h} style={{position: "absolute", inset: 0, overflow: "visible"}}>
      <path d={d} stroke={m.line} strokeWidth="12" fill="none" strokeLinecap="round"/>
      <path d={d} stroke={ACCENT.gold} strokeWidth="12" fill="none" strokeLinecap="round" strokeDasharray="2 30" pathLength={1}
        style={{strokeDasharray: `${draw} 1`}}/>
      <path d={d} stroke={ACCENT.gold} strokeWidth="12" fill="none" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} opacity=".9"/>
    </svg>
    {node(pts[0], props.from, 0, Boolean(props.reverse))}
    {node(pts[3], props.to, 1, !props.reverse)}
    {age > 10 && <div style={{position: "absolute", left: at[0] - 60, top: at[1] - 60, ...pop(age - 12, .3)}}><Avatar id={props.traveller ?? "panda"} size={120}/></div>}
  </div>;
};

/** Grid of options: a focus ring scans, the cursor picks the answer, it turns green. */
const ChoiceStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const options: string[] = props.options;
  const tile = Math.min(300, (s.h - 120) / 2, (s.w - 80) / 2);
  const gap = 40, gridW = tile * 2 + gap;
  const posOf = (i: number) => ({x: (i % 2) * (tile + gap), y: Math.floor(i / 2) * (tile + gap)});
  const focus = typeof props.focus === "number" ? props.focus : -1;
  const focusAge = ageOf(s, "focus");
  const picked = props.pick !== undefined;
  const pickAt = picked ? s.changed.pick : Infinity;
  const pickAge = f - pickAt;
  const answerIndex = options.indexOf(props.answer);
  const fp = focus >= 0 ? posOf(focus) : null;
  const pointsFrames: {frame: number; x: number; y: number; press?: boolean}[] = [{frame: from + 2, x: gridW + 80, y: gridW + 60}];
  for (const step of (props.__focusFrames ?? []) as {frame: number; index: number}[]) {const p = posOf(step.index); pointsFrames.push({frame: step.frame, x: p.x + tile * .62, y: p.y + tile * .62});}
  if (picked) {const p = posOf(answerIndex); pointsFrames.push({frame: pickAt - 9, x: p.x + tile * .55, y: p.y + tile * .58, press: true});}
  const cursor = cursorAt(pointsFrames, f);
  return <Center>
    <div style={{position: "relative", width: gridW, height: gridW}}>
      {options.map((ch, i) => {
        const p = posOf(i), age = f - from - i * 3;
        const isAnswer = i === answerIndex && picked && pickAge >= 0;
        const charCount = Math.max(1, [...ch].length);
        const choiceFontPx = Math.min(tile * .56, (tile * .82) / charCount);
        return <div key={i} style={{position: "absolute", left: p.x, top: p.y, width: tile, height: tile, borderRadius: tile * .16,
          background: isAnswer ? "#E9FCEF" : "#FFFFFF", border: `5px solid ${isAnswer ? ACCENT.good : "rgba(0,0,0,.06)"}`,
          boxShadow: isAnswer ? `0 0 50px ${ACCENT.good}88` : "0 24px 50px rgba(0,0,0,.25)", display: "flex", flexDirection: "column",
          alignItems: "center", justifyContent: "center", padding: "0 12px", boxSizing: "border-box", ...pop(age, .5, 2.8, .62),
          scale: String((age < 0 ? 0 : 1) * (isAnswer && pickAge < 10 ? 1 - Math.sin(Math.PI * pickAge / 10) * .06 : 1))}}>
          <div style={{...hanziStyle(choiceFontPx, isAnswer ? "#0E7A3B" : "#14161C"), whiteSpace: "nowrap", textAlign: "center"}}>{ch}</div>
          {isAnswer && props.pinyin && <div style={{fontFamily: FONT, fontSize: tile * .13, fontWeight: 700, color: "#0E7A3B", marginTop: 8, ...reveal(pickAge - 3)}}>{props.pinyin}</div>}
        </div>;
      })}
      {fp && !picked && <div style={{position: "absolute", left: fp.x - 12, top: fp.y - 12, width: tile + 24, height: tile + 24, borderRadius: tile * .2,
        border: `7px solid ${ACCENT.gold}`, boxShadow: `0 0 40px ${ACCENT.gold}99`, ...pop(focusAge, .85, 4, .6)}}/>}
      {picked && pickAge >= 6 && <Badge glyph="✓" age={pickAge - 6} size={120} style={{left: posOf(answerIndex).x + tile - 80, top: posOf(answerIndex).y - 40}}/>}
      {props.cursor !== false && <Cursor {...cursor} opacity={clamp01((f - from - 4) / 6) * (m ? 1 : 1)}/>}
    </div>
  </Center>;
};


/**
 * A thick hand-drawn-style arrow that draws itself from `from` to `tip` along a
 * gentle curve, then nudges toward the tip in a steady rhythm: «сюда».
 */
const PointerArrow: React.FC<{from: {x: number; y: number}; tip: {x: number; y: number}; age: number; width?: number; color?: string}> =
  ({from, tip, age, width = 26, color = ACCENT.gold}) => {
  if (age < 0) return null;
  const dx = tip.x - from.x, dy = tip.y - from.y, len = Math.hypot(dx, dy) || 1;
  // Control point bowed to the outside of the bend, like the owner's marker arrows.
  const ctrl = {x: from.x + dx * .5 + (dy / len) * len * .22, y: from.y + dy * .5 - (dx / len) * len * .22};
  const draw = easeOut(age / 12);
  const end = {x: tip.x - ctrl.x, y: tip.y - ctrl.y}, endLen = Math.hypot(end.x, end.y) || 1;
  const ux = end.x / endLen, uy = end.y / endLen;
  const nudge = age > 12 ? 18 * (.5 + .5 * Math.sin((age - 12) / 4)) : 0;
  const head = width * 2.6;
  const left = {x: tip.x - ux * head - uy * head * .62, y: tip.y - uy * head + ux * head * .62};
  const right = {x: tip.x - ux * head + uy * head * .62, y: tip.y - uy * head - ux * head * .62};
  return <svg style={{position: "absolute", left: 0, top: 0, width: 1, height: 1, overflow: "visible",
    translate: `${ux * nudge}px ${uy * nudge}px`, filter: `drop-shadow(0 10px 22px rgba(0,0,0,.35)) drop-shadow(0 0 18px ${color}88)`}}>
    <path d={`M ${from.x} ${from.y} Q ${ctrl.x} ${ctrl.y} ${tip.x - ux * head * .6} ${tip.y - uy * head * .6}`} stroke={color} strokeWidth={width}
      strokeLinecap="round" fill="none" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw}/>
    {age >= 9 && <polygon points={`${tip.x},${tip.y} ${left.x},${left.y} ${right.x},${right.y}`} fill={color} stroke={color}
      strokeWidth={width * .4} strokeLinejoin="round" style={{opacity: clamp01((age - 9) / 3)}}/>}
  </svg>;
};

/**
 * «Сюда»: a big arrow leaves the safe band toward the platform's own UI below it
 * (the channel name or username of Shorts / Reels / TikTok), with pulse rings at the edge.
 */
const PointStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const age = f - (s.changed.toward ?? from);
  const toward = (props.toward ?? "bottom-left") as string;
  const tip = toward === "bottom-right" ? {x: s.w - 30, y: s.h - 10} : toward === "bottom" ? {x: s.w / 2, y: s.h - 10} : {x: 30, y: s.h - 10};
  const start = toward === "bottom-right" ? {x: s.w * .22, y: s.h * .16} : toward === "bottom" ? {x: s.w * .5, y: s.h * .08} : {x: s.w * .78, y: s.h * .16};
  const labelAge = ageOf(s, "label") - 4;
  return <div style={{position: "absolute", inset: 0}}>
    {age >= 12 && [0, 1, 2].map((k) => {
      const t = ((age - 12 + k * 10) % 30) / 30;
      return <div key={k} style={{position: "absolute", left: tip.x - 70, top: tip.y - 70, width: 140, height: 140, borderRadius: "50%",
        border: `8px solid ${ACCENT.gold}`, opacity: (1 - t) * .8, scale: String(.4 + t * 1.4)}}/>;
    })}
    <PointerArrow from={start} tip={tip} age={age} width={34}/>
    {props.label && <div style={{position: "absolute", top: start.y - 130, ...(toward === "bottom-right" ? {left: 0} : {right: 0}), display: "flex", justifyContent: "center"}}>
      <div style={{...reveal(labelAge), padding: "22px 40px", borderRadius: 999, background: m.surface, border: `3px solid ${m.line}`,
        color: m.ink, fontFamily: FONT, fontWeight: 800, fontSize: 54, whiteSpace: "nowrap"}}>{props.label}</div>
    </div>}
  </div>;
};

/** Genuine capture crop in a frame; `marked` rings the real region, with ✓ or (`pointer`) a «сюда» arrow onto it. */
const ScreenStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const c = props.crop as {x: number; y: number; width: number; height: number; sourceWidth: number};
  const scale = Math.min(s.w / c.width, (s.h - 20) / c.height);
  const w = c.width * scale, h = c.height * scale;
  const age = f - from;
  const push = 1 + .03 * clamp01(age / 120);
  const markAge = props.marked ? ageOf(s, "marked") : -1;
  const r = props.ring as {x: number; y: number; width: number; height: number} | undefined;
  return <Center>
    <div style={{position: "relative", width: w, height: h, ...reveal(age, 10, 18, 80)}}>
      <div style={{position: "absolute", inset: 0, borderRadius: 44, overflow: "hidden", border: `3px solid ${m.line}`, boxShadow: "0 40px 90px rgba(0,0,0,.4)"}}>
        <Img src={staticFile(props.image)} style={{position: "absolute", left: -c.x * scale, top: -c.y * scale, width: c.sourceWidth * scale, scale: String(push), transformOrigin: "50% 50%"}}/>
      </div>
      {r && markAge >= 0 && <svg width={w} height={h} style={{position: "absolute", inset: 0, overflow: "visible"}}>
        <rect x={(r.x - c.x) * scale - 14} y={(r.y - c.y) * scale - 14} width={r.width * scale + 28} height={r.height * scale + 28} rx="34"
          stroke={ACCENT.good} strokeWidth="10" fill="none" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - easeOut(markAge / 12)}
          style={{filter: `drop-shadow(0 0 16px ${ACCENT.good})`}}/>
      </svg>}
      {r && markAge >= 8 && !props.pointer && <Badge glyph="✓" age={markAge - 8} size={120} style={{left: (r.x - c.x + r.width) * scale - 30, top: (r.y - c.y) * scale - 70}}/>}
      {r && props.pointer && (() => {
        const rx = (r.x - c.x) * scale, ry = (r.y - c.y) * scale, rw = r.width * scale, rh = r.height * scale;
        const fromBelow = ry < 260;
        const tip = {x: rx + rw * .72, y: fromBelow ? ry + rh + 22 : ry - 22};
        const start = {x: Math.min(w - 10, tip.x + 170), y: fromBelow ? Math.min(h + 120, tip.y + 260) : tip.y - 260};
        return <PointerArrow from={start} tip={tip} age={markAge - 4}/>;
      })()}
    </div>
  </Center>;
};

const LinkNode: React.FC<{node: Record<string, any>; s: StageInput; age: number; glow: boolean}> = ({node, s, age, glow}) => {
  const m = moodOf(s.mood);
  const hanziText = String(node.hanzi ?? "");
  const hanziPx = Math.min(200, Math.floor(288 / Math.max(1, Array.from(hanziText).length)));
  const box: CSSProperties = {width: 330, height: 330, borderRadius: 72, display: "grid", placeItems: "center", padding: "0 16px", boxSizing: "border-box", background: node.hanzi ? "#FFFFFF" : m.surface,
    border: `4px solid ${glow ? ACCENT.gold : m.line}`, boxShadow: glow ? `0 0 50px ${ACCENT.gold}88` : "0 24px 50px rgba(0,0,0,.3)", ...pop(age)};
  return <div style={{display: "flex", flexDirection: "column", alignItems: "center"}}>
    <div style={box}>
      {node.hanzi && <div style={{...hanziStyle(hanziPx, "#14161C"), textAlign: "center", whiteSpace: "nowrap"}}>{node.hanzi}</div>}
      {node.kind === "wave" && <div style={{display: "flex", alignItems: "center", gap: 9, height: 200}}>
        {Array.from({length: 11}, (_, i) => <div key={i} style={{width: 14, borderRadius: 9, background: m.ink,
          height: 20 + Math.min(1, env(s, s.f - i * 2) * 1.3) * 170}}/>)}</div>}
      {node.icon && <MeaningIcon kind={node.icon} age={Math.max(0, age)} size={210} tint={m.ink}/>}
    </div>
    {node.label && <div style={{marginTop: 22, fontFamily: FONT, fontWeight: 800, fontSize: 46, color: m.ink, ...reveal(age - 6)}}>{node.label}</div>}
  </div>;
};

const LinkStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from} = s;
  const linkAge = props.linked ? ageOf(s, "linked") : -1;
  const draw = linkAge >= 0 ? easeOut(linkAge / 12) : 0;
  return <Center>
    <div style={{position: "relative", width: s.w, display: "flex", justifyContent: "space-between", alignItems: "center"}}>
      <LinkNode node={props.left} s={s} age={f - from} glow={linkAge >= 12}/>
      <LinkNode node={props.right} s={s} age={f - (props.rightAt ?? s.changed.right ?? from) - 6} glow={linkAge >= 12}/>
      <svg width={s.w} height="40" style={{position: "absolute", left: 0, top: "40%", overflow: "visible"}}>
        <line x1={340} x2={340 + (s.w - 680) * draw} y1="20" y2="20" stroke={ACCENT.gold} strokeWidth="12" strokeLinecap="round"/>
        {linkAge > 12 && [0, 1].map((k) => {const t = ((linkAge + k * 12) % 24) / 24;
          return <circle key={k} cx={340 + (s.w - 680) * t} cy="20" r="16" fill="#FFF" opacity={Math.sin(Math.PI * t)}/>;})}
      </svg>
      {linkAge >= 6 && <div style={{position: "absolute", left: "50%", top: "40%", marginLeft: -60, marginTop: -40, width: 120, height: 120, borderRadius: "50%",
        background: ACCENT.gold, display: "grid", placeItems: "center", ...pop(linkAge - 6, .2, 3, .5), boxShadow: `0 0 40px ${ACCENT.gold}`}}>
        <svg width="70" height="70" viewBox="0 0 40 40" fill="none" stroke="#FFF" strokeWidth="5" strokeLinecap="round">
          <path d="M17 23 a6 6 0 0 1 0 -8.5 l5 -5 a6 6 0 0 1 8.5 8.5 l-2.5 2.5"/><path d="M23 17 a6 6 0 0 1 0 8.5 l-5 5 a6 6 0 0 1 -8.5 -8.5 l2.5 -2.5"/></svg>
      </div>}
    </div>
  </Center>;
};

/** Practice progress: percent counts up, the bar fills, item chips get ticks. */
const ProgressStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const runAge = props.run === false ? -1 : f - (s.changed.run ?? from) - 6;
  const value = props.value ?? 100;
  const p = runAge >= 0 ? easeInOut(runAge / 34) : 0;
  const items: string[] = props.items ?? [];
  return <Center>
    <Glass mood={mood} style={{width: Math.min(880, s.w), padding: "54px 60px", ...pop(f - from, .8, 2.6, .7)}}>
      <div style={{display: "flex", justifyContent: "space-between", alignItems: "baseline"}}>
        <div style={{fontFamily: FONT, fontWeight: 800, fontSize: 56, color: m.ink}}>{props.label}</div>
        <div style={{fontFamily: FONT, fontWeight: 900, fontSize: 130, color: ACCENT.good, fontVariantNumeric: "tabular-nums"}}>{Math.round(value * p)}%</div>
      </div>
      <div style={{marginTop: 30, height: 34, borderRadius: 99, background: m.line, overflow: "hidden"}}>
        <div style={{width: `${p * 100}%`, height: "100%", borderRadius: 99, background: `linear-gradient(90deg, ${ACCENT.good}, #7CF0B0)`}}/></div>
      {items.length > 0 && <div style={{display: "flex", gap: 26, marginTop: 46, justifyContent: "center"}}>
        {items.map((ch, i) => {
          const done = p >= (i + 1) / items.length - .001;
          const doneAt = runAge - ((i + 1) / items.length) * 30;
          return <div key={i} style={{position: "relative", width: 170, height: 170, borderRadius: 40, background: "#FFF", display: "grid", placeItems: "center",
            border: `5px solid ${done ? ACCENT.good : "transparent"}`, minWidth: 0, containerType: "inline-size", ...pop(f - from - 6 - i * 3)}}>
            <div style={{...hanziStyle(110, "#14161C"), fontSize: `min(110px, ${88 / Math.max(1, Array.from(ch).length)}cqw)`}}>{ch}</div>
            {done && <Badge glyph="✓" age={doneAt} size={70} style={{right: -18, top: -18}}/>}
          </div>;
        })}
      </div>}
    </Glass>
  </Center>;
};

/** The real HSK AI logo lands with a glow; Hanzi tiles fly in around the wordmark. */
const LogoStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const age = f - from;
  const tiles: string[] = props.tiles ?? [];
  const tilesAge = ageOf(s, "tiles") - (s.changed.tiles === from ? 14 : 0);
  const word = "HSK AI";
  return <Center>
    <div style={{position: "relative", ...pop(age, .3, 2.6, .55)}}>
      <div style={{position: "absolute", inset: -60, borderRadius: "50%", background: `radial-gradient(circle, ${ACCENT.brand}66, transparent 65%)`,
        opacity: .6 + .4 * Math.sin(age / 6) ** 2}}/>
      <LogoTile size={300}/>
    </div>
    <div style={{display: "flex", gap: 6, marginTop: 46}}>
      {Array.from(word).map((ch, i) => <span key={i} style={{fontFamily: FONT, fontWeight: 900, fontSize: 128, color: i >= 4 ? ACCENT.brand : m.ink,
        letterSpacing: "-.02em", ...reveal(age - 6 - i * 2, 9, 16, 30), width: ch === " " ? 36 : undefined}}>{ch}</span>)}
    </div>
    {tiles.length > 0 && <div style={{display: "flex", gap: 22, marginTop: 40}}>
      {tiles.map((ch, i) => {
        const a = tilesAge - i * 3, t = spring(a, 2.4, .62);
        return <div key={i} style={{width: 150, height: 150, borderRadius: 36, background: "#FFF", display: "grid", placeItems: "center",
          boxShadow: "0 18px 40px rgba(0,0,0,.25)", opacity: a < 0 ? 0 : 1, translate: `${(1 - t) * (i - (tiles.length - 1) / 2) * 160}px ${(1 - t) * 260}px`,
          rotate: `${(1 - t) * (i % 2 ? 24 : -24)}deg`}}><div style={hanziStyle(96, "#14161C")}>{ch}</div></div>;
      })}
    </div>}
  </Center>;
};

/** A ring draws itself around ? or ! (an open question / a known problem). */
const QuestionStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from} = s;
  const age = f - from;
  const draw = easeInOut(age / 22), r = 200;
  const color = props.tone ? ACCENT[props.tone] : "#9B8CFF";
  const angle = -90 + 360 * draw;
  const hx = 260 + r * Math.cos(angle * Math.PI / 180), hy = 260 + r * Math.sin(angle * Math.PI / 180);
  return <Center>
    <div style={{position: "relative", width: 520, height: 520}}>
      <svg width="520" height="520" style={{position: "absolute", inset: 0}}>
        <circle cx="260" cy="260" r={r} stroke={color} strokeWidth="18" fill="none" strokeLinecap="round" pathLength={1} strokeDasharray={1}
          strokeDashoffset={1 - draw} transform="rotate(-90 260 260)" style={{filter: `drop-shadow(0 0 18px ${color}aa)`}}/>
        <circle cx={hx} cy={hy} r="22" fill="#FFF" opacity={draw < 1 ? 1 : .0}/>
      </svg>
      <div style={{position: "absolute", inset: 0, display: "grid", placeItems: "center", fontFamily: FONT, fontWeight: 900, fontSize: 250, color: "#FFF", ...pop(age - 6, .3, 3, .5)}}>{props.glyph ?? "?"}</div>
    </div>
  </Center>;
};

/** Big answer buttons; `active` index is pressed by the cursor and lights up. */
const ButtonsStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const items: {label: string; tone: string}[] = props.items;
  const active = typeof props.active === "number" ? props.active : -1;
  const activeAt = active >= 0 ? s.changed.active ?? from : Infinity;
  const bw = Math.min(700, s.w - 80), bh = 170, gap = 50;
  const total = items.length * bh + (items.length - 1) * gap;
  const pts: {frame: number; x: number; y: number; press?: boolean}[] = [{frame: from + 2, x: bw + 60, y: total + 80}];
  for (const st of (props.__activeFrames ?? []) as {frame: number; index: number}[]) pts.push({frame: st.frame - 9, x: bw * .72, y: st.index * (bh + gap) + bh * .6, press: true});
  const cursor = cursorAt(pts, f);
  return <Center>
    <div style={{position: "relative", width: bw, height: total}}>
      {items.map((item, i) => {
        const on = i === active && f >= activeAt;
        const onAge = f - activeAt;
        const pressed = on && onAge < 10 ? Math.sin(Math.PI * onAge / 10) * .06 : 0;
        return <div key={i} style={{position: "absolute", left: 0, top: i * (bh + gap), width: bw, height: bh, borderRadius: 999,
          background: on ? ACCENT[item.tone] : m.surface, border: `4px solid ${on ? "#FFFFFF66" : m.line}`, display: "flex", alignItems: "center",
          justifyContent: "center", gap: 26, fontFamily: FONT, fontWeight: 800, fontSize: 76, color: on ? "#FFF" : m.ink,
          boxShadow: on ? `0 0 60px ${ACCENT[item.tone]}aa` : "0 20px 40px rgba(0,0,0,.25)", ...pop(f - from - i * 4, .6),
          scale: String((f - from - i * 4 < 0 ? 0 : 1) - pressed)}}>
          {on && <span style={{fontSize: 70}}>{item.tone === "good" ? "✓" : item.tone === "bad" ? "✕" : "•"}</span>}{item.label}
        </div>;
      })}
      <Cursor {...cursor} opacity={clamp01((f - from - 4) / 6)}/>
    </div>
  </Center>;
};

/** Icon tiles that appear one by one, joined by a dashed line. */
const IconsStage: React.FC<{s: StageInput}> = ({s}) => {
  const {props, f, from, mood} = s, m = moodOf(mood);
  const items: {icon: string; label?: string}[] = props.items;
  const count = props.count ?? items.length;
  const size = Math.min(230, (s.w - (items.length - 1) * 40) / items.length);
  return <Center>
    <div style={{display: "flex", gap: 40, alignItems: "flex-start"}}>
      {items.map((item, i) => {
        const at = s.when((p) => (p.count ?? items.length) > i);
        const age = f - at - (at === from ? i * 5 : 0);
        return i < count && <div key={i} style={{display: "flex", flexDirection: "column", alignItems: "center", width: size, ...pop(age)}}>
          <div style={{width: size, height: size, borderRadius: size * .26, background: m.surface, border: `3px solid ${m.line}`, display: "grid", placeItems: "center"}}>
            <MeaningIcon kind={item.icon} age={Math.max(0, age)} size={size * .66} tint={m.ink}/></div>
          {item.label && <div style={{marginTop: 18, fontFamily: item.label.match(/[㐀-鿿]/u) ? HANZI_FONT : FONT, fontWeight: 800, fontSize: 40, color: m.ink, whiteSpace: "nowrap", ...reveal(age - 5)}}>{item.label}</div>}
        </div>;
      })}
    </div>
  </Center>;
};

const STAGES: Record<string, React.FC<{s: StageInput}>> = {
  hanzi: HanziStage, chat: ChatStage, audio: AudioStage, book: BookStage, phone: PhoneStage, object: ObjectStage, swap: SwapStage,
  route: RouteStage, choice: ChoiceStage, screen: ScreenStage, link: LinkStage, progress: ProgressStage, logo: LogoStage, point: PointStage,
  question: QuestionStage, buttons: ButtonsStage, icons: IconsStage, scene: SceneStage,
  ...SHOP_STAGES,
};

const hanziUnits = (text: unknown) => Array.from(String(text ?? "")).reduce((n, ch) => n + (PUNCT.test(ch) ? .5 : 1), 0);

/**
 * Height a stage needs at width `w` for its fullest state (all steps applied).
 * 0 = the stage sizes itself from the available height. The track scales a
 * taller stage down so nothing leaves the platform-safe band.
 */
export function stageNaturalHeight(p: Record<string, any>, w: number): number {
  const label = p.label ? 110 : 0;
  switch (p.type) {
  case "hanzi": {
    const size = Math.min(p.size ?? 230, (w - 40) / Math.max(1, hanziUnits(p.text)));
    return size * 1.08 + (p.pinyin ? 84 : 0) + (p.meaning ? 110 : 0) + (p.objects?.length ? 246 : 0) + 40;
  }
  case "chat": return (p.messages as any[]).reduce((n, m) => n + 76 + 118 + (m.pinyin ? 60 : 0) + (m.sub ? 50 : 0) + 40, 0);
  case "audio": return 520;
  case "book": return Math.min(900, w) * .62 + 30;
  case "object":
    if (p.kind === "bag") return Math.min(640, w * .7) * .82 + 90 + label;
    if (p.kind === "gift") return Math.min(500, w * .55) * .95 + 40 + label;
    if (p.kind === "train") return Math.min(940, w) * .5 + label;
    if (p.kind === "cup" || p.kind === "shop") return 0;
    return 400 + label;
  case "swap": return 560;
  case "scene": return sceneNaturalHeight(w);
  case "link": return 440;
  case "progress": return (p.items?.length ? 560 : 330);
  case "logo": return 300 + 46 + 140 + (p.tiles?.length ? 190 : 0) + 40;
  case "question": return 540;
  case "buttons": return (p.items as any[]).length * 220;
  case "icons": return Math.min(230, (w - ((p.items as any[]).length - 1) * 40) / (p.items as any[]).length) + 80;
  default: return shopStageNaturalHeight(p);
  }
}

export const Stage: React.FC<{s: StageInput}> = ({s}) => {
  const Component = STAGES[s.props.type];
  if (!Component) throw Error(`Unknown live stage "${s.props.type}"`);
  return <Component s={s}/>;
};
