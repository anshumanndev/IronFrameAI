import { Router } from 'express';
import { z } from 'zod';
import {
  CONTENT_CATEGORIES,
  LANGUAGES,
  SCRIPT_STYLES,
  SaveScriptSchema,
} from '@ironframe/shared';
import { query, withTransaction } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { HttpError } from '../middleware/errorHandler.js';
import { getTextProvider } from '../providers/registry.js';

export const scriptsRouter = Router();

scriptsRouter.use(requireAuth, requireWorkspaceMember);

// Save manual or edited script as a new version for a project
scriptsRouter.post(
  '/project/:projectId',
  requireRole(['ADMIN', 'EDITOR']),
  async (req, res, next) => {
    try {
      const data = SaveScriptSchema.parse(req.body);
      const wsId = req.workspace!.workspaceId;
      const { projectId } = req.params;

      const projCheck = await query('SELECT id FROM projects WHERE id = $1 AND workspace_id = $2', [
        projectId,
        wsId,
      ]);
      if (!projCheck.rows[0]) {
        throw new HttpError(404, 'NOT_FOUND', 'Project not found');
      }

      const saved = await withTransaction(async (client) => {
        const verRes = await client.query<{ max_ver: number | null }>(
          'SELECT MAX(version)::int AS max_ver FROM scripts WHERE project_id = $1',
          [projectId],
        );
        const nextVersion = (verRes.rows[0]?.max_ver || 0) + 1;

        await client.query('UPDATE scripts SET is_current = FALSE WHERE project_id = $1', [
          projectId,
        ]);

        const ins = await client.query(
          `INSERT INTO scripts (
            workspace_id, project_id, version, topic, style, language,
            target_duration_sec, tone, audience, narration_speed, hooks,
            intro_line, main_narration, visual_direction, sfx_notes,
            closing_statement, cta, suggested_title, caption, hashtags,
            ai_provider_used, is_current, created_by_id
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,TRUE,$22)
          RETURNING *`,
          [
            wsId,
            projectId,
            nextVersion,
            data.topic,
            data.style,
            data.language,
            data.targetDurationSec,
            data.tone,
            data.audience,
            data.narrationSpeed,
            JSON.stringify(data.hooks),
            data.introLine,
            data.mainNarration,
            data.visualDirection,
            data.sfxNotes,
            data.closingStatement,
            data.cta,
            data.suggestedTitle,
            data.caption,
            data.hashtags,
            data.aiProviderUsed ?? null,
            req.user!.id,
          ],
        );

        await client.query('UPDATE projects SET updated_at = NOW() WHERE id = $1', [projectId]);
        return ins.rows[0];
      });

      res.status(201).json({ script: saved });
    } catch (err) {
      next(err);
    }
  },
);

// Generate full script or regenerate a single section using a configured AI Text Provider
scriptsRouter.post('/generate', requireRole(['ADMIN', 'EDITOR']), async (req, res, next) => {
  try {
    const schema = z.object({
      topic: z.string().trim().min(3).max(400),
      category: z.enum(CONTENT_CATEGORIES).default('BOXING_COMBAT'),
      language: z.enum(LANGUAGES).default('ENGLISH'),
      style: z.enum(SCRIPT_STYLES).default('CINEMATIC'),
      targetDurationSec: z.number().int().min(10).max(300).default(45),
      tone: z.string().max(100).default('Authoritative & intense'),
      audience: z.string().max(120).default('Short-form viewers'),
      narrationSpeed: z.enum(['SLOW', 'MEDIUM', 'FAST']).default('MEDIUM'),
      providerKey: z.string().optional(),
      sectionOnly: z
        .enum([
          'hooks',
          'introLine',
          'mainNarration',
          'scenes',
          'closingStatement',
          'cta',
          'metadata',
        ])
        .optional(),
      existingScriptContext: z.string().max(8000).optional(),
    });
    const data = schema.parse(req.body);

    const provider = getTextProvider(data.providerKey);
    if (!provider) {
      throw new HttpError(
        503,
        'PROVIDER_NOT_CONFIGURED',
        'No AI text provider is configured on the server. Set GEMINI_API_KEY or OPENAI_COMPAT_BASE_URL in .env, or write and edit scripts manually.',
      );
    }

    try {
      const result = await provider.generateScript(data);
      res.json({ generated: result });
    } catch (err) {
      const msg = (err as Error).message || 'AI generation failed';
      if (msg.startsWith('PROVIDER_QUOTA_LIMITED')) {
        throw new HttpError(429, 'PROVIDER_QUOTA_LIMITED', msg);
      }
      throw new HttpError(502, 'PROVIDER_ERROR', msg);
    }
  } catch (err) {
    next(err);
  }
});
