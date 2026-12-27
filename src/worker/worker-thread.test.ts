import { afterEach, expect, it } from 'vitest';
import { pino } from 'pino';
import { WorkerThread } from './worker-thread.js';

const worker = new WorkerThread(pino({ level: 'silent' }));
const card = { title: '🌙 أهلًا', count: 3 };
afterEach(() => worker.stop());

it('draws in another thread', async () => {
  const data = await worker.run('exampleCard', card);
  expect(Buffer.from(data).subarray(1, 4).toString()).toBe('PNG');
});

it('fails the running job when it stops, and starts again for the next one', async () => {
  const running = worker.run('exampleCard', card);
  const next = worker.run('exampleCard', card);
  await new Promise((resolve) => setImmediate(resolve));
  worker.stop();
  await expect(running).rejects.toThrow('stopping');
  await expect(next).resolves.toBeInstanceOf(Uint8Array);
});
