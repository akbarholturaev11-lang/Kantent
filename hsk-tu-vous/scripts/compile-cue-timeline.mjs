import { createHash } from "node:crypto";
import { buildCaptionSections } from "./caption-utils.mjs";
import { compileMotionDesignTimeline } from "./motion-design-plan.mjs";
import { compilePromoTimeline } from "./promo-production.mjs";
import { cueTimelineSource } from "./cue-timeline.mjs";
import { compileExpertShots } from "./expert-presentation.mjs";
import { languageFromCode } from "./language-context.mjs";
import fs from "node:fs";

function currentNarrationHash(episode) {
  const narration = episode.scenes.map((scene) => scene.narration.trim()).join("\n\n") + "\n";
  return createHash("sha256").update(narration, "utf8").digest("hex");
}

/** Compile every speech-timed renderer input from the exact imported episode. */
export function compileCueTimeline(episode, {
  fps = 30,
  presentationPolicy,
  semanticTimeline = null,
} = {}) {
  if (!episode?.id || !episode.languageCode || !Array.isArray(episode.scenes) ||
      !Number.isFinite(fps) || fps <= 0) {
    throw new Error("Cue timeline requires an episode, locale, scenes, and positive frame rate.");
  }
  const voiceTextHash = currentNarrationHash(episode);
  if (!episode.voiceTextHash || episode.voiceTextHash !== voiceTextHash) {
    throw new Error("Cue timeline narration hash does not match the imported voice text.");
  }
  const liveEventLang = languageFromCode(episode.languageCode);
  const hasLiveEventSpec = Boolean(episode.editorial) || fs.existsSync(new URL(`../content/live-events/${episode.id}.${liveEventLang}.json`, import.meta.url));
  const expertPolicy=episode.motionDesignStyle==="expert-editorial-v1" && !hasLiveEventSpec ? JSON.parse(fs.readFileSync(new URL("../content/visual-system.json",import.meta.url),"utf8")).expertPresentation : undefined;
  const expert = hasLiveEventSpec ? null : compileExpertShots(episode,expertPolicy,fps);
  const motion = compileMotionDesignTimeline(episode, presentationPolicy, { skipVisualHold: hasLiveEventSpec });
  const promo = compilePromoTimeline(episode, fps);
  const wordCues = structuredClone(episode.captions ?? []);
  const motionByScene = new Map((motion?.scenes ?? []).map((scene) => [scene.sceneId, scene]));
  const promoByScene = new Map((promo?.scenes ?? []).map((scene) => [scene.sceneId, scene]));
  return {
    schemaVersion: 1,
    episodeId: episode.id,
    languageCode: episode.languageCode,
    fps,
    voiceTextHash,
    audioSha256: episode.audioSha256 ?? null,
    cueSource: cueTimelineSource(episode),
    wordCues,
    captionSections: buildCaptionSections(episode.scenes, fps),
    scenes: episode.scenes.map((scene) => ({
      sceneId: scene.id,
      startMs: scene.startMs ?? null,
      endMs: scene.endMs ?? null,
      motionBeats: motionByScene.get(scene.id)?.beats ?? [],
      promoCue: promoByScene.get(scene.id)?.cue ?? null,
      ...(expert ? {expertShots:expert.get(scene.id)} : {}),
    })),
    ...(semanticTimeline ? { semanticTimeline } : {}),
  };
}
