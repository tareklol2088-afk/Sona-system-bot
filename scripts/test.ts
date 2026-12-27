import { rm } from 'node:fs/promises';
import { runNode, startDatabase } from './database.js';

/** Runs the tests. Without TEST_DATABASE_URL it starts a database only for them. */
const own = process.env['TEST_DATABASE_URL'];
const folder = `.data/test-${process.pid}`;
const database = own ? null : await startDatabase({ folder, keep: false });
try {
  process.exitCode = await runNode(
    ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)],
    { TEST_DATABASE_URL: own ?? database?.url ?? '' },
  );
} finally {
  await database?.stop();
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
}
