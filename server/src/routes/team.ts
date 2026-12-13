import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ROLES } from '@ironframe/shared';
import { query, withTransaction } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireWorkspaceMember } from '../middleware/rbac.js';
import { HttpError, logAudit } from '../middleware/errorHandler.js';

export const teamRouter = Router();

teamRouter.use(requireAuth, requireWorkspaceMember);

// List workspace members + pending invites
teamRouter.get('/members', async (req, res, next) => {
  try {
    const membersRes = await query(
      `SELECT wm.id, wm.user_id, wm.role, wm.created_at,
              u.name, u.email, u.avatar_url, u.is_active
       FROM workspace_members wm
       JOIN users u ON u.id = wm.user_id
       WHERE wm.workspace_id = $1
       ORDER BY wm.created_at ASC`,
      [req.workspace!.workspaceId],
    );

    let invitations: unknown[] = [];
    if (req.workspace!.role === 'ADMIN') {
      const invRes = await query(
        `SELECT id, email, role, invite_code, expires_at, accepted_at, created_at
         FROM team_invitations
         WHERE workspace_id = $1 AND accepted_at IS NULL
         ORDER BY created_at DESC`,
        [req.workspace!.workspaceId],
      );
      invitations = invRes.rows;
    }

    res.json({ members: membersRes.rows, invitations });
  } catch (err) {
    next(err);
  }
});

// Create invitation OR directly add team member (ADMIN only)
teamRouter.post('/invite', requireRole(['ADMIN']), async (req, res, next) => {
  try {
    const schema = z.object({
      email: z.string().trim().email(),
      role: z.enum(ROLES),
      directCreateName: z.string().trim().min(2).max(80).optional(),
      directCreatePassword: z.string().min(8).max(128).optional(),
    });
    const data = schema.parse(req.body);
    const email = data.email.toLowerCase();

    // Direct local team creation path (handy for private zero-budget team setup without SMTP)
    if (data.directCreateName && data.directCreatePassword) {
      const passwordHash = await bcrypt.hash(data.directCreatePassword, 10);
      const member = await withTransaction(async (client) => {
        const existing = await client.query<{ id: string }>(
          'SELECT id FROM users WHERE email = $1',
          [email],
        );
        let userId: string;
        if (existing.rows[0]) {
          userId = existing.rows[0].id;
        } else {
          const ins = await client.query<{ id: string }>(
            'INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id',
            [email, data.directCreateName, passwordHash],
          );
          userId = ins.rows[0].id;
        }
        const mem = await client.query(
          `INSERT INTO workspace_members (workspace_id, user_id, role, invited_by_id)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role
           RETURNING *`,
          [req.workspace!.workspaceId, userId, data.role, req.user!.id],
        );
        return mem.rows[0];
      });

      await logAudit({
        workspaceId: req.workspace!.workspaceId,
        actorId: req.user!.id,
        action: 'MEMBER_CREATED',
        targetType: 'workspace_member',
        targetId: member.id,
        metadata: { email, role: data.role },
      });

      res.status(201).json({ mode: 'DIRECT', member });
      return;
    }

    const inviteCode = crypto.randomBytes(6).toString('hex').toUpperCase();
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

    const { rows } = await query(
      `INSERT INTO team_invitations (workspace_id, email, role, invite_code, invited_by_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, email, role, invite_code, expires_at, created_at`,
      [req.workspace!.workspaceId, email, data.role, inviteCode, req.user!.id, expiresAt],
    );

    await logAudit({
      workspaceId: req.workspace!.workspaceId,
      actorId: req.user!.id,
      action: 'INVITE_CREATED',
      targetType: 'team_invitation',
      targetId: rows[0].id,
      metadata: { email, role: data.role },
    });

    res.status(201).json({ mode: 'INVITE', invitation: rows[0] });
  } catch (err) {
    next(err);
  }
});

// Change member role (ADMIN only)
teamRouter.patch('/members/:memberId', requireRole(['ADMIN']), async (req, res, next) => {
  try {
    const schema = z.object({ role: z.enum(ROLES) });
    const { role } = schema.parse(req.body);

    const existing = await query<{ id: string; user_id: string; role: string }>(
      'SELECT id, user_id, role FROM workspace_members WHERE id = $1 AND workspace_id = $2',
      [req.params.memberId, req.workspace!.workspaceId],
    );
    if (!existing.rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Workspace member not found');
    }

    if (existing.rows[0].user_id === req.user!.id && role !== 'ADMIN') {
      throw new HttpError(400, 'CANNOT_DEMOTE_SELF', 'You cannot remove your own ADMIN role');
    }

    const { rows } = await query(
      'UPDATE workspace_members SET role = $1 WHERE id = $2 RETURNING *',
      [role, req.params.memberId],
    );

    await logAudit({
      workspaceId: req.workspace!.workspaceId,
      actorId: req.user!.id,
      action: 'MEMBER_ROLE_UPDATED',
      targetType: 'workspace_member',
      targetId: req.params.memberId,
      metadata: { newRole: role },
    });

    res.json({ member: rows[0] });
  } catch (err) {
    next(err);
  }
});

// Remove member (ADMIN only)
teamRouter.delete('/members/:memberId', requireRole(['ADMIN']), async (req, res, next) => {
  try {
    const existing = await query<{ id: string; user_id: string }>(
      'SELECT id, user_id FROM workspace_members WHERE id = $1 AND workspace_id = $2',
      [req.params.memberId, req.workspace!.workspaceId],
    );
    if (!existing.rows[0]) {
      throw new HttpError(404, 'NOT_FOUND', 'Workspace member not found');
    }
    if (existing.rows[0].user_id === req.user!.id) {
      throw new HttpError(400, 'CANNOT_REMOVE_SELF', 'You cannot remove yourself from the workspace');
    }

    await query('DELETE FROM workspace_members WHERE id = $1', [req.params.memberId]);
    await logAudit({
      workspaceId: req.workspace!.workspaceId,
      actorId: req.user!.id,
      action: 'MEMBER_REMOVED',
      targetType: 'workspace_member',
      targetId: req.params.memberId,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Audit logs (ADMIN only)
teamRouter.get('/audit-logs', requireRole(['ADMIN']), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT al.*, u.name AS actor_name, u.email AS actor_email
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_id
       WHERE al.workspace_id = $1
       ORDER BY al.created_at DESC
       LIMIT 100`,
      [req.workspace!.workspaceId],
    );
    res.json({ logs: rows });
  } catch (err) {
    next(err);
  }
});
