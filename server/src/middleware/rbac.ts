import { Request, Response, NextFunction } from 'express';
import type { Role } from '@ironframe/shared';
import { query } from '../db/index.js';

export async function requireWorkspaceMember(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      return;
    }

    const headerWs = req.headers['x-workspace-id'];
    const queryWs = typeof req.query.workspaceId === 'string' ? req.query.workspaceId : undefined;
    const paramWs = req.params.workspaceId;
    const requestedWsId =
      (typeof headerWs === 'string' && headerWs) || queryWs || paramWs || undefined;

    if (requestedWsId) {
      const { rows } = await query<{ workspace_id: string; role: Role }>(
        'SELECT workspace_id, role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [requestedWsId, req.user.id],
      );
      if (!rows[0]) {
        res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'You do not have access to this workspace' },
        });
        return;
      }
      req.workspace = { workspaceId: rows[0].workspace_id, role: rows[0].role };
      next();
      return;
    }

    // Default to the user's earliest workspace membership
    const { rows } = await query<{ workspace_id: string; role: Role }>(
      'SELECT workspace_id, role FROM workspace_members WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1',
      [req.user.id],
    );
    if (!rows[0]) {
      res.status(403).json({
        error: { code: 'NO_WORKSPACE', message: 'User does not belong to any workspace' },
      });
      return;
    }

    req.workspace = { workspaceId: rows[0].workspace_id, role: rows[0].role };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(allowedRoles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.workspace) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Workspace context missing' } });
      return;
    }
    if (!allowedRoles.includes(req.workspace.role)) {
      res.status(403).json({
        error: {
          code: 'INSUFFICIENT_ROLE',
          message: `Action requires one of roles: ${allowedRoles.join(', ')}`,
        },
      });
      return;
    }
    next();
  };
}
