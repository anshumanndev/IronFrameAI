import { Router } from 'express';
import { z } from 'zod';
import { CreateTrendSchema, TREND_STATUSES } from '@ironframe/shared';
import { query, withTransaction } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { HttpError } from '../middleware/errorHandler.js';

export const trendsRouter = Router();

trendsRouter.use(requireAuth, requireWorkspaceMember);

trendsRouter.get('/', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = ['t.workspace_id = $1'];
    const params: unknown[] = [wsId];

    if (status && status !== 'ALL') {
      params.push(status);
      conditions.push(`t.status = $${params.length}`);
    }
    if (category && category !== 'ALL') {
      params.push(category);
      conditions.push(`t.category = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      conditions.push(
        `(t.topic ILIKE $${params.length} OR t.description ILIKE $${params.length} OR t.source_platform ILIKE $${params.length})`,
      );
    }

    const { rows } = await query(
      `SELECT t.*, u.name AS created_by_name
       FROM trends t
       LEFT JOIN users u ON u.id = t.created_by_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY t.discovered_at DESC, t.created_at DESC`,
      params,
    );
    res.json({ trends: rows });
  } catch (err) {
    next(err);
  }
});

trendsRouter.post('/', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const data = CreateTrendSchema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const { rows } = await query(
      `INSERT INTO trends (
        workspace_id, topic, description, source_platform, reference_url,
        category, relevance_score, status, discovered_at, created_by_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *`,
      [
        wsId,
        data.topic,
        data.description,
        data.sourcePlatform,
        data.referenceUrl,
        data.category,
        data.relevanceScore,
        data.status,
        data.discoveredAt || new Date().toISOString(),
        req.user!.id,
      ],
    );
    res.status(201).json({ trend: rows[0] });
  } catch (err) {
    next(err);
  }
});

trendsRouter.patch('/:trendId', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const schema = CreateTrendSchema.partial().extend({
      status: z.enum(TREND_STATUSES).optional(),
    });
    const data = schema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const existing = await query('SELECT * FROM trends WHERE id = $1 AND workspace_id = $2', [
      req.params.trendId,
      wsId,
    ]);
    const cur = existing.rows[0];
    if (!cur) {
      throw new HttpError(404, 'NOT_FOUND', 'Trend not found');
    }

    const { rows } = await query(
      `UPDATE trends SET
        topic = $1,
        description = $2,
        source_platform = $3,
        reference_url = $4,
        category = $5,
        relevance_score = $6,
        status = $7,
        updated_at = NOW()
      WHERE id = $8 AND workspace_id = $9
      RETURNING *`,
      [
        data.topic ?? cur.topic,
        data.description ?? cur.description,
        data.sourcePlatform ?? cur.source_platform,
        data.referenceUrl ?? cur.reference_url,
        data.category ?? cur.category,
        data.relevanceScore ?? cur.relevance_score,
        data.status ?? cur.status,
        req.params.trendId,
        wsId,
      ],
    );
    res.json({ trend: rows[0] });
  } catch (err) {
    next(err);
  }
});

// Convert saved trend into a real Project
trendsRouter.post('/:trendId/convert', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const schema = z.object({
      brandId: z.string().uuid().optional().nullable(),
      language: z.enum(['ENGLISH', 'HINDI', 'HINGLISH']).default('ENGLISH'),
      targetPlatform: z
        .enum(['INSTAGRAM_REELS', 'YOUTUBE_SHORTS', 'TIKTOK', 'MULTI_PLATFORM'])
        .default('INSTAGRAM_REELS'),
      productionMode: z.enum(['HYBRID', 'CLIPPING', 'AI_FACELESS']).default('HYBRID'),
    });
    const opts = schema.parse(req.body || {});
    const wsId = req.workspace!.workspaceId;

    const trendRes = await query('SELECT * FROM trends WHERE id = $1 AND workspace_id = $2', [
      req.params.trendId,
      wsId,
    ]);
    const trend = trendRes.rows[0];
    if (!trend) {
      throw new HttpError(404, 'NOT_FOUND', 'Trend not found');
    }

    const project = await withTransaction(async (client) => {
      const description = [
        trend.description,
        trend.reference_url ? `Reference: ${trend.reference_url}` : '',
        `Source platform: ${trend.source_platform}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const projIns = await client.query(
        `INSERT INTO projects (
          workspace_id, brand_id, title, description, category, language,
          target_platform, target_duration_sec, production_mode, aspect_ratio,
          status, created_by_id, assigned_to_id, source_trend_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,45,$8,'9:16','RESEARCH',$9,$9,$10)
        RETURNING *`,
        [
          wsId,
          opts.brandId ?? trend.brand_id ?? null,
          trend.topic,
          description,
          trend.category,
          opts.language,
          opts.targetPlatform,
          opts.productionMode,
          req.user!.id,
          trend.id,
        ],
      );

      await client.query(
        `UPDATE trends SET status = 'READY_FOR_PRODUCTION', updated_at = NOW() WHERE id = $1`,
        [trend.id],
      );

      return projIns.rows[0];
    });

    res.status(201).json({ project });
  } catch (err) {
    next(err);
  }
});

trendsRouter.delete('/:trendId', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const del = await query('DELETE FROM trends WHERE id = $1 AND workspace_id = $2 RETURNING id', [
      req.params.trendId,
      wsId,
    ]);
    if (!del.rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Trend not found');
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
