export type XY = [number, number];
export type Actor = {
  id: string;
  x: number;
  y: number;
  s: number;
  side: number;
  absent: boolean;
  walk: number;
  distance: number;
  tilt: number;
  nod: number;
  look: number;
  up: number;
  crouch: number;
  eyes: number;
  seated: number;
  back: number;
  gesture: string;
  voice: number;
  expr: "happy" | "surprise" | "worry" | "calm";
  near: XY;
  far: XY;
  head: XY;
  fx: string | null;
  fade: number;
  age: number;
};
export type Prop = {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  held: boolean;
  front: boolean;
  pair: boolean;
  spot: string;
  age: number;
  turn: number;
  drawAge?: number;
};
export type Lens = { x: number; y: number; z: number };
export type Stage = {
  location: string;
  table: boolean;
  tableY?: number;
  ground: number;
  edge: number[];
  scale: number;
  marks: Record<string, number>;
  track: unknown[];
  cinematic?: boolean;
  sceneStart?: number;
  visibleCast?: string[];
};
export function stageAt(stage: Stage, f: number): Stage;
export const HIP: Record<string, number>;
export function stageOf(plan: {
  location: string;
  cast: string[];
  marks?: Record<string, number>;
  track: unknown[];
}): Stage;
export function actorAt(stage: Stage, id: string, f: number): Actor;
export function propAt(stage: Stage, id: string, f: number): Prop | null;
export function lensAt(stage: Stage, f: number, shot?: unknown): Lens;
export function project(lens: Lens, p: XY): XY;
export function settle(t: number, fps?: number): number;
export type Aim = { from: number; value: number };
type Law = { hz: number; damping: number; weight: number };
export const LENS: Law;
export function ease(segments: Aim[], f: number, law: Law): number;
export function glide(
  segments: Aim[],
  f: number,
  law: { hz: number; damping: number },
  fps?: number,
): number;
