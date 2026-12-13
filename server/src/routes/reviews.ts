import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { HttpError, logAudit } from '../middleware/errorHandler.js';

export const reviewsRouter = Router();

reviewsRouter.use(requireAuth, requireWorkspaceMember);

// List reviews in workspace
reviewsRouter.get('/', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const decision = typeof req.query.decision === 'string' ? req.query.decision : '';

    const { rows } = await query(
      `SELECT r.*,
              p.title AS project_title, p.category, p.language, p.status AS project_status,
              su.name AS submitted_by_name,
              ru.name AS reviewer_name,
              ve.asset_id AS export_asset_id, ve.version AS export_version
       FROM reviews r
       JOIN projects p ON p.id = r.project_id
       JOIN users su ON su.id = r.submitted_by_id
       LEFT JOIN users ru ON ru.id = r.reviewer_id
       LEFT JOIN video_exports ve ON ve.id = r.export_id
       WHERE r.workspace_id = $1 AND ($2 = '' OR r.decision = $2)
       ORDER BY r.created_at DESC`,
      [wsId, decision],
    );
    res.json({ reviews: rows });
  } catch (err) {
    next(err);
  }
});

// Get review detail + comments
reviewsRouter.get('/:reviewId', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const revRes = await query(
      `SELECT r.*,
              p.title AS project_title, p.category, p.language, p.status AS project_status,
              su.name AS submitted_by_name,
              ru.name AS reviewer_name,
              ve.asset_id AS export_asset_id, ve.version AS export_version, ve.aspect_ratio
       FROM reviews r
       JOIN projects p ON p.id = r.project_id
       JOIN users su ON su.id = r.submitted_by_id
       LEFT JOIN users ru ON ru.id = r.reviewer_id
       LEFT JOIN video_exports ve ON ve.id = r.export_id
       WHERE r.id = $1 AND r.workspace_id = $2`,
      [req.params.reviewId, wsId],
    );
    if (!revRes.rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Review not found');
    }

    const commentsRes = await query(
      `SELECT rc.*, u.name AS author_name, u.email AS author_email
       FROM review_comments rc
       JOIN users u ON u.id = rc.author_id
       WHERE rc.review_id = $1
       ORDER BY rc.created_at ASC`,
      [req.params.reviewId],
    );

    res.json({ review: revRes.rows[0], comments: commentsRes.rows });
  } catch (err) {
    next(err);
  }
});

// Submit project/export for review (ADMIN or EDITOR)
reviewsRouter.post(
  '/submit',
  requireRole(['ADMIN', 'EDITOR']),
  async (req, res, next) => {
    try {
      const schema = z.object({
        projectId: z.string().uuid(),
        exportId: z.string().uuid().optional().nullable(),
        reviewerId: z.string().uuid().optional().nullable(),
        summary: z.string().max(2000).optional().default(''),
      });
      const data = schema.parse(req.body);
      const wsId = req.workspace!.workspaceId;

      const projRes = await query<{ id: string; title: string }>(
        'SELECT id, title FROM projects WHERE id = $1 AND workspace_id = $2',
        [data.projectId, wsId],
      );
      if (!projRes.rows[0]) {
        throw new HttpError(404, 'NOT_FOUND', 'Project not found');
      }

      const review = await withTransaction(async (client) => {
        const ins = await client.query(
          `INSERT INTO reviews (workspace_id, project_id, export_id, submitted_by_id, reviewer_id, decision, summary)
           VALUES ($1, $2, $3, $4, $5, 'PENDING', $6)
           RETURNING *`,
          [
            wsId,
            data.projectId,
            data.exportId ?? null,
            req.user!.id,
            data.reviewerId ?? null,
            data.summary,
          ],
        );

        await client.query(
          `UPDATE projects SET status = 'AWAITING_REVIEW', updated_at = NOW() WHERE id = $1`,
          [data.projectId],
        );

        if (data.reviewerId) {
          await client.query(
            `INSERT INTO notifications (workspace_id, user_id, title, message, link)
             VALUES ($1, $2, $3, $4, $5)`,
            [
              wsId,
              data.reviewerId,
              'Review requested',
              `${req.user!.name} submitted "${projRes.rows[0].title}" for review.`,
              `/projects/${data.projectId}?tab=reviews`,
            ],
          );
        }

        return ins.rows[0];
      });

      res.status(201).json({ review });
    } catch (err) {
      next(err);
    }
  },
);

// Approve or Request Changes (ADMIN or REVIEWER ONLY — Editors cannot self-approve!)
reviewsRouter.post(
  '/:reviewId/decide',
  requireRole(['ADMIN', 'REVIEWER']),
  async (req, res, next) => {
    try {
      const schema = z.object({
        decision: z.enum(['APPROVED', 'CHANGES_REQUESTED']),
        comment: z.string().trim().max(2000).optional().default(''),
      });
      const data = schema.parse(req.body);
      const wsId = req.workspace!.workspaceId;

      const revRes = await query<{
        id: string;
        project_id: string;
        submitted_by_id: string;
        decision: string;
      }>('SELECT id, project_id, submitted_by_id, decision FROM reviews WHERE id = $1 AND workspace_id = $2', [
        req.params.reviewId,
        wsId,
      ]);
      const rev = revRes.rows[0];
      if (!rev) {
        throw new HttpError(404, 'NOT_FOUND', 'Review not found');
      }

      const updated = await withTransaction(async (client) => {
        const up = await client.query(
          `UPDATE reviews
           SET decision = $1, reviewer_id = $2, decided_at = NOW(), updated_at = NOW()
           WHERE id = $3
           RETURNING *`,
          [data.decision, req.user!.id, rev.id],
        );

        if (data.comment) {
          await client.query(
            `INSERT INTO review_comments (review_id, author_id, body) VALUES ($1, $2, $3)`,
            [rev.id, req.user!.id, data.comment],
          );
        }

        const nextProjectStatus =
          data.decision === 'APPROVED' ? 'APPROVED' : 'CHANGES_REQUESTED';
        await client.query(
          `UPDATE projects SET status = $1, updated_at = NOW() WHERE id = $2`,
          [nextProjectStatus, rev.project_id],
        );

        await client.query(
          `INSERT INTO notifications (workspace_id, user_id, title, message, link)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            wsId,
            rev.submitted_by_id,
            data.decision === 'APPROVED' ? 'Video approved' : 'Changes requested',
            `${req.user!.name} marked the review as ${data.decision.replace('_', ' ').toLowerCase()}.`,
            `/projects/${rev.project_id}?tab=reviews`,
          ],
        );

        return up.rows[0];
      });

      await logAudit({
        workspaceId: wsId,
        actorId: req.user!.id,
        action: `REVIEW_${data.decision}`,
        targetType: 'review',
        targetId: rev.id,
        metadata: { projectId: rev.project_id },
      });

      res.json({ review: updated });
    } catch (err) {
      next(err);
    }
  },
);

// Add comment to a review
reviewsRouter.post('/:reviewId/comments', async (req, res, next) => {
  try {
    const schema = z.object({
      body: z.string().trim().min(1).max(2000),
      timestampSec: z.number().min(0).optional().nullable(),
    });
    const data = schema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const revRes = await query('SELECT id FROM reviews WHERE id = $1 AND workspace_id = $2', [
      req.params.reviewId,
      wsId,
    ]);
    if (!revRes.rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Review not found');
    }

    const { rows } = await query(
      `INSERT INTO review_comments (review_id, author_id, body, timestamp_sec)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [req.params.reviewId, req.user!.id, data.body, data.timestampSec ?? null],
    );
    res.status(201).json({ comment: { ...rows[0], author_name: req.user!.name } });
  } catch (err) {
    next(err);
  }
});
