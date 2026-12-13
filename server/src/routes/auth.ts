import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { BootstrapAdminSchema, LoginSchema } from '@ironframe/shared';
import { query, withTransaction } from '../db/index.js';
import {
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
  signSessionToken,
} from '../middleware/auth.js';
import { HttpError, logAudit } from '../middleware/errorHandler.js';

export const authRouter = Router();

async function getUserContextPayload(userId: string) {
  const userRes = await query<{
    id: string;
    email: string;
    name: string;
    avatar_url: string | null;
    notification_prefs: Record<string, boolean>;
    created_at: string;
  }>(
    'SELECT id, email, name, avatar_url, notification_prefs, created_at FROM users WHERE id = $1',
    [userId],
  );
  const user = userRes.rows[0];
  if (!user) return null;

  const wsRes = await query<{
    id: string;
    name: string;
    slug: string;
    description: string;
    role: string;
  }>(
    `SELECT w.id, w.name, w.slug, w.description, wm.role
     FROM workspace_members wm
     JOIN workspaces w ON w.id = wm.workspace_id
     WHERE wm.user_id = $1
     ORDER BY w.created_at ASC`,
    [userId],
  );

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatar_url,
      notificationPrefs: user.notification_prefs,
      createdAt: user.created_at,
    },
    workspaces: wsRes.rows,
  };
}

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${base || 'workspace'}-${Math.random().toString(36).slice(2, 6)}`;
}

authRouter.get('/bootstrap-status', async (_req, res, next) => {
  try {
    const { rows } = await query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM users');
    res.json({ needsBootstrap: Number(rows[0]?.cnt || '0') === 0 });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/bootstrap', async (req, res, next) => {
  try {
    const data = BootstrapAdminSchema.parse(req.body);
    const { rows: countRows } = await query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM users',
    );
    if (Number(countRows[0]?.cnt || '0') > 0) {
      throw new HttpError(
        409,
        'ALREADY_BOOTSTRAPPED',
        'System is already initialized. Please sign in.',
      );
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const created = await withTransaction(async (client) => {
      const userIns = await client.query<{ id: string }>(
        `INSERT INTO users (email, name, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [data.email.toLowerCase(), data.name, passwordHash],
      );
      const userId = userIns.rows[0].id;

      const wsIns = await client.query<{ id: string }>(
        `INSERT INTO workspaces (name, slug, description, created_by_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [data.workspaceName, slugify(data.workspaceName), 'Primary production workspace', userId],
      );
      const workspaceId = wsIns.rows[0].id;

      await client.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role, invited_by_id)
         VALUES ($1, $2, 'ADMIN', $2)`,
        [workspaceId, userId],
      );

      await client.query(
        `INSERT INTO brands (workspace_id, name, description, niche, primary_language, default_aspect_ratio, watermark_text)
         VALUES ($1, $2, $3, 'BOXING_COMBAT', 'ENGLISH', '9:16', $2)`,
        [workspaceId, data.brandName, 'Primary short-form content brand'],
      );

      return { userId, workspaceId };
    });

    await logAudit({
      workspaceId: created.workspaceId,
      actorId: created.userId,
      action: 'SYSTEM_BOOTSTRAP',
      targetType: 'workspace',
      targetId: created.workspaceId,
    });

    const token = signSessionToken(created.userId);
    setSessionCookie(res, token);
    const payload = await getUserContextPayload(created.userId);
    res.status(201).json({ ...payload, token });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const data = LoginSchema.parse(req.body);
    const { rows } = await query<{
      id: string;
      password_hash: string;
      is_active: boolean;
    }>('SELECT id, password_hash, is_active FROM users WHERE email = $1', [
      data.email.toLowerCase(),
    ]);

    const user = rows[0];
    if (!user || !user.is_active) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const match = await bcrypt.compare(data.password, user.password_hash);
    if (!match) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const token = signSessionToken(user.id);
    setSessionCookie(res, token);
    const payload = await getUserContextPayload(user.id);
    res.json({ ...payload, token });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/accept-invite', async (req, res, next) => {
  try {
    const schema = z.object({
      inviteCode: z.string().trim().min(6),
      name: z.string().trim().min(2).max(80),
      password: z.string().min(8).max(128),
    });
    const data = schema.parse(req.body);

    const invRes = await query<{
      id: string;
      workspace_id: string;
      email: string;
      role: string;
      invited_by_id: string;
      accepted_at: string | null;
      expires_at: string;
    }>('SELECT * FROM team_invitations WHERE invite_code = $1', [data.inviteCode]);

    const inv = invRes.rows[0];
    if (!inv || inv.accepted_at || new Date(inv.expires_at) < new Date()) {
      throw new HttpError(400, 'INVALID_INVITE', 'Invitation code is invalid or expired');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const userId = await withTransaction(async (client) => {
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM users WHERE email = $1',
        [inv.email.toLowerCase()],
      );
      let uid: string;
      if (existing.rows[0]) {
        uid = existing.rows[0].id;
      } else {
        const ins = await client.query<{ id: string }>(
          `INSERT INTO users (email, name, password_hash)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [inv.email.toLowerCase(), data.name, passwordHash],
        );
        uid = ins.rows[0].id;
      }

      await client.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role, invited_by_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (workspace_id, user_id) DO NOTHING`,
        [inv.workspace_id, uid, inv.role, inv.invited_by_id],
      );

      await client.query('UPDATE team_invitations SET accepted_at = NOW() WHERE id = $1', [
        inv.id,
      ]);

      return uid;
    });

    await logAudit({
      workspaceId: inv.workspace_id,
      actorId: userId,
      action: 'INVITE_ACCEPTED',
      targetType: 'workspace_member',
      targetId: userId,
    });

    const token = signSessionToken(userId);
    setSessionCookie(res, token);
    const payload = await getUserContextPayload(userId);
    res.status(201).json({ ...payload, token });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const payload = await getUserContextPayload(req.user!.id);
    if (!payload) {
      throw new HttpError(401, 'UNAUTHORIZED', 'User not found');
    }
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

authRouter.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(80).optional(),
      notificationPrefs: z
        .object({
          inApp: z.boolean(),
          jobUpdates: z.boolean(),
          reviewRequests: z.boolean(),
        })
        .optional(),
    });
    const data = schema.parse(req.body);
    if (data.name) {
      await query('UPDATE users SET name = $1, updated_at = NOW() WHERE id = $2', [
        data.name,
        req.user!.id,
      ]);
    }
    if (data.notificationPrefs) {
      await query(
        'UPDATE users SET notification_prefs = $1, updated_at = NOW() WHERE id = $2',
        [JSON.stringify(data.notificationPrefs), req.user!.id],
      );
    }
    const payload = await getUserContextPayload(req.user!.id);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});
