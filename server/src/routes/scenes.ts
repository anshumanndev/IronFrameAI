import { Router } from 'express';
import { z } from 'zod';
import { CreateSceneSchema } from '@ironframe/shared';
import { query, withTransaction } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { HttpError } from '../middleware/errorHandler.js';

export const scenesRouter = Router();

scenesRouter.use(requireAuth, requireWorkspaceMember);

// Create a scene in a project
scenesRouter.post(
  '/project/:projectId',
  requireRole(['ADMIN', 'EDITOR']),
  async (req, res, next) => {
    try {
      const data = CreateSceneSchema.parse(req.body);
      const wsId = req.workspace!.workspaceId;
      const { projectId } = req.params;

      const projCheck = await query('SELECT id FROM projects WHERE id = $1 AND workspace_id = $2', [
        projectId,
        wsId,
      ]);
      if (!projCheck.rows[0]) {
        throw new HttpError(404, 'NOT_FOUND', 'Project not found');
      }

      const maxOrderRes = await query<{ max_order: number | null }>(
        'SELECT MAX(sort_order)::int AS max_order FROM scenes WHERE project_id = $1',
        [projectId],
      );
      const nextOrder = (maxOrderRes.rows[0]?.max_order ?? -1) + 1;

      const computedStatus = data.assetId ? 'ASSET_READY' : data.status;

      const { rows } = await query(
        `INSERT INTO scenes (
          workspace_id, project_id, sort_order, title, visual_description,
          narration_text, duration_sec, transition, background_sound, asset_id, audio_asset_id, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        RETURNING *`,
        [
          wsId,
          projectId,
          nextOrder,
          data.title,
          data.visualDescription,
          data.narrationText,
          data.durationSec,
          data.transition,
          data.backgroundSound,
          data.assetId ?? null,
          data.audioAssetId ?? null,
          computedStatus,
        ],
      );

      await query('UPDATE projects SET updated_at = NOW() WHERE id = $1', [projectId]);
      res.status(201).json({ scene: rows[0] });
    } catch (err) {
      next(err);
    }
  },
);

// Replace all scenes for a project (e.g. when accepting AI storyboard)
scenesRouter.put(
  '/project/:projectId/batch',
  requireRole(['ADMIN', 'EDITOR']),
  async (req, res, next) => {
    try {
      const schema = z.object({ scenes: z.array(CreateSceneSchema).max(60) });
      const { scenes } = schema.parse(req.body);
      const wsId = req.workspace!.workspaceId;
      const { projectId } = req.params;

      const projCheck = await query('SELECT id FROM projects WHERE id = $1 AND workspace_id = $2', [
        projectId,
        wsId,
      ]);
      if (!projCheck.rows[0]) {
        throw new HttpError(404, 'NOT_FOUND', 'Project not found');
      }

      const inserted = await withTransaction(async (client) => {
        await client.query('DELETE FROM scenes WHERE project_id = $1 AND workspace_id = $2', [
          projectId,
          wsId,
        ]);
        const createdRows = [];
        for (let i = 0; i < scenes.length; i++) {
          const s = scenes[i];
          const resRow = await client.query(
            `INSERT INTO scenes (
              workspace_id, project_id, sort_order, title, visual_description,
              narration_text, duration_sec, transition, background_sound, asset_id, audio_asset_id, status
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            RETURNING *`,
            [
              wsId,
              projectId,
              i,
              s.title,
              s.visualDescription,
              s.narrationText,
              s.durationSec,
              s.transition,
              s.backgroundSound,
              s.assetId ?? null,
              s.audioAssetId ?? null,
              s.assetId ? 'ASSET_READY' : s.status,
            ],
          );
          createdRows.push(resRow.rows[0]);
        }
        await client.query('UPDATE projects SET updated_at = NOW() WHERE id = $1', [projectId]);
        return createdRows;
      });

      res.json({ scenes: inserted });
    } catch (err) {
      next(err);
    }
  },
);

// Reorder scenes
scenesRouter.patch(
  '/project/:projectId/reorder',
  requireRole(['ADMIN', 'EDITOR']),
  async (req, res, next) => {
    try {
      const schema = z.object({ orderedSceneIds: z.array(z.string().uuid()).min(1) });
      const { orderedSceneIds } = schema.parse(req.body);
      const wsId = req.workspace!.workspaceId;
      const { projectId } = req.params;

      await withTransaction(async (client) => {
        for (let idx = 0; idx < orderedSceneIds.length; idx++) {
          await client.query(
            'UPDATE scenes SET sort_order = $1, updated_at = NOW() WHERE id = $2 AND project_id = $3 AND workspace_id = $4',
            [idx, orderedSceneIds[idx], projectId, wsId],
          );
        }
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

// Update a single scene (preserving all other scenes)
scenesRouter.patch('/:sceneId', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const data = CreateSceneSchema.partial().parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const existing = await query('SELECT * FROM scenes WHERE id = $1 AND workspace_id = $2', [
      req.params.sceneId,
      wsId,
    ]);
    const cur = existing.rows[0];
    if (!cur) {
      throw new HttpError(404, 'NOT_FOUND', 'Scene not found');
    }

    const nextAssetId = data.assetId !== undefined ? data.assetId : cur.asset_id;
    const nextStatus =
      data.status ?? (data.assetId !== undefined ? (data.assetId ? 'ASSET_READY' : 'PENDING') : cur.status);

    const { rows } = await query(
      `UPDATE scenes SET
        title = $1,
        visual_description = $2,
        narration_text = $3,
        duration_sec = $4,
        transition = $5,
        background_sound = $6,
        asset_id = $7,
        audio_asset_id = $8,
        status = $9,
        updated_at = NOW()
      WHERE id = $10 AND workspace_id = $11
      RETURNING *`,
      [
        data.title ?? cur.title,
        data.visualDescription ?? cur.visual_description,
        data.narrationText ?? cur.narration_text,
        data.durationSec ?? cur.duration_sec,
        data.transition ?? cur.transition,
        data.backgroundSound ?? cur.background_sound,
        nextAssetId,
        data.audioAssetId !== undefined ? data.audioAssetId : cur.audio_asset_id,
        nextStatus,
        req.params.sceneId,
        wsId,
      ],
    );

    res.json({ scene: rows[0] });
  } catch (err) {
    next(err);
  }
});

// Delete a scene
scenesRouter.delete('/:sceneId', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const del = await query(
      'DELETE FROM scenes WHERE id = $1 AND workspace_id = $2 RETURNING id',
      [req.params.sceneId, wsId],
    );
    if (!del.rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Scene not found');
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
