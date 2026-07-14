import fs from "node:fs";
import path from "node:path";
import { run } from "../lib/exec";
import { TRANSCRIBE_CHUNK_SECONDS } from "../lib/config";

export type AudioChunk = {
  index: number;
  file: string;
  startSeconds: number;
};

export type ExtractedAudio = {
  fullWavPath: string;
  chunks: AudioChunk[];
};

export async function stepExtractAudio(
  inputPath: string,
  workDir: string,
  durationSeconds: number,
): Promise<ExtractedAudio> {
  const audioDir = path.join(workDir, "audio");
  fs.mkdirSync(audioDir, { recursive: true });

  const fullWavPath = path.join(audioDir, "transcription.wav");
  console.log("[2/8] Extraindo áudio 16kHz mono para transcrição...");
  await run("ffmpeg", [
    "-y",
    "-i",
    inputPath,
    "-vn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-c:a",
    "pcm_s16le",
    fullWavPath,
  ]);

  if (durationSeconds <= TRANSCRIBE_CHUNK_SECONDS * 1.2) {
    return {
      fullWavPath,
      chunks: [{ index: 0, file: fullWavPath, startSeconds: 0 }],
    };
  }

  console.log(
    `[2/8] Vídeo longo (${durationSeconds.toFixed(0)}s): dividindo áudio em blocos de ~${TRANSCRIBE_CHUNK_SECONDS / 60}min...`,
  );
  const chunksDir = path.join(audioDir, "chunks");
  fs.mkdirSync(chunksDir, { recursive: true });
  const chunkPattern = path.join(chunksDir, "chunk-%03d.wav");

  await run("ffmpeg", [
    "-y",
    "-i",
    fullWavPath,
    "-f",
    "segment",
    "-segment_time",
    String(TRANSCRIBE_CHUNK_SECONDS),
    "-c",
    "copy",
    chunkPattern,
  ]);

  const files = fs
    .readdirSync(chunksDir)
    .filter((f) => f.startsWith("chunk-") && f.endsWith(".wav"))
    .sort();

  const chunks: AudioChunk[] = files.map((file, index) => ({
    index,
    file: path.join(chunksDir, file),
    startSeconds: index * TRANSCRIBE_CHUNK_SECONDS,
  }));

  console.log(`[2/8] ${chunks.length} blocos de áudio gerados.`);

  return { fullWavPath, chunks };
}
