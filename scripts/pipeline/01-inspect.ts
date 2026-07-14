import fs from "node:fs";
import path from "node:path";
import { inspectVideo, type VideoInspection } from "../lib/ffprobe";

export async function stepInspect(
  inputPath: string,
  workDir: string,
): Promise<VideoInspection> {
  const inspection = await inspectVideo(inputPath);

  fs.mkdirSync(workDir, { recursive: true });
  fs.writeFileSync(
    path.join(workDir, "inspection.json"),
    JSON.stringify(inspection, null, 2),
  );

  console.log(
    `[1/8] Inspeção: ${inspection.width}x${inspection.height} @ ${inspection.fps}fps, ` +
      `${inspection.videoCodec}, ${inspection.durationSeconds.toFixed(1)}s, ` +
      `áudio ${inspection.audioCodec ?? "nenhum"} ${inspection.audioChannels ?? "-"}ch @ ${inspection.audioSampleRate ?? "-"}Hz`,
  );

  return inspection;
}
