import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { getEnv } from '../lib/env.ts';
import { logger } from '../lib/logger.ts';

declare global {
  var _neonPool: Pool | undefined;
}

export type AppDatabase = NodePgDatabase<typeof schema>;

let cachedDb: AppDatabase | null = null;

/**
 * Lazily initializes the Neon PostgreSQL connection pool.
 * Returns null if DATABASE_URL is not configured yet (e.g. local preview before
 * the owner adds their Neon secret), avoiding startup crashes or polling loops.
 */
export function getPool(): Pool | null {
  const { DATABASE_URL } = getEnv();
  if (!DATABASE_URL) {
    return null;
  }

  if (!global._neonPool) {
    const isLocalhost =
      DATABASE_URL.includes('localhost') || DATABASE_URL.includes('127.0.0.1');

    global._neonPool = new Pool({
      connectionString: DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: isLocalhost ? false : { rejectUnauthorized: true },
    });

    global._neonPool.on('error', (err) => {
      logger.error({ err: { message: err.message } }, 'Unexpected error on idle PostgreSQL client');
    });
  }

  return global._neonPool;
}

export function getDb(): AppDatabase | null {
  const pool = getPool();
  if (!pool) return null;

  if (!cachedDb) {
    cachedDb = drizzle(pool, { schema });
  }
  return cachedDb;
}

export async function closeDatabasePool(): Promise<void> {
  if (global._neonPool) {
    await global._neonPool.end();
    global._neonPool = undefined;
    cachedDb = null;
  }
}
