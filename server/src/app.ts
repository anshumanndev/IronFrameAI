import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { workspacesRouter } from './routes/workspaces.js';
import { teamRouter } from './routes/team.js';
import { projectsRouter } from './routes/projects.js';
import { scriptsRouter } from './routes/scripts.js';
import { scenesRouter } from './routes/scenes.js';
import { assetsRouter } from './routes/assets.js';
import { jobsRouter } from './routes/jobs.js';
import { reviewsRouter } from './routes/reviews.js';
import { trendsRouter } from './routes/trends.js';
import { calendarRouter } from './routes/calendar.js';
import { analyticsRouter } from './routes/analytics.js';
import { providersRouter } from './routes/providers.js';
import { notificationsRouter } from './routes/notifications.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
      contentSecurityPolicy: false,
    }),
  );

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.set('trust proxy', 1);

  const allowedOrigins = new Set(
    env.CLIENT_ORIGIN.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin) || /^https:\/\/[^/]+\.vercel\.app$/.test(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed'));
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authLimiter, authRouter);
  app.use('/api/v1/workspaces', workspacesRouter);
  app.use('/api/v1/team', teamRouter);
  app.use('/api/v1/projects', projectsRouter);
  app.use('/api/v1/scripts', scriptsRouter);
  app.use('/api/v1/scenes', scenesRouter);
  app.use('/api/v1/assets', assetsRouter);
  app.use('/api/v1/jobs', jobsRouter);
  app.use('/api/v1/reviews', reviewsRouter);
  app.use('/api/v1/trends', trendsRouter);
  app.use('/api/v1/calendar', calendarRouter);
  app.use('/api/v1/analytics', analyticsRouter);
  app.use('/api/v1/providers', providersRouter);
  app.use('/api/v1/notifications', notificationsRouter);

  app.use('/api/v1/*', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found' } });
  });

  app.use(errorHandler);
  return app;
}
