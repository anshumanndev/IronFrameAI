import { Router } from 'express';
import { z } from 'zod';
import {
  ALLOWED_PROJECT_TRANSITIONS,
  CreateProjectSchema,
  PIPELINE_STAGES,
  ProjectStatus,
  UpdateProjectSchema,
} from '@ironframe/shared';
import { query, withTransaction } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { HttpError, logAudit } from '../middleware/errorHandler.js';

export const projectsRouter = Router();

projectsRouter.use(requireAuth, requireWorkspaceMember);

// Dashboard overview stats (strictly from real DB rows)
projectsRouter.get('/dashboard/summary', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const brandId = typeof req.query.brandId === 'string' && req.query.brandId ? req.query.brandId : null;

    const statusCountsRes = await query<{ status: ProjectStatus; cnt: number }>(
      `SELECT status, COUNT(*)::int AS cnt
       FROM projects
       WHERE workspace_id = $1 AND ($2::uuid IS NULL OR brand_id = $2::uuid)
       GROUP BY status`,
      [wsId, brandId],
    );

    const statusMap: Record<string, number> = {};
    let totalProjects = 0;
    for (const row of statusCountsRes.rows) {
      statusMap[row.status] = row.cnt;
      if (row.status !== 'ARCHIVED') {
        totalProjects += row.cnt;
      }
    }

    const exportsCountRes = await query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt
       FROM video_exports ve
       JOIN projects p ON p.id = ve.project_id
       WHERE ve.workspace_id = $1 AND ($2::uuid IS NULL OR p.brand_id = $2::uuid)`,
      [wsId, brandId],
    );

    const recentProjectsRes = await query(
      `SELECT p.*, b.name AS brand_name, u.name AS assigned_to_name, cu.name AS created_by_name
       FROM projects p
       LEFT JOIN brands b ON b.id = p.brand_id
       LEFT JOIN users u ON u.id = p.assigned_to_id
       LEFT JOIN users cu ON cu.id = p.created_by_id
       WHERE p.workspace_id = $1 AND p.status != 'ARCHIVED' AND ($2::uuid IS NULL OR p.brand_id = $2::uuid)
       ORDER BY p.updated_at DESC
       LIMIT 8`,
      [wsId, brandId],
    );

    const recentJobsRes = await query(
      `SELECT pj.*, p.title AS project_title
       FROM processing_jobs pj
       JOIN projects p ON p.id = pj.project_id
       WHERE pj.workspace_id = $1 AND ($2::uuid IS NULL OR p.brand_id = $2::uuid)
       ORDER BY pj.created_at DESC
       LIMIT 6`,
      [wsId, brandId],
    );

    const pendingReviewsRes = await query(
      `SELECT r.*, p.title AS project_title, u.name AS submitted_by_name
       FROM reviews r
       JOIN projects p ON p.id = r.project_id
       JOIN users u ON u.id = r.submitted_by_id
       WHERE r.workspace_id = $1 AND r.decision = 'PENDING' AND ($2::uuid IS NULL OR p.brand_id = $2::uuid)
       ORDER BY r.created_at DESC
       LIMIT 6`,
      [wsId, brandId],
    );

    const pipeline = PIPELINE_STAGES.map((stage) => ({
      stage: stage.key,
      label: stage.label,
      count: statusMap[stage.key] || 0,
    }));

    res.json({
      metrics: {
        totalProjects,
        inProduction:
          (statusMap.IN_PRODUCTION || 0) + (statusMap.EDITING || 0) + (statusMap.DRAFT || 0),
        processing: statusMap.PROCESSING || 0,
        awaitingReview: statusMap.AWAITING_REVIEW || 0,
        approved: statusMap.APPROVED || 0,
        published: statusMap.PUBLISHED || 0,
        drafts: statusMap.DRAFT || 0,
        completedExports: exportsCountRes.rows[0]?.cnt || 0,
      },
      pipeline,
      recentProjects: recentProjectsRes.rows,
      recentJobs: recentJobsRes.rows,
      pendingReviews: pendingReviewsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

// List projects with search & filters
projectsRouter.get('/', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const brandId = typeof req.query.brandId === 'string' ? req.query.brandId : '';
    const category = typeof req.query.category === 'string' ? req.query.category : '';

    const conditions = ['p.workspace_id = $1'];
    const params: unknown[] = [wsId];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(p.title ILIKE $${params.length} OR p.description ILIKE $${params.length})`);
    }
    if (status && status !== 'ALL') {
      params.push(status);
      conditions.push(`p.status = $${params.length}`);
    } else {
      conditions.push(`p.status != 'ARCHIVED'`);
    }
    if (brandId) {
      params.push(brandId);
      conditions.push(`p.brand_id = $${params.length}`);
    }
    if (category) {
      params.push(category);
      conditions.push(`p.category = $${params.length}`);
    }

    const { rows } = await query(
      `SELECT p.*,
              b.name AS brand_name,
              u.name AS assigned_to_name,
              cu.name AS created_by_name,
              (SELECT COUNT(*)::int FROM scenes s WHERE s.project_id = p.id) AS scene_count,
              (SELECT COUNT(*)::int FROM video_exports ve WHERE ve.project_id = p.id) AS export_count
       FROM projects p
       LEFT JOIN brands b ON b.id = p.brand_id
       LEFT JOIN users u ON u.id = p.assigned_to_id
       LEFT JOIN users cu ON cu.id = p.created_by_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY p.updated_at DESC`,
      params,
    );

    res.json({ projects: rows });
  } catch (err) {
    next(err);
  }
});

// Create project (ADMIN or EDITOR)
projectsRouter.post('/', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const data = CreateProjectSchema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    if (data.brandId) {
      const brandCheck = await query('SELECT id FROM brands WHERE id = $1 AND workspace_id = $2', [
        data.brandId,
        wsId,
      ]);
      if (!brandCheck.rows[0]) {
        throw new HttpError(400, 'INVALID_BRAND', 'Brand does not belong to this workspace');
      }
    }

    const { rows } = await query(
      `INSERT INTO projects (
        workspace_id, brand_id, title, description, category, language,
        target_platform, target_duration_sec, production_mode, aspect_ratio,
        status, created_by_id, assigned_to_id, source_trend_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'DRAFT', $11, $12, $13)
      RETURNING *`,
      [
        wsId,
        data.brandId ?? null,
        data.title,
        data.description,
        data.category,
        data.language,
        data.targetPlatform,
        data.targetDurationSec,
        data.productionMode,
        data.aspectRatio,
        req.user!.id,
        data.assignedToId ?? req.user!.id,
        data.sourceTrendId ?? null,
      ],
    );

    await logAudit({
      workspaceId: wsId,
      actorId: req.user!.id,
      action: 'PROJECT_CREATED',
      targetType: 'project',
      targetId: rows[0].id,
      metadata: { title: data.title, mode: data.productionMode },
    });

    res.status(201).json({ project: rows[0] });
  } catch (err) {
    next(err);
  }
});

// Get single project with full script, scenes, assets, jobs, exports, reviews
projectsRouter.get('/:projectId', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const { projectId } = req.params;

    const projRes = await query(
      `SELECT p.*, b.name AS brand_name, u.name AS assigned_to_name, cu.name AS created_by_name
       FROM projects p
       LEFT JOIN brands b ON b.id = p.brand_id
       LEFT JOIN users u ON u.id = p.assigned_to_id
       LEFT JOIN users cu ON cu.id = p.created_by_id
       WHERE p.id = $1 AND p.workspace_id = $2`,
      [projectId, wsId],
    );
    const project = projRes.rows[0];
    if (!project) {
      throw new HttpError(404, 'NOT_FOUND', 'Project not found');
    }

    const [scriptsRes, scenesRes, assetsRes, jobsRes, exportsRes, reviewsRes] = await Promise.all([
      query(
        `SELECT s.*, u.name AS created_by_name
         FROM scripts s
         LEFT JOIN users u ON u.id = s.created_by_id
         WHERE s.project_id = $1 AND s.workspace_id = $2
         ORDER BY s.version DESC`,
        [projectId, wsId],
      ),
      query(
        `SELECT sc.*, ma.name AS asset_name, ma.asset_type AS asset_type, ma.mime_type AS asset_mime,
                aa.name AS audio_asset_name
         FROM scenes sc
         LEFT JOIN media_assets ma ON ma.id = sc.asset_id
         LEFT JOIN media_assets aa ON aa.id = sc.audio_asset_id
         WHERE sc.project_id = $1 AND sc.workspace_id = $2
         ORDER BY sc.sort_order ASC, sc.created_at ASC`,
        [projectId, wsId],
      ),
      query(
        `SELECT ma.*, pa.usage_role
         FROM project_assets pa
         JOIN media_assets ma ON ma.id = pa.asset_id
         WHERE pa.project_id = $1 AND ma.workspace_id = $2
         ORDER BY pa.created_at DESC`,
        [projectId, wsId],
      ),
      query(
        `SELECT * FROM processing_jobs
         WHERE project_id = $1 AND workspace_id = $2
         ORDER BY created_at DESC`,
        [projectId, wsId],
      ),
      query(
        `SELECT ve.*, ma.name AS asset_name, ma.mime_type, u.name AS created_by_name
         FROM video_exports ve
         JOIN media_assets ma ON ma.id = ve.asset_id
         LEFT JOIN users u ON u.id = ve.created_by_id
         WHERE ve.project_id = $1 AND ve.workspace_id = $2
         ORDER BY ve.version DESC`,
        [projectId, wsId],
      ),
      query(
        `SELECT r.*, su.name AS submitted_by_name, ru.name AS reviewer_name
         FROM reviews r
         LEFT JOIN users su ON su.id = r.submitted_by_id
         LEFT JOIN users ru ON ru.id = r.reviewer_id
         WHERE r.project_id = $1 AND r.workspace_id = $2
         ORDER BY r.created_at DESC`,
        [projectId, wsId],
      ),
    ]);

    res.json({
      project,
      currentScript: scriptsRes.rows[0] || null,
      scriptVersions: scriptsRes.rows,
      scenes: scenesRes.rows,
      assets: assetsRes.rows,
      jobs: jobsRes.rows,
      exports: exportsRes.rows,
      reviews: reviewsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

// Update project & validated status transitions
projectsRouter.patch('/:projectId', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const data = UpdateProjectSchema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const existing = await query<{
      id: string;
      status: ProjectStatus;
      brand_id: string | null;
      title: string;
      description: string;
      category: string;
      language: string;
      target_platform: string;
      target_duration_sec: number;
      production_mode: string;
      aspect_ratio: string;
      editing_notes: string;
      assigned_to_id: string | null;
    }>('SELECT * FROM projects WHERE id = $1 AND workspace_id = $2', [req.params.projectId, wsId]);
    const cur = existing.rows[0];
    if (!cur) {
      throw new HttpError(404, 'NOT_FOUND', 'Project not found');
    }

    if (data.status && data.status !== cur.status) {
      const allowed = ALLOWED_PROJECT_TRANSITIONS[cur.status] || [];
      if (!allowed.includes(data.status)) {
        throw new HttpError(
          400,
          'INVALID_STATUS_TRANSITION',
          `Cannot transition project from ${cur.status} to ${data.status}`,
        );
      }
      // Reviewer-only statuses cannot be forced directly by Editors unless ADMIN
      if (
        (data.status === 'APPROVED' || data.status === 'CHANGES_REQUESTED') &&
        req.workspace!.role !== 'ADMIN'
      ) {
        throw new HttpError(
          403,
          'REVIEWER_REQUIRED',
          'Only a Reviewer or Administrator can approve or request changes via the Review workflow',
        );
      }
    }

    const { rows } = await query(
      `UPDATE projects SET
        brand_id = $1,
        title = $2,
        description = $3,
        category = $4,
        language = $5,
        target_platform = $6,
        target_duration_sec = $7,
        production_mode = $8,
        aspect_ratio = $9,
        status = $10,
        editing_notes = $11,
        assigned_to_id = $12,
        updated_at = NOW()
      WHERE id = $13 AND workspace_id = $14
      RETURNING *`,
      [
        data.brandId !== undefined ? data.brandId : cur.brand_id,
        data.title ?? cur.title,
        data.description ?? cur.description,
        data.category ?? cur.category,
        data.language ?? cur.language,
        data.targetPlatform ?? cur.target_platform,
        data.targetDurationSec ?? cur.target_duration_sec,
        data.productionMode ?? cur.production_mode,
        data.aspectRatio ?? cur.aspect_ratio,
        data.status ?? cur.status,
        data.editingNotes ?? cur.editing_notes,
        data.assignedToId !== undefined ? data.assignedToId : cur.assigned_to_id,
        req.params.projectId,
        wsId,
      ],
    );

    res.json({ project: rows[0] });
  } catch (err) {
    next(err);
  }
});

// Duplicate project (clones metadata, latest script, and scenes)
projectsRouter.post(
  '/:projectId/duplicate',
  requireRole(['ADMIN', 'EDITOR']),
  async (req, res, next) => {
    try {
      const wsId = req.workspace!.workspaceId;
      const origRes = await query('SELECT * FROM projects WHERE id = $1 AND workspace_id = $2', [
        req.params.projectId,
        wsId,
      ]);
      const orig = origRes.rows[0];
      if (!orig) {
        throw new HttpError(404, 'NOT_FOUND', 'Project not found');
      }

      const duplicated = await withTransaction(async (client) => {
        const newProjRes = await client.query(
          `INSERT INTO projects (
            workspace_id, brand_id, title, description, category, language,
            target_platform, target_duration_sec, production_mode, aspect_ratio,
            status, editing_notes, created_by_id, assigned_to_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'DRAFT', $11, $12, $12)
          RETURNING *`,
          [
            wsId,
            orig.brand_id,
            `${orig.title} (Copy)`,
            orig.description,
            orig.category,
            orig.language,
            orig.target_platform,
            orig.target_duration_sec,
            orig.production_mode,
            orig.aspect_ratio,
            orig.editing_notes,
            req.user!.id,
          ],
        );
        const newProj = newProjRes.rows[0];

        const scriptRes = await client.query(
          'SELECT * FROM scripts WHERE project_id = $1 AND is_current = TRUE LIMIT 1',
          [orig.id],
        );
        if (scriptRes.rows[0]) {
          const sc = scriptRes.rows[0];
          await client.query(
            `INSERT INTO scripts (
              workspace_id, project_id, version, topic, style, language,
              target_duration_sec, tone, audience, narration_speed, hooks,
              intro_line, main_narration, visual_direction, sfx_notes,
              closing_statement, cta, suggested_title, caption, hashtags, created_by_id
            ) VALUES ($1,$2,1,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
            [
              wsId,
              newProj.id,
              sc.topic,
              sc.style,
              sc.language,
              sc.target_duration_sec,
              sc.tone,
              sc.audience,
              sc.narration_speed,
              JSON.stringify(sc.hooks),
              sc.intro_line,
              sc.main_narration,
              sc.visual_direction,
              sc.sfx_notes,
              sc.closing_statement,
              sc.cta,
              sc.suggested_title,
              sc.caption,
              sc.hashtags,
              req.user!.id,
            ],
          );
        }

        const scenesRes = await client.query(
          'SELECT * FROM scenes WHERE project_id = $1 ORDER BY sort_order ASC',
          [orig.id],
        );
        for (const s of scenesRes.rows) {
          await client.query(
            `INSERT INTO scenes (
              workspace_id, project_id, sort_order, title, visual_description,
              narration_text, duration_sec, transition, background_sound, asset_id, audio_asset_id, status
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
            [
              wsId,
              newProj.id,
              s.sort_order,
              s.title,
              s.visual_description,
              s.narration_text,
              s.duration_sec,
              s.transition,
              s.background_sound,
              s.asset_id,
              s.audio_asset_id,
              s.status,
            ],
          );
        }
        return newProj;
      });

      res.status(201).json({ project: duplicated });
    } catch (err) {
      next(err);
    }
  },
);

// Delete project (ADMIN only; Editors can archive via PATCH)
projectsRouter.delete('/:projectId', requireRole(['ADMIN']), async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const del = await query(
      'DELETE FROM projects WHERE id = $1 AND workspace_id = $2 RETURNING id, title',
      [req.params.projectId, wsId],
    );
    if (!del.rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Project not found');
    }
    await logAudit({
      workspaceId: wsId,
      actorId: req.user!.id,
      action: 'PROJECT_DELETED',
      targetType: 'project',
      targetId: req.params.projectId,
      metadata: { title: del.rows[0].title },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Attach an existing media asset to project
projectsRouter.post('/:projectId/assets', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const schema = z.object({
      assetId: z.string().uuid(),
      usageRole: z.string().max(40).default('SOURCE'),
    });
    const { assetId, usageRole } = schema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const check = await query(
      `SELECT
        (SELECT id FROM projects WHERE id = $1 AND workspace_id = $3) AS proj_id,
        (SELECT id FROM media_assets WHERE id = $2 AND workspace_id = $3) AS asset_id`,
      [req.params.projectId, assetId, wsId],
    );
    if (!check.rows[0]?.proj_id || !check.rows[0]?.asset_id) {
      throw new HttpError(404, 'NOT_FOUND', 'Project or asset not found in workspace');
    }

    await query(
      `INSERT INTO project_assets (project_id, asset_id, usage_role)
       VALUES ($1, $2, $3)
       ON CONFLICT (project_id, asset_id, usage_role) DO NOTHING`,
      [req.params.projectId, assetId, usageRole],
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});
