import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.join(rootDir, '.env') });

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT || 4000),
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  COOKIE_SECURE: process.env.COOKIE_SECURE === 'true',

  JWT_SECRET:
    process.env.JWT_SECRET ||
    (process.env.NODE_ENV === 'production'
      ? (() => {
          throw new Error('JWT_SECRET must be set in production');
        })()
      : 'ironframe-dev-only-secret-change-before-prod-32c'),
  SESSION_TTL_HOURS: Number(process.env.SESSION_TTL_HOURS || 168),

  DATABASE_URL: process.env.DATABASE_URL || '',
  PGLITE_PORT: Number(process.env.PGLITE_PORT || 54329),
  PGLITE_DATA_DIR: path.resolve(rootDir, process.env.PGLITE_DATA_DIR || './data/pgdata'),

  STORAGE_ROOT: path.resolve(rootDir, process.env.STORAGE_ROOT || './storage'),
  MAX_UPLOAD_MB: Number(process.env.MAX_UPLOAD_MB || 250),

  FFMPEG_PATH: process.env.FFMPEG_PATH || '',
  FFPROBE_PATH: process.env.FFPROBE_PATH || '',
  WORKER_POLL_MS: Number(process.env.WORKER_POLL_MS || 1500),

  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-2.5-flash',

  OPENAI_COMPAT_BASE_URL: process.env.OPENAI_COMPAT_BASE_URL || '',
  OPENAI_COMPAT_API_KEY: process.env.OPENAI_COMPAT_API_KEY || '',
  OPENAI_COMPAT_MODEL: process.env.OPENAI_COMPAT_MODEL || '',

  TTS_PROVIDER: process.env.TTS_PROVIDER || '',
  TTS_API_KEY: process.env.TTS_API_KEY || '',
  TTS_VOICE_ID: process.env.TTS_VOICE_ID || '',

  IMAGE_PROVIDER: process.env.IMAGE_PROVIDER || '',
  IMAGE_API_KEY: process.env.IMAGE_API_KEY || '',
  ROOT_DIR: rootDir,
};
