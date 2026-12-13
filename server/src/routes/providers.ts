import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { listAllProviderDescriptors } from '../providers/registry.js';
import { logAudit } from '../middleware/errorHandler.js';

export const providersRouter = Router();

providersRouter.use(requireAuth, requireWorkspaceMember);

providersRouter.get('/', async (req, res, next) => {
  try {
    const wsId = req.workspace!.workspaceId;
    const descriptors = listAllProviderDescriptors();

    const { rows: configs } = await query<{
      provider_key: string;
      is_enabled: boolean;
      default_model: string;
      updated_at: string;
    }>(
      'SELECT provider_key, is_enabled, default_model, updated_at FROM ai_provider_configs WHERE workspace_id = $1',
      [wsId],
    );
    const cfgMap = new Map(configs.map((c) => [c.provider_key, c]));

    const providers = descriptors.map((d) => {
      const wsCfg = cfgMap.get(d.key);
      return {
        ...d,
        isEnabled: wsCfg ? wsCfg.is_enabled : true,
        preferredModel: wsCfg?.default_model || d.model,
      };
    });

    res.json({ providers });
  } catch (err) {
    next(err);
  }
});

providersRouter.put('/:providerKey', requireRole(['ADMIN']), async (req, res, next) => {
  try {
    const schema = z.object({
      isEnabled: z.boolean(),
      defaultModel: z.string().max(120).optional().default(''),
    });
    const data = schema.parse(req.body);
    const wsId = req.workspace!.workspaceId;
    const descriptors = listAllProviderDescriptors();
    const match = descriptors.find((d) => d.key === req.params.providerKey);
    if (!match) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown provider key' } });
      return;
    }

    const { rows } = await query(
      `INSERT INTO ai_provider_configs (
        workspace_id, provider_key, category, display_name, is_enabled, default_model, updated_by_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (workspace_id, provider_key)
      DO UPDATE SET is_enabled = EXCLUDED.is_enabled, default_model = EXCLUDED.default_model, updated_by_id = EXCLUDED.updated_by_id, updated_at = NOW()
      RETURNING *`,
      [
        wsId,
        match.key,
        match.category,
        match.displayName,
        data.isEnabled,
        data.defaultModel,
        req.user!.id,
      ],
    );

    await logAudit({
      workspaceId: wsId,
      actorId: req.user!.id,
      action: 'AI_PROVIDER_PREF_UPDATED',
      targetType: 'ai_provider_config',
      targetId: match.key,
      metadata: { isEnabled: data.isEnabled },
    });

    res.json({ config: rows[0] });
  } catch (err) {
    next(err);
  }
});
