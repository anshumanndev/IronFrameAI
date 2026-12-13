import { Router } from 'express';
import { CreateAssembleJobSchema, CreateClipJobSchema } from '@ironframe/shared';
import { query, withTransaction } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { HttpError } from '../middleware/errorHandler.js';

export const jobsRouter = Router();

jobsRouter.use(requireAuth, requireWorkspaceMember);

// List processing jobs in workspace
jobsRouter.get('/', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : '';

    const { rows } = await query(
      `SELECT pj.*, p.title AS project_title, ma.name AS output_asset_name
       FROM processing_jobs pj
       JOIN projects p ON p.id = pj.project_id
       LEFT JOIN media_assets ma ON ma.id = pj.output_asset_id
       WHERE pj.workspace_id = $1 AND ($2 = '' OR pj.project_id::text = $2)
       ORDER BY pj.created_at DESC
       LIMIT 50`,
      [wsId, projectId],
    );
    res.json({ jobs: rows });
  } catch (err) {
    next(err);
  }
});

// Get single job status
jobsRouter.get('/:jobId', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const { rows } = await query(
      `SELECT pj.*, p.title AS project_title, ma.name AS output_asset_name
       FROM processing_jobs pj
       JOIN projects p ON p.id = pj.project_id
       LEFT JOIN media_assets ma ON ma.id = pj.output_asset_id
       WHERE pj.id = $1 AND pj.workspace_id = $2`,
      [req.params.jobId, wsId],
    );
    if (!rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Processing job not found');
    }
    res.json({ job: rows[0] });
  } catch (err) {
    next(err);
  }
});

// Queue a Clip Studio FFmpeg job
jobsRouter.post('/clip', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const data = CreateClipJobSchema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    if (data.endSec <= data.startSec) {
      throw new HttpError(400, 'INVALID_TIMESTAMPS', 'End time must be greater than start time');
    }

    const projCheck = await query('SELECT id FROM projects WHERE id = $1 AND workspace_id = $2', [
      data.projectId,
      wsId,
    ]);
    if (!projCheck.rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Project not found');
    }

    const assetCheck = await query<{
      id: string;
      asset_type: string;
      duration_sec: number | null;
    }>(
      'SELECT id, asset_type, duration_sec FROM media_assets WHERE id = $1 AND workspace_id = $2',
      [data.sourceAssetId, wsId],
    );
    const sourceAsset = assetCheck.rows[0];
    if (!sourceAsset) {
      throw new HttpError(404, 'NOT_FOUND', 'Source video asset not found');
    }
    if (sourceAsset.duration_sec && data.endSec > sourceAsset.duration_sec + 0.5) {
      throw new HttpError(
        400,
        'END_EXCEEDS_DURATION',
        `End time (${data.endSec}s) exceeds source video duration (${sourceAsset.duration_sec}s)`,
      );
    }

    if (data.audioAssetId) {
      const audioCheck = await query(
        'SELECT id FROM media_assets WHERE id = $1 AND workspace_id = $2',
        [data.audioAssetId, wsId],
      );
      if (!audioCheck.rows[0]) {
        throw new HttpError(404, 'NOT_FOUND', 'Selected background audio asset not found');
      }
    }

    const job = await withTransaction(async (client) => {
      const ins = await client.query(
        `INSERT INTO processing_jobs (workspace_id, project_id, requested_by_id, job_type, params, status, progress)
         VALUES ($1, $2, $3, 'CLIP_TRIM', $4, 'QUEUED', 0)
         RETURNING *`,
        [wsId, data.projectId, req.user!.id, JSON.stringify(data)],
      );
      await client.query(
        `UPDATE projects SET status = 'PROCESSING', updated_at = NOW()
         WHERE id = $1 AND status NOT IN ('APPROVED', 'PUBLISHED', 'ARCHIVED')`,
        [data.projectId],
      );
      return ins.rows[0];
    });

    res.status(202).json({ job });
  } catch (err) {
    next(err);
  }
});

// Queue a Hybrid / AI Video Studio Scene Assembly FFmpeg job
jobsRouter.post('/assemble', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const data = CreateAssembleJobSchema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const projCheck = await query('SELECT id FROM projects WHERE id = $1 AND workspace_id = $2', [
      data.projectId,
      wsId,
    ]);
    if (!projCheck.rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Project not found');
    }

    const scenesRes = await query<{
      id: string;
      asset_id: string | null;
      duration_sec: number;
      title: string;
    }>(
      `SELECT id, asset_id, duration_sec, title
       FROM scenes
       WHERE project_id = $1 AND workspace_id = $2
       ORDER BY sort_order ASC, created_at ASC`,
      [data.projectId, wsId],
    );

    const selectedScenes =
      data.sceneIds && data.sceneIds.length > 0
        ? scenesRes.rows.filter((s) => data.sceneIds!.includes(s.id))
        : scenesRes.rows;

    if (selectedScenes.length === 0) {
      throw new HttpError(400, 'NO_SCENES', 'Project has no scenes to assemble');
    }

    const missingAssets = selectedScenes.filter((s) => !s.asset_id);
    if (missingAssets.length > 0) {
      throw new HttpError(
        400,
        'SCENES_MISSING_ASSETS',
        `Attach visual media to all scenes before assembly (missing on: ${missingAssets
          .map((m) => m.title)
          .join(', ')})`,
      );
    }

    const job = await withTransaction(async (client) => {
      const ins = await client.query(
        `INSERT INTO processing_jobs (workspace_id, project_id, requested_by_id, job_type, params, status, progress)
         VALUES ($1, $2, $3, 'ASSEMBLE_SCENES', $4, 'QUEUED', 0)
         RETURNING *`,
        [
          wsId,
          data.projectId,
          req.user!.id,
          JSON.stringify({ ...data, sceneIds: selectedScenes.map((s) => s.id) }),
        ],
      );
      await client.query(
        `UPDATE projects SET status = 'PROCESSING', updated_at = NOW()
         WHERE id = $1 AND status NOT IN ('APPROVED', 'PUBLISHED', 'ARCHIVED')`,
        [data.projectId],
      );
      return ins.rows[0];
    });

    res.status(202).json({ job });
  } catch (err) {
    next(err);
  }
});

// Retry a failed or cancelled job
jobsRouter.post('/:jobId/retry', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const { rows } = await query<{ id: string; status: string; project_id: string }>(
      'SELECT id, status, project_id FROM processing_jobs WHERE id = $1 AND workspace_id = $2',
      [req.params.jobId, wsId],
    );
    const job = rows[0];
    if (!job) {
      throw new HttpError(404, 'NOT_FOUND', 'Processing job not found');
    }
    if (!['FAILED', 'CANCELLED'].includes(job.status)) {
      throw new HttpError(400, 'NOT_RETRYABLE', 'Only FAILED or CANCELLED jobs can be retried');
    }

    const updated = await query(
      `UPDATE processing_jobs
       SET status = 'QUEUED', progress = 0, error_code = NULL, error_message = NULL,
           started_at = NULL, completed_at = NULL, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [job.id],
    );
    await query(`UPDATE projects SET status = 'PROCESSING', updated_at = NOW() WHERE id = $1`, [
      job.project_id,
    ]);
    res.json({ job: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Cancel a queued job
jobsRouter.post('/:jobId/cancel', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const { rows } = await query(
      `UPDATE processing_jobs
       SET status = 'CANCELLED', completed_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND workspace_id = $2 AND status = 'QUEUED'
       RETURNING *`,
      [req.params.jobId, wsId],
    );
    if (!rows[0]) {
      throw new HttpError(400, 'CANNOT_CANCEL', 'Job not found or already started/finished');
    }
    res.json({ job: rows[0] });
  } catch (err) {
    next(err);
  }
});
