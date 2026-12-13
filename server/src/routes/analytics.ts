import { Router } from 'express';
import { CreateManualAnalyticsSchema } from '@ironframe/shared';
import { query } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth, requireWorkspaceMember);

analyticsRouter.get('/summary', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const brandId = typeof req.query.brandId === 'string' && req.query.brandId ? req.query.brandId : null;

    const [
      totalsRes,
      byCategoryRes,
      byMemberRes,
      jobStatsRes,
      avgCycleRes,
      socialRes,
    ] = await Promise.all([
      query<{
        total_projects: number;
        completed_projects: number;
        pending_reviews: number;
        total_exports: number;
      }>(
        `SELECT
          (SELECT COUNT(*)::int FROM projects p WHERE p.workspace_id = $1 AND p.status != 'ARCHIVED' AND ($2::uuid IS NULL OR p.brand_id = $2::uuid)) AS total_projects,
          (SELECT COUNT(*)::int FROM projects p WHERE p.workspace_id = $1 AND p.status IN ('APPROVED', 'PUBLISHED') AND ($2::uuid IS NULL OR p.brand_id = $2::uuid)) AS completed_projects,
          (SELECT COUNT(*)::int FROM reviews r JOIN projects p ON p.id = r.project_id WHERE r.workspace_id = $1 AND r.decision = 'PENDING' AND ($2::uuid IS NULL OR p.brand_id = $2::uuid)) AS pending_reviews,
          (SELECT COUNT(*)::int FROM video_exports ve JOIN projects p ON p.id = ve.project_id WHERE ve.workspace_id = $1 AND ($2::uuid IS NULL OR p.brand_id = $2::uuid)) AS total_exports`,
        [wsId, brandId],
      ),
      query(
        `SELECT category, COUNT(*)::int AS count
         FROM projects
         WHERE workspace_id = $1 AND status != 'ARCHIVED' AND ($2::uuid IS NULL OR brand_id = $2::uuid)
         GROUP BY category
         ORDER BY count DESC`,
        [wsId, brandId],
      ),
      query(
        `SELECT COALESCE(u.name, 'Unassigned') AS member_name, COUNT(*)::int AS count
         FROM projects p
         LEFT JOIN users u ON u.id = p.assigned_to_id
         WHERE p.workspace_id = $1 AND p.status != 'ARCHIVED' AND ($2::uuid IS NULL OR p.brand_id = $2::uuid)
         GROUP BY u.name
         ORDER BY count DESC`,
        [wsId, brandId],
      ),
      query(
        `SELECT status, COUNT(*)::int AS count
         FROM processing_jobs
         WHERE workspace_id = $1
         GROUP BY status`,
        [wsId],
      ),
      query<{ avg_hours: number | null }>(
        `SELECT ROUND(AVG(EXTRACT(EPOCH FROM (ve.created_at - p.created_at)) / 3600.0)::numeric, 1)::float AS avg_hours
         FROM video_exports ve
         JOIN projects p ON p.id = ve.project_id
         WHERE ve.workspace_id = $1 AND ($2::uuid IS NULL OR p.brand_id = $2::uuid)`,
        [wsId, brandId],
      ),
      query(
        `SELECT ar.*, b.name AS brand_name, p.title AS project_title, u.name AS recorded_by_name
         FROM analytics_records ar
         LEFT JOIN brands b ON b.id = ar.brand_id
         LEFT JOIN projects p ON p.id = ar.project_id
         LEFT JOIN users u ON u.id = ar.recorded_by_id
         WHERE ar.workspace_id = $1 AND ($2::uuid IS NULL OR ar.brand_id = $2::uuid)
         ORDER BY ar.created_at DESC
         LIMIT 50`,
        [wsId, brandId],
      ),
    ]);

    const socialTotals = socialRes.rows.reduce(
      (acc, row) => {
        acc.views += Number(row.views || 0);
        acc.reach += Number(row.reach || 0);
        acc.likes += Number(row.likes || 0);
        acc.comments += Number(row.comments || 0);
        acc.shares += Number(row.shares || 0);
        acc.followerDelta += Number(row.follower_delta || 0);
        return acc;
      },
      { views: 0, reach: 0, likes: 0, comments: 0, shares: 0, followerDelta: 0 },
    );

    const engagementRatePct =
      socialTotals.views > 0
        ? Number(
            (
              ((socialTotals.likes + socialTotals.comments + socialTotals.shares) /
                socialTotals.views) *
              100
            ).toFixed(2),
          )
        : 0;

    res.json({
      production: {
        ...totalsRes.rows[0],
        avgProductionHours: avgCycleRes.rows[0]?.avg_hours ?? null,
        byCategory: byCategoryRes.rows,
        byMember: byMemberRes.rows,
        jobStats: jobStatsRes.rows,
      },
      social: {
        apiConnected: false,
        apiNotice:
          'No social platform analytics API is connected. Records below are manually entered by your team and explicitly tagged as MANUAL.',
        totals: { ...socialTotals, engagementRatePct },
        records: socialRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

analyticsRouter.post('/manual', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const data = CreateManualAnalyticsSchema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const { rows } = await query(
      `INSERT INTO analytics_records (
        workspace_id, brand_id, project_id, platform, source_type, period_label,
        views, reach, likes, comments, shares, avg_retention_pct, follower_delta,
        notes, recorded_by_id
      ) VALUES ($1,$2,$3,$4,'MANUAL',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING *`,
      [
        wsId,
        data.brandId ?? null,
        data.projectId ?? null,
        data.platform,
        data.periodLabel,
        data.views,
        data.reach,
        data.likes,
        data.comments,
        data.shares,
        data.avgRetentionPct,
        data.followerDelta,
        data.notes,
        req.user!.id,
      ],
    );

    res.status(201).json({ record: rows[0] });
  } catch (err) {
    next(err);
  }
});
