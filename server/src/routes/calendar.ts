import { Router } from 'express';
import { CreateCalendarSchema } from '@ironframe/shared';
import { query } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { HttpError } from '../middleware/errorHandler.js';

export const calendarRouter = Router();

calendarRouter.use(requireAuth, requireWorkspaceMember);

calendarRouter.get('/', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const brandId = typeof req.query.brandId === 'string' ? req.query.brandId : '';
    const platform = typeof req.query.platform === 'string' ? req.query.platform : '';

    const conditions = ['ce.workspace_id = $1'];
    const params: unknown[] = [wsId];

    if (brandId) {
      params.push(brandId);
      conditions.push(`ce.brand_id = $${params.length}`);
    }
    if (platform && platform !== 'ALL') {
      params.push(platform);
      conditions.push(`ce.platform = $${params.length}`);
    }

    const { rows } = await query(
      `SELECT ce.*,
              b.name AS brand_name,
              p.title AS project_title,
              u.name AS assigned_to_name
       FROM calendar_entries ce
       LEFT JOIN brands b ON b.id = ce.brand_id
       LEFT JOIN projects p ON p.id = ce.project_id
       LEFT JOIN users u ON u.id = ce.assigned_to_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY ce.planned_date ASC, ce.created_at ASC`,
      params,
    );
    res.json({ entries: rows });
  } catch (err) {
    next(err);
  }
});

calendarRouter.post('/', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const data = CreateCalendarSchema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const { rows } = await query(
      `INSERT INTO calendar_entries (
        workspace_id, brand_id, project_id, title, platform, planned_date,
        assigned_to_id, status, caption, hashtags, created_by_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      RETURNING *`,
      [
        wsId,
        data.brandId ?? null,
        data.projectId ?? null,
        data.title,
        data.platform,
        data.plannedDate,
        data.assignedToId ?? req.user!.id,
        data.status,
        data.caption,
        data.hashtags,
        req.user!.id,
      ],
    );
    res.status(201).json({ entry: rows[0] });
  } catch (err) {
    next(err);
  }
});

calendarRouter.patch('/:entryId', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const data = CreateCalendarSchema.partial().parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const existing = await query(
      'SELECT * FROM calendar_entries WHERE id = $1 AND workspace_id = $2',
      [req.params.entryId, wsId],
    );
    const cur = existing.rows[0];
    if (!cur) {
      throw new HttpError(404, 'NOT_FOUND', 'Calendar entry not found');
    }

    const { rows } = await query(
      `UPDATE calendar_entries SET
        brand_id = $1,
        project_id = $2,
        title = $3,
        platform = $4,
        planned_date = $5,
        assigned_to_id = $6,
        status = $7,
        caption = $8,
        hashtags = $9,
        updated_at = NOW()
      WHERE id = $10 AND workspace_id = $11
      RETURNING *`,
      [
        data.brandId !== undefined ? data.brandId : cur.brand_id,
        data.projectId !== undefined ? data.projectId : cur.project_id,
        data.title ?? cur.title,
        data.platform ?? cur.platform,
        data.plannedDate ?? cur.planned_date,
        data.assignedToId !== undefined ? data.assignedToId : cur.assigned_to_id,
        data.status ?? cur.status,
        data.caption ?? cur.caption,
        data.hashtags ?? cur.hashtags,
        req.params.entryId,
        wsId,
      ],
    );
    res.json({ entry: rows[0] });
  } catch (err) {
    next(err);
  }
});

calendarRouter.delete('/:entryId', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const del = await query(
      'DELETE FROM calendar_entries WHERE id = $1 AND workspace_id = $2 RETURNING id',
      [req.params.entryId, wsId],
    );
    if (!del.rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Calendar entry not found');
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
