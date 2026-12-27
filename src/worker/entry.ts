import { parentPort } from 'node:worker_threads';
import type { Answer, Job } from './worker-thread.js';
import { tasks } from './tasks.js';

const port = parentPort;
if (!port) throw new Error('This file runs only as a worker');

port.on('message', ({ id, name, input }: Job) => {
  const run = tasks[name] as (input: unknown) => Promise<unknown>;
  const answer = (value: Answer) => port.postMessage(value);
  run(input).then(
    (output) => answer({ id, output }),
    (error: unknown) => answer({ id, error }),
  );
});
