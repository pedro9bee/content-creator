import React from "react";
import { AbsoluteFill, staticFile } from "remotion";
import type { CalculateMetadataFunction } from "remotion";
import { z } from "zod";
import { EditedMedia } from "./EditedMedia";

export const masterCleanSchema = z.object({
  // Paths relative to public/, resolved via staticFile().
  videoSrc: z.string(),
  audioSrc: z.string(),
  width: z.number(),
  height: z.number(),
  fps: z.number(),
  segments: z.array(
    z.object({ originalStart: z.number(), originalEnd: z.number() }),
  ),
});

export type MasterCleanProps = z.infer<typeof masterCleanSchema>;

export const calculateMasterCleanMetadata: CalculateMetadataFunction<
  MasterCleanProps
> = ({ props }) => {
  const totalSeconds = props.segments.reduce(
    (sum, s) => sum + (s.originalEnd - s.originalStart),
    0,
  );
  return {
    durationInFrames: Math.max(1, Math.round(totalSeconds * props.fps)),
    fps: props.fps,
    width: props.width,
    height: props.height,
  };
};

export const MasterClean: React.FC<MasterCleanProps> = ({
  videoSrc,
  audioSrc,
  segments,
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <EditedMedia
        videoSrc={staticFile(videoSrc)}
        audioSrc={staticFile(audioSrc)}
        segments={segments}
      />
    </AbsoluteFill>
  );
};
