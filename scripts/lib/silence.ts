import { run } from "./exec";

export type SilenceInterval = {
  startSeconds: number;
  endSeconds: number;
};

const SILENCE_START_RE = /silence_start:\s*(-?[\d.]+)/;
const SILENCE_END_RE = /silence_end:\s*(-?[\d.]+)/;

export async function detectSilences(
  inputPath: string,
  options: { minDurationSeconds: number; thresholdDb: number },
): Promise<SilenceInterval[]> {
  const { stderr } = await run(
    "ffmpeg",
    [
      "-i",
      inputPath,
      "-af",
      `silencedetect=noise=${options.thresholdDb}dB:d=${options.minDurationSeconds}`,
      "-f",
      "null",
      "-",
    ],
    // ffmpeg without -y can wait on stdin when output already exists; "-f null -"
    // never writes a real file so this is safe and doesn't need printOutput.
  );

  const silences: SilenceInterval[] = [];
  let pendingStart: number | null = null;

  for (const line of stderr.split("\n")) {
    const startMatch = line.match(SILENCE_START_RE);
    if (startMatch) {
      pendingStart = Number(startMatch[1]);
      continue;
    }
    const endMatch = line.match(SILENCE_END_RE);
    if (endMatch && pendingStart !== null) {
      silences.push({
        startSeconds: pendingStart,
        endSeconds: Number(endMatch[1]),
      });
      pendingStart = null;
    }
  }

  return silences;
}
