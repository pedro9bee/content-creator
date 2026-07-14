import fs from "node:fs";
import path from "node:path";
import { run } from "../lib/exec";

// Light-touch chain: remove low rumble, take some noise off the floor,
// normalize loudness, and cap true peak so nothing clips. No aggressive
// gating/de-essing that would make the voice sound processed.
const AUDIO_FILTERS = [
  "highpass=f=80",
  "afftdn=nr=10:nf=-25",
  "loudnorm=I=-16:TP=-1.5:LRA=11",
].join(",");

export async function stepEnhanceAudio(
  inputPath: string,
  workDir: string,
  sourceSampleRate: number,
): Promise<string> {
  const audioDir = path.join(workDir, "audio");
  fs.mkdirSync(audioDir, { recursive: true });
  const enhancedPath = path.join(audioDir, "enhanced.wav");

  console.log("[4/8] Melhorando áudio (highpass + denoise leve + loudnorm)...");
  await run("ffmpeg", [
    "-y",
    "-i",
    inputPath,
    "-vn",
    "-af",
    AUDIO_FILTERS,
    // Some filters in the chain otherwise negotiate a much higher sample
    // rate; pin it back to the source's rate to avoid bloating the file.
    "-ar",
    String(sourceSampleRate),
    "-c:a",
    "pcm_s16le",
    enhancedPath,
  ]);

  console.log(`[4/8] Áudio tratado salvo em ${enhancedPath} (original preservado).`);

  return enhancedPath;
}
