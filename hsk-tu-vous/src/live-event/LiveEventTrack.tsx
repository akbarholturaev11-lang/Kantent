import type {CSSProperties} from "react";
import {AbsoluteFill, Img, useCurrentFrame} from "remotion";
import {MeaningIcon} from "../pro-motion/MeaningIcons";
import {svgUri, aspect} from "../IllustratedLessonScene";
import {headlineFit, stageStateAt} from "../../scripts/live-event-plan.mjs";
import type {CompiledLiveEvent, CompiledLiveEvents} from "../../scripts/live-event-plan.mjs";
import {ACCENT, FONT, HANZI_FONT, LIVE, W, clamp01, easeIn, easeOut, isLight, lerp, moodOf, pop, reveal, spring} from "./theme";
import {LogoTile} from "./Objects";
import {Stage, stageNaturalHeight} from "./Stages";
import {CloudTypographyGate,cloudFontStyle,useCloudHeadline} from "./CloudTypographyGate";
import {CLOUD_TYPOGRAPHY,validateTypographyProfile} from "../../scripts/cloud-typography.mjs";

const L = LIVE.layout;
/** Stage box: inside the platform-safe band and clear of the right-hand action buttons. */
const STAGE_LEFT = L.stageLeftPx, STAGE_W = W - L.stageLeftPx - L.stageRightPx;
const CJK = /[㐀-鿿]/u;

const Backdrop: React.FC<{mood: string; f: number}> = ({mood, f}) => {
  const m = moodOf(mood), light = isLight(mood);
  const drift = Math.sin(f / 90) * 60;
  return <AbsoluteFill style={{background: `linear-gradient(165deg, ${m.from} 0%, ${m.from} 30%, ${m.to} 130%)`}}>
    <div style={{position: "absolute", left: -300 + drift, top: -420, width: 1700, height: 1300, borderRadius: "50%",
      background: `radial-gradient(closest-side, ${m.glow}${light ? "88" : "55"}, transparent)`}}/>
    {!light && <div style={{position: "absolute", left: 200 - drift, top: 1100, width: 1300, height: 1100, borderRadius: "50%",
      background: `radial-gradient(closest-side, ${m.glow}22, transparent)`}}/>}
    <div style={{position: "absolute", inset: 0, opacity: light ? .0 : .05, background: "repeating-linear-gradient(115deg, rgba(255,255,255,.6) 0 2px, transparent 2px 9px)"}}/>
  </AbsoluteFill>;
};

const Headline: React.FC<{event: CompiledLiveEvent; f: number}> = ({event, f}) => {
  const m = moodOf(event.mood);
  // Largest size that keeps the whole headline in its lines above the stage (safe band).
  const cloud = useCloudHeadline(event);
  const size = cloud?.size ?? headlineFit(event.headline, L)?.size ?? L.headlineFontPx * .56;
  const tone = ACCENT[event.highlightTone] ?? ACCENT.brand;
  const rendered = event.headline.map((token, i) => {
      const age = f - token.frame;
      if (token.icon) return <div key={i} style={{width: size * 1.25, height: size * 1.05, borderRadius: size * .3, background: tone,
        display: "grid", placeItems: "center", ...pop(age, .3, 3, .55)}}><MeaningIcon kind={token.icon} age={Math.max(0, age)} size={size * .82} tint="#FFFFFF"/></div>;
      const hanzi = CJK.test(token.text);
      const sweep = easeOut((age - 3) / 7);
      const select = event.highlightStyle === "select";
      return <div key={i} style={{position: "relative", ...reveal(age), padding: token.highlight ? `0 ${size * .16}px` : 0}}>
        {token.highlight && <div style={{position: "absolute", left: 0, right: 0, top: size * .04, bottom: -size * .04, borderRadius: select ? 6 : size * .22,
          background: select ? `${ACCENT.info}55` : tone, transformOrigin: "0 50%", scale: `${sweep} 1`}}/>}
        {token.highlight && select && sweep > .95 && <>
          <div style={{position: "absolute", left: -5, top: -size * .05, width: 6, bottom: -size * .1, background: ACCENT.info}}/>
          <div style={{position: "absolute", left: -12, top: -size * .18, width: 20, height: 20, borderRadius: "50%", background: ACCENT.info}}/>
          <div style={{position: "absolute", right: -5, top: -size * .05, width: 6, bottom: -size * .1, background: ACCENT.info}}/>
          <div style={{position: "absolute", right: -12, bottom: -size * .2, width: 20, height: 20, borderRadius: "50%", background: ACCENT.info}}/></>}
        <span style={{position: "relative", fontFamily: hanzi ? HANZI_FONT : FONT, fontWeight: hanzi ? 700 : 800, fontSize: size,
          lineHeight: L.headlineLineHeight, letterSpacing: hanzi ? 0 : "-.025em", whiteSpace: "nowrap",
          color: token.highlight && !select && sweep > .5 ? "#FFFFFF" : m.ink}}>{token.text}</span>
      </div>;
    });
  const paired = new Set(cloud?.pairs ?? []);
  const group = rendered.flatMap((node,i)=>paired.has(i)?[<div key={`dash-${i}`} style={{display:"inline-flex",alignItems:"center",flex:"none",gap:size*.26}}>{node}{rendered[i+1]}</div>]:paired.has(i-1)?[]:[node]);
  return <div style={{position: "absolute", left: L.stageLeftPx, width: Math.min(L.headlineMaxWidthPx, W - L.stageLeftPx - L.stageRightPx), top: L.headlineTopPx,
    display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: size * .26, rowGap: size * .14}}>{group}</div>;
};

const PAGE_WORDS = 9;
const Caption: React.FC<{event: CompiledLiveEvent; f: number; top: number}> = ({event, f, top}) => {
  const m = moodOf(event.mood);
  const spoken = event.caption.filter((w) => w.frame <= f).length;
  if (!event.caption.length) return null;
  const page = Math.max(0, Math.floor((Math.max(1, spoken) - 1) / PAGE_WORDS));
  const words = event.caption.slice(page * PAGE_WORDS, page * PAGE_WORDS + PAGE_WORDS);
  return <div style={{position: "absolute", left: STAGE_LEFT, width: STAGE_W, top, display: "flex", flexWrap: "wrap",
    justifyContent: "center", columnGap: 14, rowGap: 6}}>
    {words.map((w, i) => {
      const age = f - w.frame, current = age >= 0 && (i === words.length - 1 || f < words[i + 1].frame);
      return <span key={i} style={{...reveal(age, 8, 10, 14), fontFamily: CJK.test(w.text) ? HANZI_FONT : FONT, fontWeight: 650,
        fontSize: L.captionFontPx, lineHeight: 1.2, color: current ? m.ink : m.muted, whiteSpace: "nowrap"}}>{w.text}</span>;
    })}
  </div>;
};

/** Event layer: enter (blur or whip), hold, and exit while the next one enters. */
type StagePreview = (event: CompiledLiveEvent, frame: number) => React.ReactNode;
const EventLayer: React.FC<{preview?: StagePreview; event: CompiledLiveEvent; next: CompiledLiveEvent | null; f: number; envelope: number[]; hasCast: boolean}> =
  ({event, next, f, envelope, hasCast, preview}) => {
  const local = f - event.from;
  const enterT = spring(local, LIVE.entry.naturalHz, LIVE.entry.dampingRatio);
  const exitAge = next ? f - next.from : -1;
  const exitT = exitAge >= 0 ? clamp01(exitAge / LIVE.exitFrames) : 0;
  const whipIn = event.transition === "whip", whipOut = next?.transition === "whip";
  const dir = event.id.length % 2 ? 1 : -1;
  let style: CSSProperties;
  if (exitAge >= 0) {
    const e = easeIn(exitT);
    style = whipOut ? {translate: `${-dir * LIVE.whip.distancePx * e}px 0`, opacity: 1 - e, filter: `blur(${e * LIVE.whip.blurPx}px)`}
      : {scale: String(1 + .06 * e), opacity: 1 - e, filter: `blur(${e * 16}px)`};
  } else if (event.transition === "first") style = {};
  else {
    const t = clamp01(enterT);
    style = whipIn ? {translate: `${dir * LIVE.whip.distancePx * (1 - easeOut(local / LIVE.whip.frames))}px 0`,
      filter: local < LIVE.whip.frames ? `blur(${(1 - local / LIVE.whip.frames) * LIVE.whip.blurPx}px)` : undefined, opacity: clamp01(local / 3)}
      : {scale: String(lerp(LIVE.entry.scaleFrom, 1, enterT)), filter: t < 1 ? `blur(${(1 - t) * LIVE.entry.blurPx * .6}px)` : undefined, opacity: clamp01(local / 4)};
  }
  const variant = preview?.(event, f);
  if (variant) return <AbsoluteFill style={style}>{variant}</AbsoluteFill>;
  const {props, changed} = stageStateAt(event, f);
  const when = (pred: (p: Record<string, unknown>) => boolean) => {
    const merged: Record<string, unknown> = {...event.stage};
    if (pred(merged)) return event.from;
    for (const step of event.steps) {Object.assign(merged, step.set); if (pred(merged)) return step.frame;}
    return Infinity;
  };
  const enriched = {...props,
    __focusFrames: event.steps.filter((st) => st.set.focus !== undefined).map((st) => ({frame: st.frame, index: st.set.focus})),
    __activeFrames: event.steps.filter((st) => st.set.active !== undefined).map((st) => ({frame: st.frame, index: st.set.active}))};
  const hasCaption = event.caption.length > 0;
  const captionTop = hasCast ? L.captionWithCastTopPx : L.captionTopPx;
  const top = L.stageTopPx, bottom = hasCaption ? captionTop - 10 : hasCast ? L.stageWithCastBottomPx : L.stageBottomPx;
  const stageH = bottom - top;
  // Size for the fullest state of this event so the stage never rescales mid-event.
  const fullest = event.steps.reduce((acc, step) => ({...acc, ...step.set}), {...event.stage} as Record<string, unknown>);
  const natural = Math.max(stageNaturalHeight(event.stage, STAGE_W), stageNaturalHeight(fullest, STAGE_W));
  const fit = natural > stageH ? stageH / natural : 1;
  return <AbsoluteFill style={style}>
    <Headline event={event} f={f}/>
    <div style={{position: "absolute", left: STAGE_LEFT, top, width: STAGE_W, height: stageH}}>
      <div style={{position: "absolute", left: 0, top: 0, width: STAGE_W / fit, height: stageH / fit, scale: String(fit), transformOrigin: "0 0"}}>
        <Stage s={{props: enriched, changed, when, f, from: event.from, mood: event.mood, w: STAGE_W / fit, h: stageH / fit, envelope}}/>
      </div>
    </div>
    <Caption event={event} f={f} top={captionTop}/>
  </AbsoluteFill>;
};

/** HSK AI cast member rising from the bottom edge; stays across events with the same id. */
const CastLayer: React.FC<{events: CompiledLiveEvent[]; f: number}> = ({events, f}) => {
  let index = -1;
  for (let i = 0; i < events.length; i++) if (events[i].from <= f) index = i;
  if (index < 0) return null;
  const current = events[index].cast && f >= events[index].cast!.frame ? events[index].cast! : null;
  // Exit of a cast that just left.
  const prev = index > 0 ? events[index - 1].cast : null;
  const leaving = !current && prev && f - events[index].from < 8 ? prev : null;
  const member = current ?? leaving;
  if (!member) return null;
  let entry = member.frame;
  if (current) for (let i = index - 1; i >= 0; i--) {
    const c = events[i].cast;
    if (c && c.id === current.id && c.side === current.side) entry = c.frame; else break;
  }
  const age = f - entry;
  let mood = member.mood, moodAt = entry;
  for (const m of member.moods) if (m.frame <= f) {mood = m.mood; moodAt = m.frame;}
  if (current) for (let i = index; i >= 0 && events[i].cast?.id === current.id; i--) if (events[i].from > moodAt && events[i].cast!.mood !== mood && i === index) {
    mood = events[i].cast!.mood; moodAt = events[i].from;
  }
  const hasCaption = events[index].caption.length > 0;
  const h = hasCaption ? L.castWithCaptionHeightPx : L.castHeightPx;
  const w = h * aspect(member.id);
  const rise = leaving ? 1 - easeIn((f - events[index].from) / 8) : spring(age, 2.2, .62);
  const hop = Math.max(0, Math.sin(Math.PI * clamp01((f - moodAt) / 10))) * (moodAt > entry ? 1 : 0);
  // Stands on the bottom edge of the platform-safe band, inside the button-free column.
  const x = STAGE_LEFT + STAGE_W * (member.side === "left" ? .25 : member.side === "right" ? .75 : .5);
  const breathe = Math.sin(f / 14) * .012;
  const enter = clamp01(rise);
  return <>
    <div style={{position: "absolute", left: x - w * .42, top: L.castBottomPx - 22, width: w * .84, height: 44, borderRadius: "50%",
      background: "radial-gradient(closest-side, rgba(0,0,0,.42), transparent)", opacity: enter}}/>
    <div style={{position: "absolute", left: x - w / 2, top: L.castBottomPx - h, width: w, height: h, transformOrigin: "50% 100%",
      translate: `0 ${(1 - rise) * 140 - hop * 34}px`, opacity: enter, scale: `${1 + breathe * .5} ${1 - breathe}`}}>
      <Img src={svgUri(member.id, mood)} style={{width: "100%", height: "100%", filter: "drop-shadow(0 24px 40px rgba(0,0,0,.45))"}}/>
    </div>
  </>;
};

/** Small fixed HSK AI mark inside the safe band (brand continuity). */
const Mark: React.FC<{mood: string}> = ({mood}) => {
  const m = moodOf(mood);
  return <div style={{position: "absolute", left: 0, right: 0, top: L.logoTopPx, display: "flex", justifyContent: "center", alignItems: "center", gap: 12, opacity: .9}}>
    <LogoTile size={L.logoSizePx} style={{boxShadow: "none", borderRadius: 12}}/>
    <span style={{fontFamily: FONT, fontWeight: 800, fontSize: 30, color: m.ink, letterSpacing: ".02em"}}>HSK AI</span>
  </div>;
};

type TrackProps = {plan:CompiledLiveEvents; envelope:number[]; preview?:StagePreview; typographyProfile?:typeof CLOUD_TYPOGRAPHY};
export const LiveEventTrack:React.FC<TrackProps> = props=>{
  validateTypographyProfile(props.typographyProfile,3);
  if(props.typographyProfile===CLOUD_TYPOGRAPHY)return <CloudTypographyGate plan={props.plan}><LiveEventTrackBody {...props}/></CloudTypographyGate>;
  return <LiveEventTrackBody {...props}/>;
};
const LiveEventTrackBody:React.FC<TrackProps> = ({plan,envelope,preview,typographyProfile})=>{
  const f = useCurrentFrame();
  const events = plan.scenes.flatMap((scene) => scene.events);
  let index = 0;
  for (let i = 0; i < events.length; i++) if (events[i].from <= f) index = i;
  const current = events[index], previous = index > 0 ? events[index - 1] : null;
  const moodT = previous ? clamp01((f - current.from) / 8) : 1;
  const exiting = previous && f - current.from < LIVE.exitFrames ? previous : null;
  const castFor = (e: CompiledLiveEvent) => Boolean(e.cast);
  return <AbsoluteFill style={{overflow: "hidden",...(typographyProfile===CLOUD_TYPOGRAPHY?cloudFontStyle:{})}}>
    {previous && moodT < 1 && <Backdrop mood={previous.mood} f={f}/>}
    <AbsoluteFill style={{opacity: moodT}}><Backdrop mood={current.mood} f={f}/></AbsoluteFill>
    <Mark mood={current.mood}/>
    {exiting && <EventLayer preview={preview} event={exiting} next={current} f={f} envelope={envelope} hasCast={castFor(exiting)}/>}
    <EventLayer preview={preview} event={current} next={null} f={f} envelope={envelope} hasCast={castFor(current)}/>
    <CastLayer events={events} f={f}/>
  </AbsoluteFill>;
};
