import { run } from "./exec";

export type VideoInspection = {
  durationSeconds: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string | null;
  audioChannels: number | null;
  audioSampleRate: number | null;
};

type FfprobeStream = {
  codec_type: string;
  codec_name: string;
  width?: number;
  height?: number;
  duration?: string;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  channels?: number;
  sample_rate?: string;
};

function parseFrameRate(rate: string): number {
  const [num, den] = rate.split("/").map(Number);
  if (!den) return num;
  return num / den;
}

export async function inspectVideo(filePath: string): Promise<VideoInspection> {
  const { stdout } = await run("ffprobe", [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);

  const data: { format?: { duration?: string }; streams: FfprobeStream[] } =
    JSON.parse(stdout);
  const videoStream = data.streams.find((s) => s.codec_type === "video");
  const audioStream = data.streams.find((s) => s.codec_type === "audio");

  if (!videoStream) {
    throw new Error(`No video stream found in ${filePath}`);
  }

  const durationSeconds = Number(
    data.format?.duration ?? videoStream.duration ?? 0,
  );

  return {
    durationSeconds,
    width: videoStream.width ?? 0,
    height: videoStream.height ?? 0,
    fps: parseFrameRate(
      videoStream.r_frame_rate ?? videoStream.avg_frame_rate ?? "0/1",
    ),
    videoCodec: videoStream.codec_name,
    audioCodec: audioStream?.codec_name ?? null,
    audioChannels: audioStream?.channels ?? null,
    audioSampleRate: audioStream ? Number(audioStream.sample_rate) : null,
  };
}
