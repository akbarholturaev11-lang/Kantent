import "../index.css";
import { Composition, registerRoot, useCurrentFrame } from "remotion";
import { LiveEventTrack } from "../live-event/LiveEventTrack";
import { FONT, LIVE } from "../live-event/theme";
import type {
  CompiledLiveEvents,
  CompiledLiveEvent,
} from "../../scripts/live-event-plan.mjs";
import { StoryStage, type Shot } from "./Stage";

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
type Props = {
  track: Shot[];
  cast: string[];
  set: string;
  image: string | null;
  direction: string;
  frames: number;
};
const Story: React.FC<Props> = ({ track, cast, set, image, direction }) => {
  const frame = useCurrentFrame();
  const shot = track.filter((s) => s.from <= frame).slice(-1)[0];
  const mood =
    direction === "shop"
      ? "dark"
      : direction === "professional"
        ? "night"
        : "warm";
  const event = singleEvent(shot, mood);
  const plan = { scenes: [{ events: [event] }] } as CompiledLiveEvents;
  return (
    <>
      <LiveEventTrack
        fullBleed
        plan={plan}
        envelope={[]}
        preview={() => (
          <StoryStage
            shot={shot}
            f={frame}
            cast={cast}
            set={set}
            image={image}
          />
        )}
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
const Root = () => (
  <Composition
    id="StoryReview"
    component={Story}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={1}
    calculateMetadata={({ props }) => ({ durationInFrames: props.frames })}
    defaultProps={
      {
        frames: 1,
        track: [],
        cast: [],
        set: "",
        image: null,
        direction: "",
      } as Props
    }
  />
);
registerRoot(Root);
