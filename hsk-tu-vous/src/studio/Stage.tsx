import type { Stage as StageData } from "../../scripts/studio/performance.mjs";
import { Cartoon } from "./cartoon/Cartoon";
import { Train } from "./train/Train";

export type Shot = {
  id: string;
  action: string;
  angle: string;
  title: string;
  bubble: string;
  pinyin?: string;
  from: number;
  at: number;
  to: number;
  speech: number[];
  marks?: Record<string, number>;
  choices?: string[];
  path?: { from: number; aim: number[] }[];
  before?: Pick<Shot, "from" | "at" | "to" | "action" | "bubble" | "pinyin">;
  think?: string;
  voice?: string;
  shut?: string;
  words: { text: string; frame: number }[];
  pages: { from: number; to: number }[];
};
export type PropSpec = {
  kind: string;
  text?: string;
  lines?: string[];
  off?: boolean;
  /** Second line of a tile: the meaning in the video's language. */
  sub?: string;
  /** Mandarin tone 1 to 4 drawn as a line. */
  contour?: 1 | 2 | 3 | 4;
  /** A genuine app screen under public/promo-captures. */
  capture?: string;
};
export type Scene = {
  shot: Shot;
  cast: string[];
  image: string | null;
  set: string;
  f: number;
  stage?: StageData;
  props?: Record<string, PropSpec>;
};
/** One hand-built carriage story, and every story written as data. */
export function StoryStage(scene: Scene) {
  if (scene.set === "train") return <Train shot={scene.shot} f={scene.f} />;
  if (!scene.stage) throw Error("This story has no stage: " + scene.set);
  return <Cartoon {...scene} stage={scene.stage} />;
}
