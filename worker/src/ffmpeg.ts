import { spawn, execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

const execFileAsync = promisify(execFile);

export function getFfmpegPath(): string {
  const bin = process.env.FFMPEG_PATH || ffmpegStatic || 'ffmpeg';
  return bin;
}

export function getFfprobePath(): string {
  return process.env.FFPROBE_PATH || ffprobeStatic.path || 'ffprobe';
}

export function getTargetDimensions(aspectRatio: string): { width: number; height: number } {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1920, height: 1080 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '9:16':
    default:
      return { width: 1080, height: 1920 };
  }
}

export function buildVideoFilter(
  width: number,
  height: number,
  fitMode: string,
  subtitleFilePath?: string,
): string {
  let baseFilter: string;
  if (fitMode === 'BLUR_PAD') {
    baseFilter =
      `split=2[bg][fg];` +
      `[bg]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=20:5[b];` +
      `[fg]scale=${width}:${height}:force_original_aspect_ratio=decrease[f];` +
      `[b][f]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p`;
  } else if (fitMode === 'BLACK_PAD') {
    baseFilter = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p`;
  } else {
    // CROP
    baseFilter = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,format=yuv420p`;
  }

  if (subtitleFilePath) {
    // Escape Windows drive colon and backslashes for FFmpeg subtitles filter
    const escaped = subtitleFilePath
      .replace(/\\/g, '/')
      .replace(/:/g, '\\:');
    return `${baseFilter},subtitles='${escaped}':force_style='FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00090909,BorderStyle=1,Outline=2,Alignment=2,MarginV=48'`;
  }

  return baseFilter;
}

export async function probeMedia(filePath: string): Promise<{
  durationSec: number | null;
  width: number | null;
  height: number | null;
  hasAudio: boolean;
}> {
  try {
    const { stdout } = await execFileAsync(
      getFfprobePath(),
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 15000 },
    );
    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
    };
    const v = parsed.streams?.find((s) => s.codec_type === 'video');
    const a = parsed.streams?.find((s) => s.codec_type === 'audio');
    const d = parsed.format?.duration ? Number(parsed.format.duration) : NaN;
    return {
      durationSec: Number.isFinite(d) ? Number(d.toFixed(2)) : null,
      width: v?.width ?? null,
      height: v?.height ?? null,
      hasAudio: Boolean(a),
    };
  } catch {
    return { durationSec: null, width: null, height: null, hasAudio: false };
  }
}

export async function runFfmpegWithProgress(
  args: string[],
  expectedDurationSec: number,
  onProgress: (pct: number) => Promise<void>,
): Promise<void> {
  const bin = getFfmpegPath();
  if (!existsSync(bin) && bin !== 'ffmpeg') {
    throw new Error(`FFmpeg binary not found at ${bin}`);
  }

  const fullArgs = ['-y', '-progress', 'pipe:1', '-nostats', ...args];

  await new Promise<void>((resolve, reject) => {
    const child = spawn(bin, fullArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderrBuf = '';
    let lastReportedPct = 0;

    child.stdout.on('data', (chunk: Buffer) => {
      const lines = chunk.toString().split(/\r?\n/);
      for (const line of lines) {
        if (line.startsWith('out_time_us=')) {
          const us = Number(line.split('=')[1]);
          if (Number.isFinite(us) && expectedDurationSec > 0) {
            const pct = Math.min(95, Math.max(5, Math.round((us / 1_000_000 / expectedDurationSec) * 95)));
            if (pct - lastReportedPct >= 5) {
              lastReportedPct = pct;
              onProgress(pct).catch(() => {});
            }
          }
        }
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString();
      if (stderrBuf.length > 4000) {
        stderrBuf = stderrBuf.slice(-4000);
      }
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to spawn FFmpeg: ${err.message}`));
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderrBuf.trim().slice(-600)}`));
      }
    });
  });
}

export async function generateThumbnail(videoPath: string, outJpgPath: string): Promise<boolean> {
  try {
    await execFileAsync(
      getFfmpegPath(),
      ['-y', '-ss', '0.5', '-i', videoPath, '-vframes', '1', '-q:v', '4', outJpgPath],
      { timeout: 15000 },
    );
    return existsSync(outJpgPath);
  } catch {
    // Fallback to frame 0 if video is shorter than 0.5s
    try {
      await execFileAsync(
        getFfmpegPath(),
        ['-y', '-i', videoPath, '-vframes', '1', '-q:v', '4', outJpgPath],
        { timeout: 15000 },
      );
      return existsSync(outJpgPath);
    } catch {
      return false;
    }
  }
}

export async function createWorkTempDir(jobId: string): Promise<string> {
  const dir = path.join(os.tmpdir(), 'ironframe-worker', jobId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export function normalizeToSrt(rawText: string, totalDurationSec: number): string {
  const trimmed = rawText.trim();
  if (!trimmed) return '';
  // If user already supplied valid SRT timestamps ("-->"), keep as-is
  if (trimmed.includes('-->')) {
    return trimmed;
  }
  // Convert plain lines into evenly spaced SRT cues
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';

  const sliceSec = Math.max(1.5, totalDurationSec / lines.length);
  const fmt = (sec: number) => {
    const ms = Math.round(sec * 1000);
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const rem = ms % 1000;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(rem).padStart(3, '0')}`;
  };

  return lines
    .map((line, i) => {
      const start = i * sliceSec;
      const end = Math.min(totalDurationSec, (i + 1) * sliceSec);
      return `${i + 1}\n${fmt(start)} --> ${fmt(end)}\n${line}\n`;
    })
    .join('\n');
}

export async function sha256File(filePath: string): Promise<string> {
  const data = await fs.readFile(filePath);
  return crypto.createHash('sha256').update(data).digest('hex');
}
