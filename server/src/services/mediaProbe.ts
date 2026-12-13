import { execFile } from 'child_process';
import { promisify } from 'util';
import ffprobeStatic from 'ffprobe-static';
import { env } from '../config/env.js';

const execFileAsync = promisify(execFile);

export interface MediaProbeResult {
  durationSec: number | null;
  width: number | null;
  height: number | null;
  hasAudio: boolean;
  codec: string | null;
}

export function getFfprobeBinary(): string {
  return env.FFPROBE_PATH || ffprobeStatic.path;
}

export async function probeMediaFile(filePath: string): Promise<MediaProbeResult> {
  try {
    const bin = getFfprobeBinary();
    const { stdout } = await execFileAsync(
      bin,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 15000 },
    );
    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
      }>;
    };

    const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
    const audioStream = parsed.streams?.find((s) => s.codec_type === 'audio');
    const durationRaw = parsed.format?.duration ? Number(parsed.format.duration) : NaN;

    return {
      durationSec: Number.isFinite(durationRaw) ? Number(durationRaw.toFixed(2)) : null,
      width: videoStream?.width ?? null,
      height: videoStream?.height ?? null,
      hasAudio: Boolean(audioStream),
      codec: videoStream?.codec_name ?? audioStream?.codec_name ?? null,
    };
  } catch (err) {
    console.warn('[mediaProbe] ffprobe failed or unsupported file:', (err as Error).message);
    return {
      durationSec: null,
      width: null,
      height: null,
      hasAudio: false,
      codec: null,
    };
  }
}
