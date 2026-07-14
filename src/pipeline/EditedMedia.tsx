import React from "react";
import { Audio, OffthreadVideo, Sequence, useVideoConfig } from "remotion";
import type { KeptSegment } from "../../scripts/lib/timeline";

/**
 * Renders the source video/audio stitched back-to-back according to
 * `segments` (in original-source seconds), i.e. with removed silences
 * skipped over. Used by both the master cut and individual Stories.
 */
export const EditedMedia: React.FC<{
  videoSrc: string;
  audioSrc: string;
  segments: KeptSegment[];
  cover?: boolean;
}> = ({ videoSrc, audioSrc, segments, cover = false }) => {
  const { fps } = useVideoConfig();

  let cursorFrames = 0;
  const videoStyle: React.CSSProperties = cover
    ? {
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover",
      }
    : { width: "100%", height: "100%", objectFit: "contain" };

  return (
    <>
      {segments.map((segment, index) => {
        const trimBefore = Math.round(segment.originalStart * fps);
        const trimAfter = Math.round(segment.originalEnd * fps);
        const durationInFrames = trimAfter - trimBefore;
        if (durationInFrames <= 0) return null;

        const from = cursorFrames;
        cursorFrames += durationInFrames;

        return (
          <Sequence
            key={index}
            from={from}
            durationInFrames={durationInFrames}
          >
            <OffthreadVideo
              src={videoSrc}
              trimBefore={trimBefore}
              trimAfter={trimAfter}
              muted
              style={videoStyle}
            />
            <Audio src={audioSrc} trimBefore={trimBefore} trimAfter={trimAfter} />
          </Sequence>
        );
      })}
    </>
  );
};
