import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { runMigrations } from '../../src/migrate.js';

const adminUrl = process.env['TEST_DATABASE_URL'];

/** A new, migrated database for one test file. Tests need a real PostgreSQL. */
export async function createTestDatabase(migrationsFolder?: string) {
  if (!adminUrl) throw new Error('Set TEST_DATABASE_URL to a PostgreSQL server for the tests');
  const name = `test_${randomBytes(6).toString('hex')}`;
  const admin = async (query: string) => {
    const client = new pg.Client({ connectionString: adminUrl });
    await client.connect();
    await client.query(query);
    await client.end();
  };
  await admin(`CREATE DATABASE ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  await runMigrations(url.href, migrationsFolder);
  return { url: url.href, drop: () => admin(`DROP DATABASE ${name} WITH (FORCE)`) };
}

export async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 8_000) {
  const end = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`Timed out waiting for: ${check.toString()}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
