import fs from "node:fs";
import path from "node:path";
import { transcribe, toCaptions } from "@remotion/install-whisper-cpp";
import { serializeSrt, type Caption } from "@remotion/captions";
import {
  WHISPER_DIR_NAME,
  WHISPER_CPP_VERSION,
  WHISPER_MODEL_PRIMARY,
  WHISPER_MODEL_FALLBACK,
  WHISPER_LANGUAGE,
  WHISPER_ADDITIONAL_ARGS,
} from "../lib/config";

const WHISPER_DIR = path.join(process.cwd(), WHISPER_DIR_NAME);
import {
  mergeTokensToWords,
  groupWordsIntoSegments,
  segmentsToSrtLines,
  type Word,
  type Segment,
} from "../lib/transcript";
import { refineLowConfidenceWords } from "../lib/refine-transcript";
import type { ExtractedAudio } from "./02-extract-audio";

export type TranscriptResult = {
  language: string;
  words: Word[];
  segments: Segment[];
};

function writeTranscript(workDir: string, result: TranscriptResult): void {
  fs.writeFileSync(
    path.join(workDir, "transcript.json"),
    JSON.stringify(result, null, 2),
  );
  const srt = serializeSrt({ lines: segmentsToSrtLines(result.segments) });
  fs.writeFileSync(path.join(workDir, "transcript.srt"), srt);
}

async function transcribeChunk(
  inputPath: string,
  model: typeof WHISPER_MODEL_PRIMARY | typeof WHISPER_MODEL_FALLBACK,
): Promise<Caption[]> {
  const result = await transcribe({
    inputPath,
    whisperPath: WHISPER_DIR,
    whisperCppVersion: WHISPER_CPP_VERSION,
    model,
    language: WHISPER_LANGUAGE,
    tokenLevelTimestamps: true,
    printOutput: true,
    additionalArgs: WHISPER_ADDITIONAL_ARGS,
  });
  const { captions } = toCaptions({ whisperCppOutput: result });
  return captions;
}

export async function stepTranscribe(
  extracted: ExtractedAudio,
  workDir: string,
): Promise<TranscriptResult> {
  console.log(
    `[3/8] Transcrevendo (modelo "${WHISPER_MODEL_PRIMARY}", idioma "${WHISPER_LANGUAGE}", ${extracted.chunks.length} bloco(s))...`,
  );

  const allWords: Word[] = [];

  for (const chunk of extracted.chunks) {
    console.log(`[3/8] Bloco ${chunk.index + 1}/${extracted.chunks.length}...`);
    let tokens: Caption[];
    try {
      tokens = await transcribeChunk(chunk.file, WHISPER_MODEL_PRIMARY);
    } catch (err) {
      console.warn(
        `[3/8] Falha com modelo "${WHISPER_MODEL_PRIMARY}" no bloco ${chunk.index + 1}, tentando fallback "${WHISPER_MODEL_FALLBACK}": ${(err as Error).message}`,
      );
      tokens = await transcribeChunk(chunk.file, WHISPER_MODEL_FALLBACK);
    }

    const offsetMs = chunk.startSeconds * 1000;
    const words = mergeTokensToWords(tokens).map((w) => ({
      ...w,
      startMs: w.startMs + offsetMs,
      endMs: w.endMs + offsetMs,
    }));
    allWords.push(...words);
  }

  // Checkpoint before the (slower, best-effort) refinement pass: if that
  // gets interrupted, a usable un-refined transcript is still on disk
  // instead of losing this transcription entirely.
  writeTranscript(workDir, {
    language: WHISPER_LANGUAGE,
    words: allWords,
    segments: groupWordsIntoSegments(allWords),
  });

  const refinedWords = await refineLowConfidenceWords(
    allWords,
    extracted.fullWavPath,
    workDir,
  );
  const segments = groupWordsIntoSegments(refinedWords);
  const result: TranscriptResult = {
    language: WHISPER_LANGUAGE,
    words: refinedWords,
    segments,
  };

  writeTranscript(workDir, result);

  console.log(
    `[3/8] Transcrição concluída: ${refinedWords.length} palavras, ${segments.length} segmentos.`,
  );

  return result;
}
