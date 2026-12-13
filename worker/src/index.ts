import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { Pool } from 'pg';
import {
  buildVideoFilter,
  createWorkTempDir,
  generateThumbnail,
  getTargetDimensions,
  normalizeToSrt,
  probeMedia,
  runFfmpegWithProgress,
  sha256File,
} from './ffmpeg.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

const PGLITE_PORT = Number(process.env.PGLITE_PORT || 54329);
const STORAGE_ROOT = path.resolve(rootDir, process.env.STORAGE_ROOT || './storage');
const POLL_MS = Number(process.env.WORKER_POLL_MS || 1500);

const connectionString =
  process.env.DATABASE_URL || `postgres://postgres:postgres@127.0.0.1:${PGLITE_PORT}/postgres`;

const pool = new Pool({ connectionString, max: 5 });

function resolveStoragePath(storageKey: string): string {
  const cleaned = storageKey.replace(/^[/\\]+/, '');
  const resolved = path.resolve(STORAGE_ROOT, cleaned);
  if (!resolved.startsWith(STORAGE_ROOT + path.sep) && resolved !== STORAGE_ROOT) {
    throw new Error('Invalid storage key');
  }
  return resolved;
}

interface JobRow {
  id: string;
  workspace_id: string;
  project_id: string;
  requested_by_id: string;
  job_type: string;
  params: Record<string, unknown>;
}

async function claimNextJob(): Promise<JobRow | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const sel = await client.query<JobRow>(
      `SELECT id, workspace_id, project_id, requested_by_id, job_type, params
       FROM processing_jobs
       WHERE status = 'QUEUED'
       ORDER BY created_at ASC
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
    );
    const job = sel.rows[0];
    if (!job) {
      await client.query('COMMIT');
      return null;
    }

    await client.query(
      `UPDATE processing_jobs
       SET status = 'RUNNING', progress = 5, attempts = attempts + 1, started_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [job.id],
    );
    await client.query('COMMIT');
    return job;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function updateProgress(jobId: string, pct: number) {
  await pool.query('UPDATE processing_jobs SET progress = $1, updated_at = NOW() WHERE id = $2', [
    pct,
    jobId,
  ]);
}

async function saveOutputAndExport(
  job: JobRow,
  outputTempPath: string,
  thumbTempPath: string | null,
  aspectRatio: string,
  outputName: string,
) {
  const exportAssetId = crypto.randomUUID();
  const storageKey = path.posix.join(job.workspace_id, 'exports', `${exportAssetId}.mp4`);
  const absOut = resolveStoragePath(storageKey);
  await fs.mkdir(path.dirname(absOut), { recursive: true });
  await fs.copyFile(outputTempPath, absOut);

  let thumbnailKey: string | null = null;
  if (thumbTempPath && existsSync(thumbTempPath)) {
    thumbnailKey = path.posix.join(job.workspace_id, 'thumbnails', `${exportAssetId}.jpg`);
    const absThumb = resolveStoragePath(thumbnailKey);
    await fs.mkdir(path.dirname(absThumb), { recursive: true });
    await fs.copyFile(thumbTempPath, absThumb);
  }

  const stat = await fs.stat(absOut);
  const probe = await probeMedia(absOut);
  const checksum = await sha256File(absOut);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO media_assets (
        id, workspace_id, owner_id, name, original_filename,
        asset_type, mime_type, file_size_bytes, storage_key, thumbnail_key,
        duration_sec, width, height, checksum_sha256, folder, tags
      ) VALUES ($1,$2,$3,$4,$5,'GENERATED_VIDEO','video/mp4',$6,$7,$8,$9,$10,$11,$12,'Exports','["export"]'::jsonb)`,
      [
        exportAssetId,
        job.workspace_id,
        job.requested_by_id,
        outputName,
        `${outputName.replace(/[^a-zA-Z0-9_-]+/g, '_')}.mp4`,
        stat.size,
        storageKey,
        thumbnailKey,
        probe.durationSec,
        probe.width,
        probe.height,
        checksum,
      ],
    );

    const verRes = await client.query<{ max_ver: number | null }>(
      'SELECT MAX(version)::int AS max_ver FROM video_exports WHERE project_id = $1',
      [job.project_id],
    );
    const nextVersion = (verRes.rows[0]?.max_ver || 0) + 1;

    await client.query(
      `INSERT INTO video_exports (
        workspace_id, project_id, job_id, asset_id, version, aspect_ratio, duration_sec, file_size_bytes, created_by_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        job.workspace_id,
        job.project_id,
        job.id,
        exportAssetId,
        nextVersion,
        aspectRatio,
        probe.durationSec,
        stat.size,
        job.requested_by_id,
      ],
    );

    await client.query(
      `UPDATE processing_jobs
       SET status = 'SUCCEEDED', progress = 100, output_asset_id = $1, completed_at = NOW(), updated_at = NOW()
       WHERE id = $2`,
      [exportAssetId, job.id],
    );

    await client.query(
      `UPDATE projects
       SET status = CASE WHEN status = 'PROCESSING' THEN 'EDITING' ELSE status END,
           updated_at = NOW()
       WHERE id = $1`,
      [job.project_id],
    );

    await client.query(
      `INSERT INTO notifications (workspace_id, user_id, title, message, link)
       VALUES ($1, $2, 'Export completed', $3, $4)`,
      [
        job.workspace_id,
        job.requested_by_id,
        `Video export v${nextVersion} finished rendering.`,
        `/projects/${job.project_id}?tab=exports`,
      ],
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function processClipJob(job: JobRow, tempDir: string) {
  const p = job.params as {
    sourceAssetId: string;
    startSec: number;
    endSec: number;
    aspectRatio?: string;
    fitMode?: string;
    subtitleText?: string;
    audioAssetId?: string | null;
    audioVolume?: number;
    muteSourceAudio?: boolean;
  };

  const srcRes = await pool.query<{ storage_key: string; name: string }>(
    'SELECT storage_key, name FROM media_assets WHERE id = $1 AND workspace_id = $2',
    [p.sourceAssetId, job.workspace_id],
  );
  if (!srcRes.rows[0]) throw new Error('Source video asset no longer exists');

  const srcPath = resolveStoragePath(srcRes.rows[0].storage_key);
  if (!existsSync(srcPath)) throw new Error('Source video file is missing from storage');

  const duration = Math.max(0.5, Number(p.endSec) - Number(p.startSec));
  const aspectRatio = p.aspectRatio || '9:16';
  const fitMode = p.fitMode || 'CROP';
  const { width, height } = getTargetDimensions(aspectRatio);

  let srtPath: string | undefined;
  if (p.subtitleText && p.subtitleText.trim()) {
    const srtContent = normalizeToSrt(p.subtitleText, duration);
    if (srtContent) {
      srtPath = path.join(tempDir, 'subtitles.srt');
      await fs.writeFile(srtPath, srtContent, 'utf8');
    }
  }

  let audioPath: string | null = null;
  if (p.audioAssetId) {
    const audRes = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM media_assets WHERE id = $1 AND workspace_id = $2',
      [p.audioAssetId, job.workspace_id],
    );
    if (audRes.rows[0]) {
      const candidate = resolveStoragePath(audRes.rows[0].storage_key);
      if (existsSync(candidate)) audioPath = candidate;
    }
  }

  const srcProbe = await probeMedia(srcPath);
  const outMp4 = path.join(tempDir, 'output.mp4');
  const outThumb = path.join(tempDir, 'thumb.jpg');
  const vf = buildVideoFilter(width, height, fitMode, srtPath);

  const args: string[] = ['-ss', String(p.startSec), '-t', String(duration), '-i', srcPath];

  if (audioPath) {
    args.push('-stream_loop', '-1', '-i', audioPath);
  }

  if (audioPath) {
    const vol = p.audioVolume ?? 0.35;
    if (p.muteSourceAudio || !srcProbe.hasAudio) {
      args.push(
        '-filter_complex',
        `[0:v]${vf}[vout];[1:a]volume=${vol}[aout]`,
        '-map',
        '[vout]',
        '-map',
        '[aout]',
        '-shortest',
      );
    } else {
      args.push(
        '-filter_complex',
        `[0:v]${vf}[vout];[1:a]volume=${vol}[bg];[0:a][bg]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
        '-map',
        '[vout]',
        '-map',
        '[aout]',
      );
    }
  } else {
    args.push('-vf', vf);
    if (p.muteSourceAudio) {
      args.push('-an');
    }
  }

  args.push(
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '22',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    outMp4,
  );

  await runFfmpegWithProgress(args, duration, (pct) => updateProgress(job.id, pct));
  await generateThumbnail(outMp4, outThumb);

  const label = `Clip ${aspectRatio} (${p.startSec}s-${p.endSec}s)`;
  await saveOutputAndExport(job, outMp4, outThumb, aspectRatio, label);
}

async function processAssembleJob(job: JobRow, tempDir: string) {
  const p = job.params as {
    aspectRatio?: string;
    fitMode?: string;
    voiceoverAssetId?: string | null;
    musicAssetId?: string | null;
    musicVolume?: number;
    subtitleSrt?: string;
    burnSubtitles?: boolean;
    sceneIds?: string[];
  };

  const scenesRes = await pool.query<{
    id: string;
    title: string;
    duration_sec: number;
    asset_id: string | null;
    storage_key: string | null;
    mime_type: string | null;
    visual_description: string;
    narration_text: string;
  }>(
    `SELECT sc.id, sc.title, sc.duration_sec, sc.asset_id, ma.storage_key, ma.mime_type, sc.visual_description, sc.narration_text
     FROM scenes sc
     LEFT JOIN media_assets ma ON ma.id = sc.asset_id
     WHERE sc.project_id = $1 AND sc.workspace_id = $2
     ORDER BY sc.sort_order ASC, sc.created_at ASC`,
    [job.project_id, job.workspace_id],
  );

  const scenes =
    p.sceneIds && p.sceneIds.length > 0
      ? scenesRes.rows.filter((s) => p.sceneIds!.includes(s.id))
      : scenesRes.rows;

  if (scenes.length === 0) {
    throw new Error('No scenes with attached media assets found for assembly');
  }

  const aspectRatio = p.aspectRatio || '9:16';
  const fitMode = p.fitMode || 'CROP';
  const { width, height } = getTargetDimensions(aspectRatio);
  const vf = buildVideoFilter(width, height, fitMode);

  const segmentPaths: string[] = [];
  let totalDuration = 0;

  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const dur = Math.max(1, Number(sc.duration_sec) || 5);
    totalDuration += dur;

    const segPath = path.join(tempDir, `seg_${i}.mp4`);

    if (!sc.storage_key) {
      const accent = i % 3 === 0 ? '0x7f1d1d' : i % 3 === 1 ? '0x27272a' : '0x18181b';
      const generatedVf =
        `drawbox=x='-w/4+t*w/12':y=h*0.12:w=w*0.72:h=h*0.76:color=${accent}@0.55:t=fill,` +
        `drawbox=x='w*0.08':y='h*0.82':w='w*0.84':h='h*0.025':color=0xe03131@0.9:t=fill,` +
        `drawbox=x='w*0.10':y='h*0.86':w='w*0.80':h='h*0.010':color=0xffffff@0.45:t=fill,` +
        `format=yuv420p,fps=30`;

      await runFfmpegWithProgress(
        [
          '-f', 'lavfi', '-i', `color=c=0x09090b:s=${width}x${height}:d=${dur}:r=30`,
          '-f', 'lavfi', '-i', `sine=frequency=${110 + i * 35}:sample_rate=44100:duration=${dur}`,
          '-vf', generatedVf,
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22',
          '-c:a', 'aac', '-b:a', '128k', '-shortest', segPath,
        ],
        dur,
        async () => {},
      );
      segmentPaths.push(segPath);
      await updateProgress(job.id, Math.min(70, Math.round(((i + 1) / scenes.length) * 65)));
      continue;
    }

    const assetPath = resolveStoragePath(sc.storage_key);
    if (!existsSync(assetPath)) {
      throw new Error(`Media file missing for scene "${sc.title}"`);
    }

    const isImage = sc.mime_type?.startsWith('image/') ?? false;

    if (isImage) {
      await runFfmpegWithProgress(
        [
          '-loop',
          '1',
          '-t',
          String(dur),
          '-i',
          assetPath,
          '-f',
          'lavfi',
          '-t',
          String(dur),
          '-i',
          'anullsrc=channel_layout=stereo:sample_rate=44100',
          '-vf',
          `${vf},fps=30`,
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '22',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-shortest',
          segPath,
        ],
        dur,
        async () => {},
      );
    } else {
      const probe = await probeMedia(assetPath);
      const segArgs = ['-t', String(dur), '-i', assetPath];
      if (!probe.hasAudio) {
        segArgs.push(
          '-f',
          'lavfi',
          '-t',
          String(dur),
          '-i',
          'anullsrc=channel_layout=stereo:sample_rate=44100',
        );
      }
      segArgs.push(
        '-vf',
        `${vf},fps=30`,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '22',
        '-c:a',
        'aac',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-b:a',
        '128k',
        '-shortest',
        segPath,
      );
      await runFfmpegWithProgress(segArgs, dur, async () => {});
    }

    segmentPaths.push(segPath);
    await updateProgress(job.id, Math.min(70, Math.round(((i + 1) / scenes.length) * 65)));
  }

  const concatListPath = path.join(tempDir, 'concat.txt');
  await fs.writeFile(
    concatListPath,
    segmentPaths.map((sp) => `file '${sp.replace(/'/g, "'\\''")}'`).join('\n'),
    'utf8',
  );

  const concatMp4 = path.join(tempDir, 'concat.mp4');
  await runFfmpegWithProgress(
    ['-f', 'concat', '-safe', '0', '-i', concatListPath, '-c', 'copy', concatMp4],
    totalDuration,
    async () => {},
  );

  await updateProgress(job.id, 80);

  let srtPath: string | undefined;
  if (p.burnSubtitles !== false && p.subtitleSrt && p.subtitleSrt.trim()) {
    const normalized = normalizeToSrt(p.subtitleSrt, totalDuration);
    if (normalized) {
      srtPath = path.join(tempDir, 'subs.srt');
      await fs.writeFile(srtPath, normalized, 'utf8');
    }
  }

  let voPath: string | null = null;
  if (p.voiceoverAssetId) {
    const r = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM media_assets WHERE id = $1 AND workspace_id = $2',
      [p.voiceoverAssetId, job.workspace_id],
    );
    if (r.rows[0]) {
      const cp = resolveStoragePath(r.rows[0].storage_key);
      if (existsSync(cp)) voPath = cp;
    }
  }

  let musicPath: string | null = null;
  if (p.musicAssetId) {
    const r = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM media_assets WHERE id = $1 AND workspace_id = $2',
      [p.musicAssetId, job.workspace_id],
    );
    if (r.rows[0]) {
      const cp = resolveStoragePath(r.rows[0].storage_key);
      if (existsSync(cp)) musicPath = cp;
    }
  }

  const finalMp4 = path.join(tempDir, 'final.mp4');
  if (!srtPath && !voPath && !musicPath) {
    await fs.copyFile(concatMp4, finalMp4);
  } else {
    const finalArgs: string[] = ['-i', concatMp4];
    let audioIdx = 1;
    let voIdx: number | null = null;
    let musicIdx: number | null = null;
    if (voPath) {
      finalArgs.push('-i', voPath);
      voIdx = audioIdx++;
    }
    if (musicPath) {
      finalArgs.push('-stream_loop', '-1', '-i', musicPath);
      musicIdx = audioIdx++;
    }

    const filterParts: string[] = [];
    if (srtPath) {
      const escaped = srtPath.replace(/\\/g, '/').replace(/:/g, '\\:');
      filterParts.push(
        `[0:v]subtitles='${escaped}':force_style='FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00090909,BorderStyle=1,Outline=2,Alignment=2,MarginV=48'[vout]`,
      );
    }

    if (voIdx !== null && musicIdx !== null) {
      const mv = p.musicVolume ?? 0.25;
      filterParts.push(`[${musicIdx}:a]volume=${mv}[bg];[${voIdx}:a][bg]amix=inputs=2:duration=first[aout]`);
    } else if (voIdx !== null) {
      filterParts.push(`[${voIdx}:a]anull[aout]`);
    } else if (musicIdx !== null) {
      const mv = p.musicVolume ?? 0.25;
      filterParts.push(`[${musicIdx}:a]volume=${mv}[m];[0:a][m]amix=inputs=2:duration=first[aout]`);
    }

    if (filterParts.length > 0) {
      finalArgs.push('-filter_complex', filterParts.join(';'));
    }

    finalArgs.push('-map', srtPath ? '[vout]' : '0:v');
    finalArgs.push('-map', voIdx !== null || musicIdx !== null ? '[aout]' : '0:a');
    finalArgs.push(
      '-c:v',
      srtPath ? 'libx264' : 'copy',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-shortest',
      '-movflags',
      '+faststart',
      finalMp4,
    );

    await runFfmpegWithProgress(finalArgs, totalDuration, async () => {});
  }

  const outThumb = path.join(tempDir, 'thumb.jpg');
  await generateThumbnail(finalMp4, outThumb);
  await saveOutputAndExport(job, finalMp4, outThumb, aspectRatio, `Hybrid Assembly ${aspectRatio}`);
}

async function processJob(job: JobRow) {
  const tempDir = await createWorkTempDir(job.id);
  try {
    if (job.job_type === 'CLIP_TRIM') {
      await processClipJob(job, tempDir);
    } else if (job.job_type === 'ASSEMBLE_SCENES') {
      await processAssembleJob(job, tempDir);
    } else {
      throw new Error(`Unsupported job type: ${job.job_type}`);
    }
    console.log(`[worker] Job ${job.id} (${job.job_type}) SUCCEEDED`);
  } catch (err) {
    const message = (err as Error).message || 'Unknown FFmpeg worker error';
    console.error(`[worker] Job ${job.id} FAILED:`, message);
    await pool.query(
      `UPDATE processing_jobs
       SET status = 'FAILED', error_code = 'PROCESSING_FAILED', error_message = $1, completed_at = NOW(), updated_at = NOW()
       WHERE id = $2`,
      [message.slice(0, 1000), job.id],
    );
    await pool.query(
      `UPDATE projects
       SET status = CASE WHEN status = 'PROCESSING' THEN 'EDITING' ELSE status END, updated_at = NOW()
       WHERE id = $1`,
      [job.project_id],
    );
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function loop() {
  console.log('[worker] IRONFRAME AI FFmpeg processing worker started.');
  let running = true;

  const stop = async () => {
    running = false;
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  while (running) {
    try {
      const job = await claimNextJob();
      if (job) {
        processJob(job).catch((err) => {
          console.error(`[worker] Job ${job.id} processing error:`, err);
        });
      } else {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
    } catch (err) {
      console.error('[worker] Error in main loop:', err);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }
}

loop().catch((err) => {
  console.error('[worker] Fatal error:', err);
  process.exit(1);
});
