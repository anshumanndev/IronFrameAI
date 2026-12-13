import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDirCandidates = [
  path.join(__dirname, 'migrations'),
  path.resolve(__dirname, '../../src/db/migrations'),
  path.resolve(__dirname, '../../../server/src/db/migrations'),
];

async function resolveMigrationsDir(): Promise<string> {
  for (const candidate of migrationsDirCandidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Try the next deployment layout.
    }
  }
  throw new Error(`Migration directory not found. Checked: ${migrationsDirCandidates.join(', ')}`);
}

export async function runMigrations(): Promise<void> {
  const migrationsDir = await resolveMigrationsDir();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      filename TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = (await fs.readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const { rows: applied } = await pool.query<{ filename: string }>(
    'SELECT filename FROM _migrations',
  );
  const appliedSet = new Set(applied.map((r) => r.filename));

  for (const file of files) {
    if (appliedSet.has(file)) continue;
    const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO _migrations (filename) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`[migrate] Applied ${file}`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(async () => {
      console.log('[migrate] All migrations complete.');
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[migrate] Failed:', err);
      await pool.end();
      process.exit(1);
    });
}
