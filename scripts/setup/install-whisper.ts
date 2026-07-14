import path from "node:path";
import {
  installWhisperCpp,
  downloadWhisperModel,
} from "@remotion/install-whisper-cpp";
import {
  WHISPER_CPP_VERSION,
  WHISPER_DIR_NAME,
  WHISPER_MODEL_PRIMARY,
  WHISPER_MODEL_FALLBACK,
  WHISPER_MODEL_REFINE,
} from "../lib/config";

const WHISPER_DIR = path.join(process.cwd(), WHISPER_DIR_NAME);

async function main() {
  console.log(`Installing whisper.cpp@${WHISPER_CPP_VERSION} to ${WHISPER_DIR} (CPU build, no CUDA/MLX)...`);
  const { alreadyExisted } = await installWhisperCpp({
    to: WHISPER_DIR,
    version: WHISPER_CPP_VERSION,
    printOutput: true,
  });
  console.log(alreadyExisted ? "whisper.cpp already installed." : "whisper.cpp installed.");

  for (const model of [
    WHISPER_MODEL_PRIMARY,
    WHISPER_MODEL_FALLBACK,
    WHISPER_MODEL_REFINE,
  ]) {
    console.log(`Downloading model "${model}"...`);
    const result = await downloadWhisperModel({
      model,
      folder: WHISPER_DIR,
      printOutput: true,
    });
    console.log(result.alreadyExisted ? `Model "${model}" already present.` : `Model "${model}" downloaded.`);
  }

  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
