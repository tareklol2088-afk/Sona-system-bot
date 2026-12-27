import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

const LOCK_KEY = 7_305_002;

/** Applies pending migrations. The lock keeps two deployments from migrating at the same time. */
export async function runMigrations(
  connectionString: string,
  migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url)),
): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) throw new Error('DATABASE_URL is required');
  await runMigrations(connectionString);
  console.log('Migrations are up to date.');
}
