import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { createTikTokStyleCaptions } from "@remotion/captions";
import type { TikTokPage } from "@remotion/captions";
import { wordsToCaptions } from "../../scripts/lib/transcript";

const SWITCH_CAPTIONS_EVERY_MS = 1200;
const HIGHLIGHT_COLOR = "#39E508";

export type CaptionWord = {
  text: string;
  startMs: number;
  endMs: number;
  confidence: number | null;
};

const CaptionPage: React.FC<{ page: TikTokPage }> = ({ page }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTimeMs = (frame / fps) * 1000;
  const absoluteTimeMs = page.startMs + currentTimeMs;

  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        alignItems: "center",
        // Keep captions comfortably inside the safe area for 1080x1920.
        paddingBottom: 260,
        paddingLeft: 64,
        paddingRight: 64,
      }}
    >
      <div
        style={{
          fontSize: 58,
          fontWeight: 800,
          fontFamily: "Helvetica, Arial, sans-serif",
          textAlign: "center",
          lineHeight: 1.25,
          whiteSpace: "pre-wrap",
          textShadow: "0 4px 16px rgba(0,0,0,0.85), 0 0 4px rgba(0,0,0,0.6)",
        }}
      >
        {page.tokens.map((token) => {
          const isActive =
            token.fromMs <= absoluteTimeMs && token.toMs > absoluteTimeMs;
          return (
            <span
              key={token.fromMs}
              style={{ color: isActive ? HIGHLIGHT_COLOR : "white" }}
            >
              {token.text}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const Captions: React.FC<{ words: CaptionWord[] }> = ({ words }) => {
  const { fps } = useVideoConfig();
  const captions = wordsToCaptions(words);
  const { pages } = createTikTokStyleCaptions({
    captions,
    combineTokensWithinMilliseconds: SWITCH_CAPTIONS_EVERY_MS,
  });

  return (
    <AbsoluteFill>
      {pages.map((page, index) => {
        const nextPage = pages[index + 1] ?? null;
        const startFrame = Math.round((page.startMs / 1000) * fps);
        const endFrame = Math.round(
          Math.min(
            nextPage ? nextPage.startMs / 1000 : Infinity,
            page.startMs / 1000 + SWITCH_CAPTIONS_EVERY_MS / 1000,
          ) * fps,
        );
        const durationInFrames = endFrame - startFrame;
        if (durationInFrames <= 0) return null;

        return (
          <Sequence
            key={index}
            from={startFrame}
            durationInFrames={durationInFrames}
          >
            <CaptionPage page={page} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
