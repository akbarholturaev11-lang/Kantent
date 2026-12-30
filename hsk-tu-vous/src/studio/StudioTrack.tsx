import { Audio, Sequence, staticFile, useCurrentFrame } from "remotion";
import type {
  CompiledLiveEvent,
  CompiledLiveEvents,
} from "../../scripts/live-event-plan.mjs";
import type { Stage } from "../../scripts/studio/performance.mjs";
import { LiveEventTrack } from "../live-event/LiveEventTrack";
import { FONT, LIVE } from "../live-event/theme";
import { ProfessionalSerial, type SerialEdit } from "./ProfessionalSerial";
import { StoryStage, type PropSpec, type Shot } from "./Stage";

export type StudioPlan = {
  track: Shot[];
  cast: string[];
  set: string;
  image: string | null;
  direction: string;
  frames: number;
  stage?: Stage;
  serial?: SerialEdit;
  props?: Record<string, PropSpec>;
  sound?: {
    hits: { at: number; sfx: string; gain: number }[];
    bed: { sfx: string; from: number; gain: number; fadeIn: number };
  };
};
// The live-event transition field is a cut type, never a CSS animation.
function singleEvent(shot: Shot, mood: string) {
  return {
    id: shot.id,
    from: shot.from,
    to: shot.to,
    mood,
    // eslint-disable-next-line @remotion/non-pure-animation
    transition: "first",
    cast: null,
  } as CompiledLiveEvent;
}
/** The staged story with its brand mark. It draws the same in review and production. */
export const StudioTrack: React.FC<{ plan: StudioPlan }> = ({ plan }) => {
  const { track, cast, set, image, direction, stage, props } = plan;
  const frame = useCurrentFrame();
  const shot = track.filter((s) => s.from <= frame).slice(-1)[0];
  if (plan.serial && (direction !== "professional" || set !== "editorial"))
    throw Error("Invalid professional serial route");
  const mood =
    direction === "shop"
      ? "dark"
      : direction === "professional"
        ? "night"
        : "warm";
  const events = {
    scenes: [{ events: [singleEvent(shot, mood)] }],
  } as CompiledLiveEvents;
  return (
    <>
      <LiveEventTrack
        fullBleed
        plan={events}
        envelope={[]}
        preview={() =>
          plan.serial ? (
            <ProfessionalSerial
              edit={plan.serial}
              frame={frame}
              frames={plan.frames}
            />
          ) : (
            <StoryStage
              shot={shot}
              f={frame}
              cast={cast}
              set={set}
              image={image}
              stage={stage}
              props={props}
            />
          )
        }
      />
      {direction === "shop" && (
        <div
          style={{
            position: "absolute",
            left: 632,
            top: LIVE.layout.logoTopPx + 4,
            fontSize: 29,
            fontFamily: FONT,
            fontWeight: 800,
            color: "#ffcc70",
          }}
        >
          SHOP
        </div>
      )}
    </>
  );
};
/** Foley for a full episode render. The review path mixes the same list itself. */
export const StudioSound: React.FC<{ plan: StudioPlan }> = ({ plan }) => {
  if (!plan.sound) return null;
  const { hits, bed } = plan.sound;
  return (
    <>
      <Sequence from={bed.from}>
        <Audio
          loop
          src={staticFile(`sfx/stage/${bed.sfx}.wav`)}
          volume={(f) => bed.gain * Math.min(1, f / Math.max(1, bed.fadeIn))}
        />
      </Sequence>
      {hits.map((h, i) => (
        <Sequence key={i} from={h.at} durationInFrames={30}>
          <Audio
            src={staticFile(`sfx/stage/${h.sfx}.wav`)}
            volume={() => h.gain}
          />
        </Sequence>
      ))}
    </>
  );
};
