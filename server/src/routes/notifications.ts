import { Router } from 'express';
import { query } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceMember } from '../middleware/rbac.js';

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth, requireWorkspaceMember);

notificationsRouter.get('/', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT * FROM notifications
       WHERE workspace_id = $1 AND user_id = $2
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.workspace!.workspaceId, req.user!.id],
    );
    res.json({ notifications: rows });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/:notificationId/read', async (req, res, next) => {
  try {
    await query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2 AND workspace_id = $3',
      [req.params.notificationId, req.user!.id, req.workspace!.workspaceId],
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/read-all', async (req, res, next) => {
  try {
    await query(
      'UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND workspace_id = $2',
      [req.user!.id, req.workspace!.workspaceId],
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
