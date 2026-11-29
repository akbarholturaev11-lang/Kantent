import React from "react";
import visual from "../../content/visual-system.json";
import lexiconJson from "../../content/meaning-visuals.json";
import {slideIcon} from "../../scripts/meaning-visual-plan.mjs";
import type {MeaningLexicon} from "../../scripts/meaning-visual-plan.mjs";
import {ILLUSTRATED_LAYOUT as LAY} from "../../scripts/illustrated-layout.mjs";
import {MeaningIcon} from "./MeaningIcons";
import {clamp01, easeOut} from "./SceneTransitions";

/**
 * Owner 2026-11-29: raw authored primitives (ellipses, rects, lines) painted
 * over a realistic frame look cheap and are never rendered on art again. The
 * authored `visual.graphic` stays as plan data (visible-state and hold gates);
 * on screen the beat's meaning is shown by one finished lexicon icon in a
 * glass badge, with a red stop stroke when the phrase forbids the action.
 */
const LEX = lexiconJson as MeaningLexicon;
const C = visual.colors;
const SIZE = 190;
const han = (text?: string) => (String(text ?? "").match(/\p{Script=Han}/gu) ?? []).join("");
export const negatedPhrase = (text?: string) => /^(不要|别|不用|没)/u.test(han(text));

export const ArtMeaningBadge: React.FC<{hanzi?: string; local: number; side?: "left" | "right"}> = ({hanzi, local, side = "left"}) => {
  const icon = slideIcon(hanzi, LEX);
  if (!icon) return null;
  const p = easeOut(clamp01(local / 12));
  const stop = negatedPhrase(hanzi);
  const strike = easeOut(clamp01((local - 8) / 9));
  return <div data-art-meaning-badge={icon} style={{position: "absolute", top: LAY.graphicOverlayTopPx,
    [side]: LAY.graphicOverlaySideInsetPx, width: SIZE, height: SIZE, borderRadius: 48,
    display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
    background: "linear-gradient(160deg, rgba(255,255,255,.26), rgba(255,255,255,.08))",
    border: `1.5px solid ${stop ? "rgba(255,110,100,.7)" : "rgba(255,255,255,.34)"}`,
    boxShadow: "0 24px 60px rgba(0,0,0,.38), inset 0 1px 0 rgba(255,255,255,.4)",
    backdropFilter: "blur(18px) saturate(1.3)", WebkitBackdropFilter: "blur(18px) saturate(1.3)",
    opacity: p, scale: `${.86 + .14 * p}`, translate: `0 ${(1 - p) * 24}px`, pointerEvents: "none"}}>
    <MeaningIcon kind={icon} age={local - 2} size={SIZE * .62} tint={stop ? "#FFD2CC" : undefined}/>
    {stop && <div style={{position: "absolute", left: "14%", right: "14%", top: "50%", height: 12, marginTop: -6,
      borderRadius: 8, background: "#FF4A3D", boxShadow: `0 0 18px rgba(255,74,61,.6)`, rotate: "-38deg",
      transformOrigin: "50% 50%", scale: `${strike} 1`}}/>}
    {!stop && <div style={{position: "absolute", inset: 0, borderRadius: 48, boxShadow: `inset 0 0 0 3px ${C.brandGold}`, opacity: .55 * p}}/>}
  </div>;
};
