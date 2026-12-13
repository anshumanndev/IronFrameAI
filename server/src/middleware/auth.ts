import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../db/index.js';
import type { Role } from '@ironframe/shared';

export const SESSION_COOKIE_NAME = 'ironframe_session';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export interface WorkspaceContext {
  workspaceId: string;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      workspace?: WorkspaceContext;
    }
  }
}

export function signSessionToken(userId: string): string {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, {
    expiresIn: `${env.SESSION_TTL_HOURS}h`,
  });
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: env.COOKIE_SECURE ? 'none' : 'lax',
    secure: env.COOKIE_SECURE,
    maxAge: env.SESSION_TTL_HOURS * 3600 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: env.COOKIE_SECURE ? 'none' : 'lax',
    secure: env.COOKIE_SECURE,
    path: '/',
  });
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
    const header = req.headers.authorization;
    const bearerToken = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    const token = cookieToken || bearerToken;

    if (!token) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      return;
    }

    const decoded = jwt.verify(token, env.JWT_SECRET) as { sub?: string };
    if (!decoded.sub) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid session token' } });
      return;
    }

    const { rows } = await query<{
      id: string;
      email: string;
      name: string;
      avatar_url: string | null;
      is_active: boolean;
    }>('SELECT id, email, name, avatar_url, is_active FROM users WHERE id = $1', [decoded.sub]);

    const user = rows[0];
    if (!user || !user.is_active) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Account inactive or missing' } });
      return;
    }

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatar_url,
    };
    next();
  } catch {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Session expired or invalid' } });
  }
}
