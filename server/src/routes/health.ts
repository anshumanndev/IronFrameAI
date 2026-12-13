import { Router } from 'express';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import { query } from '../db/index.js';
import { getFfprobeBinary } from '../services/mediaProbe.js';
import { env } from '../config/env.js';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  let dbStatus = 'ok';
  let queuedJobs = 0;
  let runningJobs = 0;
  try {
    await query('SELECT 1');
    const jobs = await query<{ status: string; cnt: string }>(
      "SELECT status, COUNT(*)::text AS cnt FROM processing_jobs WHERE status IN ('QUEUED', 'RUNNING') GROUP BY status",
    );
    for (const row of jobs.rows) {
      if (row.status === 'QUEUED') queuedJobs = Number(row.cnt);
      if (row.status === 'RUNNING') runningJobs = Number(row.cnt);
    }
  } catch (err) {
    dbStatus = `error: ${(err as Error).message}`;
  }

  let storageWritable = false;
  try {
    await fs.mkdir(env.STORAGE_ROOT, { recursive: true });
    storageWritable = true;
  } catch {
    storageWritable = false;
  }

  const ffprobePath = getFfprobeBinary();
  const ffprobeAvailable = Boolean(ffprobePath && existsSync(ffprobePath));

  res.json({
    status: dbStatus === 'ok' ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    database: dbStatus,
    storageWritable,
    ffprobeAvailable,
    workerQueue: { queuedJobs, runningJobs },
  });
});
