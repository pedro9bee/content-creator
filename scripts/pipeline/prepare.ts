import fs from "node:fs";
import { stepInspect } from "./01-inspect";
import { stepExtractAudio } from "./02-extract-audio";
import { stepTranscribe } from "./03-transcribe";
import { stepEnhanceAudio } from "./04-enhance-audio";
import { stepSilenceTimeline } from "./05-silence-timeline";
import { stepSplitStories } from "./07-stories";
import { workDirFor } from "../lib/paths";
import type { StoryCandidate } from "../lib/stories";

function printReviewInstructions(
  inputPath: string,
  workDir: string,
  candidates: StoryCandidate[],
) {
  console.log(`
Revisão manual necessária antes de renderizar:
  1. Abra:      ${workDir}/stories.json
  2. Para cada story, leia o campo "text" e avalie se faz sentido como clipe isolado de ~15s.
  3. Marque "keep": false nos que devem ser descartados (default: mantido).
  4. (Opcional) Ajuste manualmente alguma palavra em ${workDir}/transcript.json.
  5. Quando terminar, rode:

       npm run pipeline:render -- ${inputPath}

  Isso renderiza só os stories mantidos, renumerados sequencialmente
  ("Parte NN/total" reflete o total final, não os ${candidates.length} candidatos).
`);
}

async function main() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("Uso: npm run pipeline -- caminho/do/video.mp4");
    process.exit(1);
  }
  if (!fs.existsSync(inputPath)) {
    console.error(`Arquivo não encontrado: ${inputPath}`);
    process.exit(1);
  }

  const workDir = workDirFor(inputPath);
  fs.mkdirSync(workDir, { recursive: true });

  // 1. Inspeção
  const inspection = await stepInspect(inputPath, workDir);

  // 2. Áudio para transcrição (16kHz mono, em blocos para vídeos longos)
  const extracted = await stepExtractAudio(
    inputPath,
    workDir,
    inspection.durationSeconds,
  );

  // 3. Transcrição (whisper.cpp, modelo small, pt, fallback base, refino
  //    automático de baixa confiança com medium + revisão opcional por IA)
  const transcript = await stepTranscribe(extracted, workDir);

  // 4. Melhoria do áudio (preserva o original)
  await stepEnhanceAudio(
    inputPath,
    workDir,
    inspection.audioSampleRate ?? 44100,
  );

  // 5. Remoção de silêncios -> timeline.json (cortes alinhados a palavras)
  const timeline = await stepSilenceTimeline(
    inputPath,
    workDir,
    inspection.durationSeconds,
    transcript.words,
  );

  // 6. Legendas: dados já prontos em transcript.json; renderizadas no passo de render
  console.log(
    "[6/8] Legendas prontas a partir da transcrição (renderizadas no passo de render).",
  );

  // 7. Divisão em Stories candidatos (~15s, janela 12-18s)
  const candidates = stepSplitStories(
    timeline.segments,
    timeline.totalEditedDurationSeconds,
    transcript.words,
    workDir,
  );

  printReviewInstructions(inputPath, workDir, candidates);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
