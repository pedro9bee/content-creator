import fs from "node:fs";
import path from "node:path";
import { detectSilences } from "../lib/silence";
import {
  silencesToKeptSegments,
  snapSegmentsToWordBoundaries,
  totalDuration,
  type Timeline,
} from "../lib/timeline";
import {
  SILENCE_MIN_DURATION,
  SILENCE_THRESHOLD_DB,
  SILENCE_PRE_ROLL_MS,
  SILENCE_POST_ROLL_MS,
} from "../lib/config";
import type { Word } from "../lib/transcript";

export async function stepSilenceTimeline(
  inputPath: string,
  workDir: string,
  durationSeconds: number,
  words: Word[],
  overrides: Partial<{
    silenceMinDuration: number;
    thresholdDb: number;
    preRollMs: number;
    postRollMs: number;
  }> = {},
): Promise<Timeline> {
  const silenceMinDuration = overrides.silenceMinDuration ?? SILENCE_MIN_DURATION;
  const thresholdDb = overrides.thresholdDb ?? SILENCE_THRESHOLD_DB;
  const preRollMs = overrides.preRollMs ?? SILENCE_PRE_ROLL_MS;
  const postRollMs = overrides.postRollMs ?? SILENCE_POST_ROLL_MS;

  console.log(
    `[5/8] Detectando silêncios (min ${silenceMinDuration}s, threshold ${thresholdDb}dB)...`,
  );
  const silences = await detectSilences(inputPath, {
    minDurationSeconds: silenceMinDuration,
    thresholdDb,
  });
  console.log(`[5/8] ${silences.length} silêncio(s) detectado(s).`);

  const rawSegments = silencesToKeptSegments(
    silences,
    durationSeconds,
    preRollMs,
    postRollMs,
  );
  const segments = snapSegmentsToWordBoundaries(rawSegments, words);

  const timeline: Timeline = {
    params: {
      silenceMinDurationSeconds: silenceMinDuration,
      thresholdDb,
      preRollMs,
      postRollMs,
    },
    totalOriginalDurationSeconds: durationSeconds,
    totalEditedDurationSeconds: totalDuration(segments),
    segments,
  };

  fs.writeFileSync(
    path.join(workDir, "timeline.json"),
    JSON.stringify(timeline, null, 2),
  );

  const removed = durationSeconds - timeline.totalEditedDurationSeconds;
  console.log(
    `[5/8] Timeline: ${segments.length} trecho(s) mantido(s), ${removed.toFixed(1)}s de silêncio removidos ` +
      `(${durationSeconds.toFixed(1)}s -> ${timeline.totalEditedDurationSeconds.toFixed(1)}s).`,
  );

  return timeline;
}
