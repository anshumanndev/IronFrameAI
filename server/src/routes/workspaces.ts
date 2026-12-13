import { Router } from 'express';
import { z } from 'zod';
import { ASPECT_RATIOS, CONTENT_CATEGORIES, LANGUAGES } from '@ironframe/shared';
import { query, withTransaction } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { HttpError, logAudit } from '../middleware/errorHandler.js';

export const workspacesRouter = Router();

workspacesRouter.use(requireAuth);

// List workspaces current user belongs to
workspacesRouter.get('/', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT w.*, wm.role
       FROM workspace_members wm
       JOIN workspaces w ON w.id = wm.workspace_id
       WHERE wm.user_id = $1
       ORDER BY w.created_at ASC`,
      [req.user!.id],
    );
    res.json({ workspaces: rows });
  } catch (err) {
    next(err);
  }
});

// Create a new workspace (user becomes ADMIN of the new workspace)
workspacesRouter.post('/', async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(80),
      description: z.string().trim().max(500).optional().default(''),
      initialBrandName: z.string().trim().min(2).max(80).optional(),
    });
    const data = schema.parse(req.body);
    const slug = `${data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'ws'}-${Math.random().toString(36).slice(2, 6)}`;

    const ws = await withTransaction(async (client) => {
      const wsRes = await client.query<{ id: string }>(
        `INSERT INTO workspaces (name, slug, description, created_by_id)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [data.name, slug, data.description, req.user!.id],
      );
      const workspace = wsRes.rows[0];

      await client.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role, invited_by_id)
         VALUES ($1, $2, 'ADMIN', $2)`,
        [workspace.id, req.user!.id],
      );

      if (data.initialBrandName) {
        await client.query(
          `INSERT INTO brands (workspace_id, name, watermark_text)
           VALUES ($1, $2, $2)`,
          [workspace.id, data.initialBrandName],
        );
      }

      return workspace;
    });

    await logAudit({
      workspaceId: ws.id,
      actorId: req.user!.id,
      action: 'WORKSPACE_CREATED',
      targetType: 'workspace',
      targetId: ws.id,
      metadata: { name: data.name },
    });

    res.status(201).json({ workspace: { ...ws, role: 'ADMIN' } });
  } catch (err) {
    next(err);
  }
});

// List brands in active workspace
workspacesRouter.get('/brands', requireWorkspaceMember, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT b.*,
              (SELECT COUNT(*)::int FROM projects p WHERE p.brand_id = b.id AND p.status != 'ARCHIVED') AS active_project_count
       FROM brands b
       WHERE b.workspace_id = $1
       ORDER BY b.created_at ASC`,
      [req.workspace!.workspaceId],
    );
    res.json({ brands: rows });
  } catch (err) {
    next(err);
  }
});

// Create brand (ADMIN only)
workspacesRouter.post(
  '/brands',
  requireWorkspaceMember,
  requireRole(['ADMIN']),
  async (req, res, next) => {
    try {
      const schema = z.object({
        name: z.string().trim().min(2).max(80),
        description: z.string().trim().max(500).optional().default(''),
        niche: z.enum(CONTENT_CATEGORIES).default('BOXING_COMBAT'),
        primaryLanguage: z.enum(LANGUAGES).default('ENGLISH'),
        defaultAspectRatio: z.enum(ASPECT_RATIOS).default('9:16'),
        visualGuidelines: z.string().max(2000).optional().default(''),
        watermarkText: z.string().max(60).optional().default('IRONFRAME AI'),
        socialLinks: z.record(z.string()).optional().default({}),
      });
      const data = schema.parse(req.body);

      const { rows } = await query(
        `INSERT INTO brands (
          workspace_id, name, description, niche, primary_language,
          default_aspect_ratio, visual_guidelines, watermark_text, social_links
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING *`,
        [
          req.workspace!.workspaceId,
          data.name,
          data.description,
          data.niche,
          data.primaryLanguage,
          data.defaultAspectRatio,
          data.visualGuidelines,
          data.watermarkText,
          JSON.stringify(data.socialLinks),
        ],
      );

      await logAudit({
        workspaceId: req.workspace!.workspaceId,
        actorId: req.user!.id,
        action: 'BRAND_CREATED',
        targetType: 'brand',
        targetId: rows[0].id,
        metadata: { name: data.name },
      });

      res.status(201).json({ brand: rows[0] });
    } catch (err) {
      next(err);
    }
  },
);

// Update brand (ADMIN only)
workspacesRouter.patch(
  '/brands/:brandId',
  requireWorkspaceMember,
  requireRole(['ADMIN']),
  async (req, res, next) => {
    try {
      const schema = z.object({
        name: z.string().trim().min(2).max(80).optional(),
        description: z.string().trim().max(500).optional(),
        niche: z.enum(CONTENT_CATEGORIES).optional(),
        primaryLanguage: z.enum(LANGUAGES).optional(),
        defaultAspectRatio: z.enum(ASPECT_RATIOS).optional(),
        visualGuidelines: z.string().max(2000).optional(),
        watermarkText: z.string().max(60).optional(),
        socialLinks: z.record(z.string()).optional(),
      });
      const data = schema.parse(req.body);

      const existing = await query(
        'SELECT * FROM brands WHERE id = $1 AND workspace_id = $2',
        [req.params.brandId, req.workspace!.workspaceId],
      );
      if (!existing.rows[0]) {
        throw new HttpError(404, 'NOT_FOUND', 'Brand not found in this workspace');
      }

      const cur = existing.rows[0];
      const { rows } = await query(
        `UPDATE brands SET
          name = $1,
          description = $2,
          niche = $3,
          primary_language = $4,
          default_aspect_ratio = $5,
          visual_guidelines = $6,
          watermark_text = $7,
          social_links = $8,
          updated_at = NOW()
        WHERE id = $9 AND workspace_id = $10
        RETURNING *`,
        [
          data.name ?? cur.name,
          data.description ?? cur.description,
          data.niche ?? cur.niche,
          data.primaryLanguage ?? cur.primary_language,
          data.defaultAspectRatio ?? cur.default_aspect_ratio,
          data.visualGuidelines ?? cur.visual_guidelines,
          data.watermarkText ?? cur.watermark_text,
          JSON.stringify(data.socialLinks ?? cur.social_links ?? {}),
          req.params.brandId,
          req.workspace!.workspaceId,
        ],
      );
      res.json({ brand: rows[0] });
    } catch (err) {
      next(err);
    }
  },
);
