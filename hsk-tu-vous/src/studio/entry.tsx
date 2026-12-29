import "../index.css";
import {
  Composition,
  registerRoot,
  Img,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { StudioTrack, type StudioPlan } from "./StudioTrack";

const Story: React.FC<StudioPlan & { ownerFrames?: boolean }> = (plan) => {
  const frame = useCurrentFrame();
  if (plan.ownerFrames)
    return (
      <Img
        width={1080}
        height={1920}
        src={staticFile("owner/" + frame + ".svg")}
      />
    );
  if (!plan.track.length)
    return (
      <div style={{ margin: "auto", fontSize: 40, color: "white" }}>
        StoryReview · load a direction file
      </div>
    );
  return <StudioTrack plan={plan} />;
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
      } as StudioPlan
    }
  />
);
registerRoot(Root);
