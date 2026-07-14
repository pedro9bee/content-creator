import fs from "node:fs";
import path from "node:path";
import { transcribe, toCaptions } from "@remotion/install-whisper-cpp";
import { run } from "./exec";
import { suggestWordCorrection } from "./openai-review";
import {
  WHISPER_DIR_NAME,
  WHISPER_CPP_VERSION,
  WHISPER_MODEL_REFINE,
  WHISPER_LANGUAGE,
  WHISPER_ADDITIONAL_ARGS,
  LOW_CONFIDENCE_THRESHOLD,
  MAX_SEGMENTS_TO_REFINE,
  REFINE_SLICE_PADDING_MS,
  ENABLE_MEDIUM_REFINEMENT,
  ENABLE_AI_REVIEW,
  OPENAI_MODEL,
} from "./config";
import {
  mergeTokensToWords,
  groupWordsIntoSegments,
  type Word,
  type Segment,
} from "./transcript";

const WHISPER_DIR = path.join(process.cwd(), WHISPER_DIR_NAME);

function minConfidence(segment: Segment): number {
  return Math.min(...segment.words.map((w) => w.confidence ?? 1));
}

function isLowConfidence(segment: Segment): boolean {
  return minConfidence(segment) < LOW_CONFIDENCE_THRESHOLD;
}

type RetranscribedRange = {
  words: Word[];
  // The actual (padded) audio span that was re-transcribed, in global ms -
  // callers must remove exactly this range, not the segment's own tighter
  // boundaries, or words caught by the padding end up duplicated.
  rangeStartMs: number;
  rangeEndMs: number;
};

/**
 * Re-transcribes a single (padded) segment slice with the bigger, slower
 * refine model. Only this small span gets the extra compute, not the
 * whole video.
 */
async function retranscribeSegment(
  segment: Segment,
  fullWavPath: string,
  tmpDir: string,
): Promise<RetranscribedRange> {
  const paddingSeconds = REFINE_SLICE_PADDING_MS / 1000;
  const startSeconds = Math.max(0, segment.startMs / 1000 - paddingSeconds);
  const endSeconds = segment.endMs / 1000 + paddingSeconds;
  const durationSeconds = endSeconds - startSeconds;

  const slicePath = path.join(
    tmpDir,
    `slice-${segment.startMs}-${segment.endMs}.wav`,
  );

  await run("ffmpeg", [
    "-y",
    "-ss",
    startSeconds.toFixed(3),
    "-t",
    durationSeconds.toFixed(3),
    "-i",
    fullWavPath,
    "-c",
    "copy",
    slicePath,
  ]);

  try {
    const result = await transcribe({
      inputPath: slicePath,
      whisperPath: WHISPER_DIR,
      whisperCppVersion: WHISPER_CPP_VERSION,
      model: WHISPER_MODEL_REFINE,
      language: WHISPER_LANGUAGE,
      tokenLevelTimestamps: true,
      printOutput: false,
      additionalArgs: WHISPER_ADDITIONAL_ARGS,
    });
    const { captions } = toCaptions({ whisperCppOutput: result });
    const offsetMs = startSeconds * 1000;

    return {
      words: mergeTokensToWords(captions).map((w) => ({
        ...w,
        startMs: w.startMs + offsetMs,
        endMs: w.endMs + offsetMs,
        source: "whisper-medium" as const,
      })),
      rangeStartMs: startSeconds * 1000,
      rangeEndMs: endSeconds * 1000,
    };
  } finally {
    fs.rmSync(slicePath, { force: true });
  }
}

/** Swaps out whichever words fall inside [startMs, endMs] for `replacement`. */
function replaceWordsInRange(
  words: Word[],
  startMs: number,
  endMs: number,
  replacement: Word[],
): Word[] {
  const kept = words.filter((w) => {
    const center = (w.startMs + w.endMs) / 2;
    return center < startMs || center > endMs;
  });
  return [...kept, ...replacement];
}

async function refineWithMedium(
  words: Word[],
  fullWavPath: string,
  workDir: string,
): Promise<Word[]> {
  const segments = groupWordsIntoSegments(words);
  const allFlagged = segments.filter(isLowConfidence);

  if (allFlagged.length === 0) {
    console.log("[3/8] Nenhum trecho de baixa confiança encontrado.");
    return words;
  }

  // Bounded time budget: refine only the worst-confidence segments, up to
  // MAX_SEGMENTS_TO_REFINE - each one costs ~3-5min on this hardware
  // (whisper pads every clip to its internal ~30s window regardless of
  // actual length), so refining everything flagged can take many hours.
  const flagged = [...allFlagged]
    .sort((a, b) => minConfidence(a) - minConfidence(b))
    .slice(0, MAX_SEGMENTS_TO_REFINE);

  const skipped = allFlagged.length - flagged.length;
  console.log(
    `[3/8] Refinando ${flagged.length} trecho(s) de baixa confiança com o modelo "${WHISPER_MODEL_REFINE}"` +
      (skipped > 0
        ? ` (${skipped} outro(s) trecho(s) de baixa confiança ficaram de fora do teto de ${MAX_SEGMENTS_TO_REFINE} - priorizados os de menor confiança).`
        : "..."),
  );

  const tmpDir = path.join(workDir, "audio", "refine-tmp");
  fs.mkdirSync(tmpDir, { recursive: true });

  let result = [...words];
  for (const segment of flagged) {
    try {
      const { words: newWords, rangeStartMs, rangeEndMs } =
        await retranscribeSegment(segment, fullWavPath, tmpDir);
      result = replaceWordsInRange(result, rangeStartMs, rangeEndMs, newWords);
    } catch (err) {
      console.warn(
        `[3/8] Falha ao refinar trecho "${segment.text}": ${(err as Error).message}`,
      );
    }
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });

  return result.sort((a, b) => a.startMs - b.startMs);
}

async function refineWithAi(words: Word[]): Promise<Word[]> {
  const segments = groupWordsIntoSegments(words);
  const stillFlagged = segments.filter(isLowConfidence);

  if (stillFlagged.length === 0) {
    return words;
  }

  const candidates = stillFlagged.flatMap((segment) =>
    segment.words
      .filter((w) => (w.confidence ?? 1) < LOW_CONFIDENCE_THRESHOLD)
      .map((word) => ({ word, sentenceText: segment.text })),
  );

  console.log(
    `[3/8] Revisando ${candidates.length} palavra(s) ainda incerta(s) com IA (${OPENAI_MODEL})...`,
  );

  // Word objects here are the same references as in `words` (groupWordsIntoSegments
  // doesn't clone them), so identity works as a map key back to the original array.
  const corrections = new Map<Word, string>();
  for (const { word, sentenceText } of candidates) {
    const correction = await suggestWordCorrection(sentenceText, word.text);
    if (correction) {
      corrections.set(word, correction);
    }
  }

  if (corrections.size === 0) {
    return words;
  }

  console.log(`[3/8] IA corrigiu ${corrections.size} palavra(s).`);

  return words.map((w) => {
    const correction = corrections.get(w);
    if (!correction) return w;
    return { ...w, text: correction, source: "gpt-4o-mini" as const };
  });
}

/**
 * Two-tier correction for words the primary (fast, small) transcription
 * was unsure about: first a local re-transcription pass with a bigger
 * whisper model, then - only for whatever is still low-confidence, and
 * only if an OpenAI key is configured - a narrow, context-aware AI review.
 * Both tiers are best-effort: failures are logged and the original word
 * is kept, never a hard pipeline failure.
 */
export async function refineLowConfidenceWords(
  words: Word[],
  fullWavPath: string,
  workDir: string,
): Promise<Word[]> {
  let current = words;

  if (ENABLE_MEDIUM_REFINEMENT) {
    current = await refineWithMedium(current, fullWavPath, workDir);
  }

  if (ENABLE_AI_REVIEW) {
    current = await refineWithAi(current);
  }

  return current;
}
