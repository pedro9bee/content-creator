import React from "react";
import { AbsoluteFill, staticFile } from "remotion";
import type { CalculateMetadataFunction } from "remotion";
import { z } from "zod";
import { EditedMedia } from "./EditedMedia";
import { Captions } from "./Captions";
import { STORY_WIDTH, STORY_HEIGHT, STORY_FPS } from "../../scripts/lib/config";

export const storySchema = z.object({
  videoSrc: z.string(),
  audioSrc: z.string(),
  segments: z.array(
    z.object({ originalStart: z.number(), originalEnd: z.number() }),
  ),
  words: z.array(
    z.object({
      text: z.string(),
      startMs: z.number(),
      endMs: z.number(),
      confidence: z.number().nullable(),
    }),
  ),
  index: z.number(),
  total: z.number(),
});

export type StoryProps = z.infer<typeof storySchema>;

export const calculateStoryMetadata: CalculateMetadataFunction<
  StoryProps
> = ({ props }) => {
  const totalSeconds = props.segments.reduce(
    (sum, s) => sum + (s.originalEnd - s.originalStart),
    0,
  );
  return {
    durationInFrames: Math.max(1, Math.round(totalSeconds * STORY_FPS)),
    fps: STORY_FPS,
    width: STORY_WIDTH,
    height: STORY_HEIGHT,
  };
};

const PartLabel: React.FC<{ index: number; total: number }> = ({
  index,
  total,
}) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-start",
        alignItems: "center",
        paddingTop: 90,
      }}
    >
      <div
        style={{
          fontSize: 34,
          fontWeight: 700,
          color: "white",
          fontFamily: "Helvetica, Arial, sans-serif",
          backgroundColor: "rgba(0,0,0,0.45)",
          padding: "10px 28px",
          borderRadius: 999,
          letterSpacing: 1,
          textShadow: "0 2px 8px rgba(0,0,0,0.6)",
        }}
      >
        Parte {pad(index)}/{pad(total)}
      </div>
    </AbsoluteFill>
  );
};

export const Story: React.FC<StoryProps> = ({
  videoSrc,
  audioSrc,
  segments,
  words,
  index,
  total,
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <EditedMedia
        videoSrc={staticFile(videoSrc)}
        audioSrc={staticFile(audioSrc)}
        segments={segments}
        cover
      />
      <Captions words={words} />
      <PartLabel index={index} total={total} />
    </AbsoluteFill>
  );
};
