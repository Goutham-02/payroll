import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from '../db/schema/index.js';
import { getEnv } from './env.js';

const { Pool } = pg;

let poolInstance = null;
let dbInstance = null;

export function getPool() {
  if (!poolInstance) {
    const env = getEnv();
    const connectionString = env.DATABASE_URL_POOLED ?? env.DATABASE_URL;
    poolInstance = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 300_000,
      connectionTimeoutMillis: 10_000,
      keepAlive: true,
    });
  }
  return poolInstance;
}

export function getDb() {
  if (!dbInstance) {
    dbInstance = drizzle(getPool(), { schema });
  }
  return dbInstance;
}

export async function closeDb() {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
    dbInstance = null;
  }
}
