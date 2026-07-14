import "./index.css";
import { Composition } from "remotion";
import { HelloWorld, myCompSchema } from "./HelloWorld";
import { Logo, myCompSchema2 } from "./HelloWorld/Logo";
import {
  MasterClean,
  masterCleanSchema,
  calculateMasterCleanMetadata,
} from "./pipeline/MasterClean";
import { Story, storySchema, calculateStoryMetadata } from "./pipeline/Story";
import { STORY_WIDTH, STORY_HEIGHT, STORY_FPS } from "../scripts/lib/config";

// Each <Composition> is an entry in the sidebar!

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        // You can take the "id" to render a video:
        // npx remotion render HelloWorld
        id="HelloWorld"
        component={HelloWorld}
        durationInFrames={150}
        fps={30}
        width={1920}
        height={1080}
        // You can override these props for each render:
        // https://www.remotion.dev/docs/parametrized-rendering
        schema={myCompSchema}
        defaultProps={{
          titleText: "Welcome to Remotion",
          titleColor: "#000000",
          logoColor1: "#91EAE4",
          logoColor2: "#86A8E7",
        }}
      />

      {/* Mount any React component to make it show up in the sidebar and work on it individually! */}
      <Composition
        id="OnlyLogo"
        component={Logo}
        durationInFrames={150}
        fps={30}
        width={1920}
        height={1080}
        schema={myCompSchema2}
        defaultProps={{
          logoColor1: "#91dAE2" as const,
          logoColor2: "#86A8E7" as const,
        }}
      />

      {/* Pipeline: video grande -> master editado (silêncios removidos) */}
      <Composition
        id="MasterClean"
        component={MasterClean}
        durationInFrames={30}
        fps={30}
        width={1920}
        height={1080}
        schema={masterCleanSchema}
        calculateMetadata={calculateMasterCleanMetadata}
        defaultProps={{
          videoSrc: "",
          audioSrc: "",
          width: 1920,
          height: 1080,
          fps: 30,
          segments: [{ originalStart: 0, originalEnd: 1 }],
        }}
      />

      {/* Pipeline: Story vertical numerada com legendas */}
      <Composition
        id="Story"
        component={Story}
        durationInFrames={STORY_FPS * 15}
        fps={STORY_FPS}
        width={STORY_WIDTH}
        height={STORY_HEIGHT}
        schema={storySchema}
        calculateMetadata={calculateStoryMetadata}
        defaultProps={{
          videoSrc: "",
          audioSrc: "",
          segments: [{ originalStart: 0, originalEnd: 1 }],
          words: [],
          index: 1,
          total: 1,
        }}
      />
    </>
  );
};
