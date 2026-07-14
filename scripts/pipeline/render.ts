import fs from "node:fs";
import path from "node:path";
import { stepRender } from "./08-render";
import { selectKeptStories, type StoryCandidate } from "../lib/stories";
import { workDirFor, outputDirFor } from "../lib/paths";
import type { VideoInspection } from "../lib/ffprobe";
import type { Timeline } from "../lib/timeline";
import type { TranscriptResult } from "./03-transcribe";

function readJson<T>(filePath: string, label: string): T {
  if (!fs.existsSync(filePath)) {
    console.error(
      `Faltando ${label} (${filePath}). Rode primeiro: npm run pipeline -- <video>`,
    );
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
}

async function main() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("Uso: npm run pipeline:render -- caminho/do/video.mp4");
    process.exit(1);
  }
  if (!fs.existsSync(inputPath)) {
    console.error(`Arquivo não encontrado: ${inputPath}`);
    process.exit(1);
  }

  const workDir = workDirFor(inputPath);
  const outputDir = outputDirFor(inputPath);

  const inspection = readJson<VideoInspection>(
    path.join(workDir, "inspection.json"),
    "inspection.json",
  );
  const transcript = readJson<TranscriptResult>(
    path.join(workDir, "transcript.json"),
    "transcript.json",
  );
  const timeline = readJson<Timeline>(
    path.join(workDir, "timeline.json"),
    "timeline.json",
  );
  const candidates = readJson<StoryCandidate[]>(
    path.join(workDir, "stories.json"),
    "stories.json",
  );
  if (!Array.isArray(candidates)) {
    console.error(
      "stories.json inválido (esperado um array) - verifique a edição manual.",
    );
    process.exit(1);
  }

  const enhancedAudioPath = path.join(workDir, "audio", "enhanced.wav");
  if (!fs.existsSync(enhancedAudioPath)) {
    console.error(
      `Faltando áudio tratado (${enhancedAudioPath}). Rode primeiro: npm run pipeline -- <video>`,
    );
    process.exit(1);
  }

  const stories = selectKeptStories(candidates);
  console.log(
    `[8/8] ${stories.length}/${candidates.length} stories mantidos ` +
      `(${candidates.length - stories.length} marcados "keep": false).`,
  );
  if (stories.length === 0) {
    console.error("Nenhuma story mantida - nada para renderizar.");
    process.exit(1);
  }

  fs.mkdirSync(outputDir, { recursive: true });

  await stepRender(
    inputPath,
    workDir,
    outputDir,
    inspection,
    enhancedAudioPath,
    timeline.segments,
    transcript.words,
    stories,
  );

  for (const file of [
    "transcript.json",
    "transcript.srt",
    "timeline.json",
    "stories.json",
  ]) {
    fs.copyFileSync(path.join(workDir, file), path.join(outputDir, file));
  }

  console.log(`\nPronto! Saída em ${outputDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
