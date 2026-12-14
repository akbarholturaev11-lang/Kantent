/* eslint-disable @typescript-eslint/no-explicit-any */
export const LIVE_EVENT_STYLE_ID: "live-event-v1";
export const LIVE_STAGE_TYPES: Record<string, string[]>;
export const LIVE_POINT_TARGETS: string[];
export const LIVE_CAST_IDS: string[];
export const LIVE_CAST_MOODS: string[];
export const LIVE_HERO_OBJECTS: string[];
export type LiveHeadlineToken = {text: string; icon: string | null; frame: number; highlight: boolean};
export type LiveCaptionWord = {text: string; frame: number};
export type LiveStep = {frame: number; set: Record<string, any>; sfx: string | null};
export type LiveCast = {id: string; mood: string; side: "center" | "left" | "right"; frame: number; moods: {mood: string; frame: number}[]};
export type CompiledLiveEvent = {
  id: string; sceneId: string; from: number; to: number; cueFrame: number; mood: string;
  transition: "first" | "whip" | "blur"; highlightTone: string; highlightStyle: "pill" | "select";
  headline: LiveHeadlineToken[]; caption: LiveCaptionWord[]; stage: Record<string, any> & {type: string};
  steps: LiveStep[]; cast: LiveCast | null;
};
export type LiveSfx = {frame: number; id: string; file: string; volume: number; durationFrames: number};
export type CompiledLiveEvents = {
  schemaVersion: 1; styleId: "live-event-v1"; episodeId: string; languageCode: string; fps: number;
  voiceTextHash: string; audioSha256: string | null;
  scenes: {sceneId: string; cta?: boolean; from: number; to: number; events: CompiledLiveEvent[]}[];
  sfx: LiveSfx[]; coverage: {events: number; steps: number; maxHoldMs: number; maxHoldAt: string | null};
};
export function normToken(text: string): string;
export function hasCjk(text: string): boolean;
export function findCue(words: {text: string}[], cue: string, from?: number, occurrence?: number): {start: number; end: number} | null;
export function liveEventPolicy(visualSystem: unknown): any;
export function liveEventActive(episode: unknown, policy: unknown): boolean;
export const LIVE_CANVAS_W: number;
export function headlineFit(tokens: (string | {text: string; icon: string | null})[], layout: {headlineMaxWidthPx: number; stageLeftPx: number; stageRightPx: number; stageTopPx: number; headlineTopPx: number; headlineFontPx: number; headlineLineHeight: number; headlineMaxLines: number}): {size: number; lines: number; height: number} | null;
export function validateLiveEventSource(episode: unknown, plan: unknown, policy: unknown, options?: {ctaCopies?: string[]}): string[];
export function ctaCopyKey(copy: string): string;
export function ctaEntryFor(plan: unknown, copy: string): {copy: string; events: unknown[]} | null;
export function compileLiveEvents(input: {episode: unknown; cueTimeline: unknown; plan: unknown; fps: number; policy: unknown; lessonTextHash: string}): CompiledLiveEvents;
export function liveEventCoverage(scenes: CompiledLiveEvents["scenes"], fps: number): CompiledLiveEvents["coverage"];
export function planLiveSfx(scenes: CompiledLiveEvents["scenes"], policy: unknown): LiveSfx[];
export function stageStateAt(event: CompiledLiveEvent, frame: number): {props: Record<string, any>; changed: Record<string, number>};
export function eventAt(scene: CompiledLiveEvents["scenes"][number], frame: number): CompiledLiveEvent;

export function iconRowLayout(items: {label?: string}[], width: number): {size: number; column: number; gap: number; font: number; height: number};
