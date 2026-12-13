import { Router } from 'express';
import multer from 'multer';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import { z } from 'zod';
import { ASSET_TYPES } from '@ironframe/shared';
import { env } from '../config/env.js';
import { query } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { HttpError, logAudit } from '../middleware/errorHandler.js';
import {
  ALLOWED_MIME_TYPES,
  createFileStream,
  deleteStoredFile,
  getStoredFileInfo,
  inferAssetType,
  moveTempFileToPrivateStorage,
} from '../services/storage.js';
import { probeMediaFile } from '../services/mediaProbe.js';

export const assetsRouter = Router();

const uploadTempDir = path.join(os.tmpdir(), 'ironframe-uploads');

const upload = multer({
  dest: uploadTempDir,
  limits: {
    fileSize: env.MAX_UPLOAD_MB * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const lower = file.originalname.toLowerCase();
    const isSubtitleExt = lower.endsWith('.srt') || lower.endsWith('.vtt');
    if (ALLOWED_MIME_TYPES.has(file.mimetype) || isSubtitleExt) {
      cb(null, true);
    } else {
      cb(new HttpError(400, 'UNSUPPORTED_FILE_TYPE', `Unsupported file type: ${file.mimetype}`));
    }
  },
});

assetsRouter.use(requireAuth, requireWorkspaceMember);

// List media assets with search & filters
assetsRouter.get('/', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const type = typeof req.query.type === 'string' ? req.query.type : '';
    const brandId = typeof req.query.brandId === 'string' ? req.query.brandId : '';
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : '';
    const folder = typeof req.query.folder === 'string' ? req.query.folder : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = ['ma.workspace_id = $1'];
    const params: unknown[] = [wsId];

    if (type && type !== 'ALL') {
      params.push(type);
      conditions.push(`ma.asset_type = $${params.length}`);
    }
    if (brandId) {
      params.push(brandId);
      conditions.push(`ma.brand_id = $${params.length}`);
    }
    if (folder && folder !== 'ALL') {
      params.push(folder);
      conditions.push(`ma.folder = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      conditions.push(
        `(ma.name ILIKE $${params.length} OR ma.original_filename ILIKE $${params.length} OR ma.tags::text ILIKE $${params.length})`,
      );
    }
    if (projectId) {
      params.push(projectId);
      conditions.push(
        `EXISTS (SELECT 1 FROM project_assets pa WHERE pa.asset_id = ma.id AND pa.project_id = $${params.length})`,
      );
    }

    const { rows } = await query(
      `SELECT ma.*,
              u.name AS owner_name,
              b.name AS brand_name,
              COALESCE(
                (SELECT json_agg(json_build_object('projectId', p.id, 'title', p.title, 'role', pa.usage_role))
                 FROM project_assets pa
                 JOIN projects p ON p.id = pa.project_id
                 WHERE pa.asset_id = ma.id),
                '[]'::json
              ) AS linked_projects
       FROM media_assets ma
       LEFT JOIN users u ON u.id = ma.owner_id
       LEFT JOIN brands b ON b.id = ma.brand_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY ma.created_at DESC`,
      params,
    );

    res.json({ assets: rows });
  } catch (err) {
    next(err);
  }
});

// Upload a media file securely
assetsRouter.post(
  '/upload',
  requireRole(['ADMIN', 'EDITOR']),
  upload.single('file'),
  async (req, res, next) => {
    const uploadedFile = req.file;
    try {
      if (!uploadedFile) {
        throw new HttpError(400, 'MISSING_FILE', 'No file uploaded');
      }

      const wsId = req.workspace!.workspaceId;
      const bodySchema = z.object({
        name: z.string().trim().max(160).optional(),
        assetType: z.enum(ASSET_TYPES).optional(),
        brandId: z.string().uuid().optional().nullable(),
        projectId: z.string().uuid().optional().nullable(),
        folder: z.string().trim().max(60).optional().default('General'),
        tags: z.string().optional().default('[]'),
        rightsNote: z.string().max(400).optional().default(''),
      });
      const meta = bodySchema.parse(req.body);

      let parsedTags: string[] = [];
      try {
        const rawTags = JSON.parse(meta.tags);
        if (Array.isArray(rawTags)) {
          parsedTags = rawTags.map((t) => String(t).trim()).filter(Boolean).slice(0, 15);
        }
      } catch {
        parsedTags = meta.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 15);
      }

      const stored = await moveTempFileToPrivateStorage(
        wsId,
        'uploads',
        uploadedFile.originalname,
        uploadedFile.path,
      );

      const probed = await probeMediaFile(stored.absPath);
      const assetType =
        meta.assetType || inferAssetType(uploadedFile.mimetype, uploadedFile.originalname);

      const { rows } = await query(
        `INSERT INTO media_assets (
          workspace_id, brand_id, owner_id, name, original_filename,
          asset_type, mime_type, file_size_bytes, storage_key,
          duration_sec, width, height, checksum_sha256, folder, tags, rights_note
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        RETURNING *`,
        [
          wsId,
          meta.brandId || null,
          req.user!.id,
          meta.name || uploadedFile.originalname,
          uploadedFile.originalname,
          assetType,
          uploadedFile.mimetype || 'application/octet-stream',
          stored.sizeBytes,
          stored.storageKey,
          probed.durationSec,
          probed.width,
          probed.height,
          stored.sha256,
          meta.folder,
          JSON.stringify(parsedTags),
          meta.rightsNote,
        ],
      );

      if (meta.projectId) {
        const projCheck = await query(
          'SELECT id FROM projects WHERE id = $1 AND workspace_id = $2',
          [meta.projectId, wsId],
        );
        if (projCheck.rows[0]) {
          await query(
            `INSERT INTO project_assets (project_id, asset_id, usage_role)
             VALUES ($1, $2, 'SOURCE')
             ON CONFLICT DO NOTHING`,
            [meta.projectId, rows[0].id],
          );
        }
      }

      res.status(201).json({ asset: rows[0], probe: probed });
    } catch (err) {
      if (uploadedFile?.path) {
        await fs.unlink(uploadedFile.path).catch(() => {});
      }
      next(err);
    }
  },
);

// Authorised media streaming (supports HTTP Byte Range for HTML5 video/audio seeking)
assetsRouter.get('/:assetId/stream', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const { rows } = await query<{
      storage_key: string;
      mime_type: string;
      original_filename: string;
    }>(
      'SELECT storage_key, mime_type, original_filename FROM media_assets WHERE id = $1 AND workspace_id = $2',
      [req.params.assetId, wsId],
    );
    const asset = rows[0];
    if (!asset) {
      throw new HttpError(404, 'NOT_FOUND', 'Media asset not found');
    }

    const fileInfo = getStoredFileInfo(asset.storage_key);
    if (!fileInfo) {
      throw new HttpError(404, 'FILE_MISSING', 'Stored media file is missing on disk');
    }

    const { absPath, size } = fileInfo;
    const range = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', asset.mime_type);
    res.setHeader('Cache-Control', 'private, max-age=300');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : size - 1;
      if (Number.isNaN(start) || start >= size || end >= size || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${size}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      res.setHeader('Content-Length', end - start + 1);
      createFileStream(absPath, start, end).pipe(res);
      return;
    }

    res.setHeader('Content-Length', size);
    createFileStream(absPath).pipe(res);
  } catch (err) {
    next(err);
  }
});

// Authorised download
assetsRouter.get('/:assetId/download', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const { rows } = await query<{
      storage_key: string;
      mime_type: string;
      original_filename: string;
      name: string;
    }>(
      'SELECT storage_key, mime_type, original_filename, name FROM media_assets WHERE id = $1 AND workspace_id = $2',
      [req.params.assetId, wsId],
    );
    const asset = rows[0];
    if (!asset) {
      throw new HttpError(404, 'NOT_FOUND', 'Media asset not found');
    }
    const fileInfo = getStoredFileInfo(asset.storage_key);
    if (!fileInfo) {
      throw new HttpError(404, 'FILE_MISSING', 'Stored file is missing on disk');
    }
    res.download(fileInfo.absPath, asset.original_filename);
  } catch (err) {
    next(err);
  }
});

// Authorised thumbnail preview
assetsRouter.get('/:assetId/thumbnail', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const { rows } = await query<{ thumbnail_key: string | null }>(
      'SELECT thumbnail_key FROM media_assets WHERE id = $1 AND workspace_id = $2',
      [req.params.assetId, wsId],
    );
    const asset = rows[0];
    if (!asset || !asset.thumbnail_key) {
      throw new HttpError(404, 'NOT_FOUND', 'Thumbnail not available');
    }
    const fileInfo = getStoredFileInfo(asset.thumbnail_key);
    if (!fileInfo) {
      throw new HttpError(404, 'FILE_MISSING', 'Thumbnail file missing');
    }
    res.setHeader('Content-Type', 'image/jpeg');
    createFileStream(fileInfo.absPath).pipe(res);
  } catch (err) {
    next(err);
  }
});

// Update asset metadata
assetsRouter.patch('/:assetId', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(1).max(160).optional(),
      folder: z.string().trim().max(60).optional(),
      tags: z.array(z.string().max(40)).max(15).optional(),
      rightsNote: z.string().max(400).optional(),
    });
    const data = schema.parse(req.body);
    const wsId = req.workspace!.workspaceId;

    const existing = await query('SELECT * FROM media_assets WHERE id = $1 AND workspace_id = $2', [
      req.params.assetId,
      wsId,
    ]);
    const cur = existing.rows[0];
    if (!cur) {
      throw new HttpError(404, 'NOT_FOUND', 'Asset not found');
    }

    const { rows } = await query(
      `UPDATE media_assets SET
        name = $1,
        folder = $2,
        tags = $3,
        rights_note = $4,
        updated_at = NOW()
      WHERE id = $5 AND workspace_id = $6
      RETURNING *`,
      [
        data.name ?? cur.name,
        data.folder ?? cur.folder,
        JSON.stringify(data.tags ?? cur.tags ?? []),
        data.rightsNote ?? cur.rights_note,
        req.params.assetId,
        wsId,
      ],
    );
    res.json({ asset: rows[0] });
  } catch (err) {
    next(err);
  }
});

// Delete asset (ADMIN or asset owner EDITOR)
assetsRouter.delete('/:assetId', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const existing = await query<{
      id: string;
      owner_id: string;
      storage_key: string;
      thumbnail_key: string | null;
      name: string;
    }>(
      'SELECT id, owner_id, storage_key, thumbnail_key, name FROM media_assets WHERE id = $1 AND workspace_id = $2',
      [req.params.assetId, wsId],
    );
    const cur = existing.rows[0];
    if (!cur) {
      throw new HttpError(404, 'NOT_FOUND', 'Asset not found');
    }
    if (req.workspace!.role !== 'ADMIN' && cur.owner_id !== req.user!.id) {
      throw new HttpError(403, 'FORBIDDEN', 'Only Administrators or the asset owner can delete this file');
    }

    await query('DELETE FROM media_assets WHERE id = $1 AND workspace_id = $2', [
      req.params.assetId,
      wsId,
    ]);
    await deleteStoredFile(cur.storage_key);
    await deleteStoredFile(cur.thumbnail_key);

    await logAudit({
      workspaceId: wsId,
      actorId: req.user!.id,
      action: 'ASSET_DELETED',
      targetType: 'media_asset',
      targetId: cur.id,
      metadata: { name: cur.name },
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
