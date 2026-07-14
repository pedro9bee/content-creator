import fs from "node:fs";
import path from "node:path";
import { run } from "../lib/exec";
import { exposeAsStaticFile } from "../lib/public-assets";
import { videoSlug } from "../lib/paths";
import {
  mapWordsToEditedTimeline,
  sliceKeptSegmentsByEditedRange,
  wordsInStoryRange,
  type KeptSegment,
} from "../lib/timeline";
import { VIDEO_CRF, AUDIO_BITRATE } from "../lib/config";
import type { VideoInspection } from "../lib/ffprobe";
import type { Word } from "../lib/transcript";
import type { Story } from "../lib/stories";
import type { MasterCleanProps } from "../../src/pipeline/MasterClean";
import type { StoryProps } from "../../src/pipeline/Story";

async function renderComposition(
  compositionId: string,
  outputPath: string,
  props: unknown,
  tmpPropsPath: string,
) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(tmpPropsPath, JSON.stringify(props));

  await run(
    "npx",
    [
      "remotion",
      "render",
      compositionId,
      outputPath,
      `--props=${tmpPropsPath}`,
      "--codec=h264",
      `--crf=${VIDEO_CRF}`,
      `--audio-bitrate=${AUDIO_BITRATE}`,
    ],
    { printOutput: true },
  );
}

export async function stepRender(
  inputPath: string,
  workDir: string,
  outputDir: string,
  inspection: VideoInspection,
  enhancedAudioPath: string,
  segments: KeptSegment[],
  words: Word[],
  stories: Story[],
): Promise<void> {
  console.log("[8/8] Renderizando e compactando...");

  const slug = videoSlug(inputPath);
  const videoStaticPath = exposeAsStaticFile(
    path.resolve(inputPath),
    `pipeline/${slug}`,
  );
  const audioStaticPath = exposeAsStaticFile(
    path.resolve(enhancedAudioPath),
    `pipeline/${slug}`,
  );

  fs.mkdirSync(outputDir, { recursive: true });
  const tmpDir = path.join(workDir, "tmp-props");
  fs.mkdirSync(tmpDir, { recursive: true });

  // Master: full edit with silences removed, enhanced audio, original framing.
  console.log("[8/8] Renderizando master-clean.mp4...");
  const masterProps: MasterCleanProps = {
    videoSrc: videoStaticPath,
    audioSrc: audioStaticPath,
    width: inspection.width,
    height: inspection.height,
    fps: Math.round(inspection.fps),
    segments,
  };
  await renderComposition(
    "MasterClean",
    path.join(outputDir, "master-clean.mp4"),
    masterProps,
    path.join(tmpDir, "master-clean.json"),
  );

  // Stories: vertical, captioned, numbered slices of the edited timeline.
  const editedWords = mapWordsToEditedTimeline(words, segments);
  const storiesDir = path.join(outputDir, "stories");
  fs.mkdirSync(storiesDir, { recursive: true });

  for (const story of stories) {
    const label = String(story.index).padStart(2, "0");
    console.log(
      `[8/8] Renderizando story-${label}.mp4 (Parte ${story.index}/${story.total})...`,
    );

    const storySegments = sliceKeptSegmentsByEditedRange(
      segments,
      story.editedStartSeconds,
      story.editedEndSeconds,
    );

    const storyWords = wordsInStoryRange(
      editedWords,
      story.editedStartSeconds,
      story.editedEndSeconds,
    ).map((w) => ({
      text: w.text,
      startMs: w.editedStartMs - story.editedStartSeconds * 1000,
      endMs: w.editedEndMs - story.editedStartSeconds * 1000,
      confidence: w.confidence,
    }));

    const storyProps: StoryProps = {
      videoSrc: videoStaticPath,
      audioSrc: audioStaticPath,
      segments: storySegments,
      words: storyWords,
      index: story.index,
      total: story.total,
    };

    await renderComposition(
      "Story",
      path.join(storiesDir, `story-${label}.mp4`),
      storyProps,
      path.join(tmpDir, `story-${label}.json`),
    );
  }

  console.log(`[8/8] Concluído. Saída em ${outputDir}`);
}
