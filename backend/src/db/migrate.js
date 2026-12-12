import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';

const { Client } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigrations() {
  const env = getEnv();
  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS "__app_migrations" (
        "id" serial PRIMARY KEY,
        "name" varchar(255) NOT NULL UNIQUE,
        "applied_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    const migrationsDir = path.join(__dirname, 'migrations');
    const entries = await fs.readdir(migrationsDir);
    const sqlFiles = entries.filter((f) => f.endsWith('.sql')).sort();

    for (const fileName of sqlFiles) {
      const existing = await client.query(
        'SELECT 1 FROM "__app_migrations" WHERE "name" = $1',
        [fileName],
      );
      if (existing.rowCount && existing.rowCount > 0) {
        logger.info({ migration: fileName }, 'Migration already applied, skipping');
        continue;
      }

      const sqlText = await fs.readFile(path.join(migrationsDir, fileName), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sqlText);
        await client.query('INSERT INTO "__app_migrations" ("name") VALUES ($1)', [fileName]);
        await client.query('COMMIT');
        logger.info({ migration: fileName }, 'Migration applied successfully');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    await client.end();
  }
}

runMigrations().catch((err) => {
  logger.error({ err }, 'Database migration failed');
  process.exit(1);
});
