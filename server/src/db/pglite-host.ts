import fs from 'fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { env } from '../config/env.js';

async function main() {
  if (env.DATABASE_URL) {
    console.log('[pglite-host] External DATABASE_URL is configured; embedded PGlite server standing by.');
    // Keep process alive only if run under concurrently so concurrently doesn't exit early
    setInterval(() => {}, 60_000);
    return;
  }

  await fs.mkdir(env.PGLITE_DATA_DIR, { recursive: true });
  const db = new PGlite(env.PGLITE_DATA_DIR);
  await db.waitReady;

  const server = new PGLiteSocketServer({
    db,
    port: env.PGLITE_PORT,
    host: '127.0.0.1',
    maxConnections: 25,
  });

  await server.start();
  console.log(
    `[pglite-host] Embedded PostgreSQL server listening on 127.0.0.1:${env.PGLITE_PORT} (data: ${env.PGLITE_DATA_DIR})`,
  );

  const shutdown = async () => {
    console.log('[pglite-host] Stopping PostgreSQL server...');
    await server.stop();
    await db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[pglite-host] Fatal error:', err);
  process.exit(1);
});
