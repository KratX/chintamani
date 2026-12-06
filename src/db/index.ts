import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { logger } from '../lib/logger.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export type AppDatabase = NodePgDatabase<typeof schema>;

let cachedDb: AppDatabase | null = null;

export function isCloudSqlConfigured(): boolean {
  return Boolean(
    process.env.SQL_HOST &&
      process.env.SQL_USER &&
      process.env.SQL_PASSWORD &&
      process.env.SQL_DB_NAME,
  );
}

/**
 * Lazily creates or retrieves the Cloud SQL PostgreSQL connection pool using
 * the Object Method (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`).
 * Never runs eager startup probes or reconnect loops.
 */
export const createPool = (): Pool | null => {
  if (!isCloudSqlConfigured()) {
    return null;
  }

  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      logger.error({ err: { message: err.message } }, 'Unexpected error on idle SQL pool client');
    });
  }

  return global._postgresPool;
};

export function getPool(): Pool | null {
  return createPool();
}

export function getDb(): AppDatabase | null {
  const pool = createPool();
  if (!pool) return null;

  if (!cachedDb) {
    cachedDb = drizzle(pool, { schema });
  }
  return cachedDb;
}

export async function closeDatabasePool(): Promise<void> {
  if (global._postgresPool) {
    await global._postgresPool.end();
    global._postgresPool = undefined;
    cachedDb = null;
  }
}
