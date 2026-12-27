import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { startJobs } from '../../src/core/jobs.js';
import { createLogger } from '../../src/core/logger.js';
import { createTestDatabase, waitFor } from '../support/database.js';

const logger = createLogger('silent');
let database: Awaited<ReturnType<typeof createTestDatabase>>;
beforeAll(async () => {
  database = await createTestDatabase();
});
afterAll(() => database.drop());

it('runs a job that was queued before a restart, exactly once', async () => {
  const run = vi.fn<() => Promise<void>>().mockResolvedValue();
  const job = { name: 'test-job', cron: '0 0 1 1 *', run };

  const before = await startJobs(database.url, [job], logger);
  await before.send('test-job', {}, { startAfter: 2 });
  await before.stop({ graceful: true, timeout: 1_000 });
  expect(run).not.toHaveBeenCalled();

  const after = await startJobs(database.url, [job], logger);
  await waitFor(() => run.mock.calls.length > 0, 12_000);
  await new Promise((resolve) => setTimeout(resolve, 2_500));
  expect(run).toHaveBeenCalledTimes(1);
  await after.stop({ graceful: true, timeout: 1_000 });
});
