import { env } from './config/env.js';
import { createApp } from './app.js';
import { runMigrations } from './db/migrate.js';
import { ensureStorageDir } from './services/storage.js';
import { pool } from './db/index.js';

async function waitForDb(retries = 20, delayMs = 750): Promise<void> {
  for (let i = 0; i < retries; i++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      if (i === retries - 1) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

async function main() {
  await ensureStorageDir();
  await waitForDb();
  await runMigrations();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`[api] IRONFRAME AI API server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    console.log('[api] Shutting down...');
    server.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[api] Fatal startup error:', err);
  process.exit(1);
});
