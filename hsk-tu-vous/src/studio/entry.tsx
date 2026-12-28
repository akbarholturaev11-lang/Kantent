import "../index.css";
import { Composition, registerRoot } from "remotion";
import { StudioTrack, type StudioPlan } from "./StudioTrack";

const Story: React.FC<StudioPlan> = (plan) => <StudioTrack plan={plan} />;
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
      } as StudioPlan
    }
  />
);
registerRoot(Root);
