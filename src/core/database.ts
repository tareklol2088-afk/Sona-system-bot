import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { Logger } from './logger.js';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export function openDatabase(connectionString: string, logger: Logger) {
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });
  // An idle connection can drop at any time. The pool replaces it; without a listener Node exits.
  pool.on('error', (error) => logger.warn({ err: error }, 'idle database connection dropped'));
  return { pool, db: drizzle(pool, { schema }) };
}
