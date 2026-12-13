import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import ffmpegStatic from 'ffmpeg-static';
import {
  buildVideoFilter,
  generateThumbnail,
  getTargetDimensions,
  normalizeToSrt,
  probeMedia,
  runFfmpegWithProgress,
} from '../../worker/src/ffmpeg.js';

const execFileAsync = promisify(execFile);

describe('FFmpeg Worker Processing Pipeline', () => {
  const workDir = path.join(os.tmpdir(), `ironframe-ffmpeg-test-${Date.now()}`);
  const inputMp4 = path.join(workDir, 'input-16x9.mp4');
  const outputMp4 = path.join(workDir, 'output-9x16.mp4');
  const outputThumb = path.join(workDir, 'thumb.jpg');
  const srtPath = path.join(workDir, 'captions.srt');

  beforeAll(async () => {
    await fs.mkdir(workDir, { recursive: true });
    await execFileAsync(
      ffmpegStatic as string,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=0x111111:s=1280x720:d=2',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=520:duration=2',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        inputMp4,
      ],
      { timeout: 20000 },
    );
  }, 30000);

  afterAll(async () => {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  });

  it('trims 16:9 footage, reframes to 9:16 (1080x1920), burns SRT subtitles, and generates JPEG thumbnail', async () => {
    const srt = normalizeToSrt('Round 1 Breakdown\nWatch the lead hook', 1.5);
    await fs.writeFile(srtPath, srt, 'utf8');

    const { width, height } = getTargetDimensions('9:16');
    const vf = buildVideoFilter(width, height, 'BLUR_PAD', srtPath);
    const progressUpdates: number[] = [];

    await runFfmpegWithProgress(
      [
        '-ss',
        '0',
        '-t',
        '1.5',
        '-i',
        inputMp4,
        '-vf',
        vf,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-c:a',
        'aac',
        outputMp4,
      ],
      1.5,
      async (pct) => {
        progressUpdates.push(pct);
      },
    );

    expect(existsSync(outputMp4)).toBe(true);
    const probed = await probeMedia(outputMp4);
    expect(probed.width).toBe(1080);
    expect(probed.height).toBe(1920);
    expect(probed.hasAudio).toBe(true);
    expect(probed.durationSec).toBeGreaterThan(1.0);

    const thumbOk = await generateThumbnail(outputMp4, outputThumb);
    expect(thumbOk).toBe(true);
    expect(existsSync(outputThumb)).toBe(true);
  }, 30000);
});
