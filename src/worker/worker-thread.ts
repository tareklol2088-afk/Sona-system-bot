import { Worker } from 'node:worker_threads';
import type { Logger } from '../core/logger.js';
import { Serializer } from '../core/serializer.js';
import type { Tasks } from './tasks.js';

type Input<Name extends keyof Tasks> = Parameters<Tasks[Name]>[0];
type Output<Name extends keyof Tasks> = Awaited<ReturnType<Tasks[Name]>>;

export interface Job {
  id: number;
  name: keyof Tasks;
  input: unknown;
}
export type Answer = { id: number; output: unknown } | { id: number; error: unknown };

const TIMEOUT_MS = 20_000;
/** The worker reads files that members sent, so one of them must not use up all memory. */
const LIMITS = { maxOldGenerationSizeMb: 256 };

interface Waiting {
  resolve: (output: unknown) => void;
  reject: (error: unknown) => void;
  timer: NodeJS.Timeout;
}

/** One thread for slow work. It starts with the first job, and again after a crash. */
export class WorkerThread {
  private worker: Worker | undefined;
  private lastId = 0;
  /** One job at a time, so that waiting does not count as working too long. */
  private readonly queue = new Serializer();
  private readonly waiting = new Map<number, Waiting>();

  constructor(private readonly logger: Logger) {}

  run<Name extends keyof Tasks>(name: Name, input: Input<Name>): Promise<Output<Name>> {
    return this.queue.run('', () => this.send(name, input));
  }

  private send<Name extends keyof Tasks>(name: Name, input: Input<Name>): Promise<Output<Name>> {
    const id = (this.lastId += 1);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.stop(new Error(`${name} took longer than ${TIMEOUT_MS} ms`));
      }, TIMEOUT_MS);
      this.waiting.set(id, { resolve: resolve as Waiting['resolve'], reject, timer });
      this.worker ??= this.start();
      this.worker.postMessage({ id, name, input } satisfies Job);
    });
  }

  /** Ends the thread. Jobs that still run fail with this error. */
  stop(error = new Error('The bot is stopping')): void {
    const { worker } = this;
    this.worker = undefined;
    for (const id of [...this.waiting.keys()]) this.settle({ id, error });
    void worker?.terminate();
  }

  private start(): Worker {
    // `tsx` runs the TypeScript file in development and in tests.
    const source = import.meta.url.endsWith('.ts');
    const file = new URL(source ? './entry.ts' : './entry.js', import.meta.url);
    const worker = new Worker(file, {
      execArgv: source ? ['--import', 'tsx'] : [],
      resourceLimits: LIMITS,
    });
    worker.on('message', (answer: Answer) => this.settle(answer));
    worker.on('error', (error) => {
      this.logger.warn({ err: error }, 'the worker thread stopped');
      if (this.worker === worker) this.stop(error);
    });
    // A thread that waits for work must not keep the process alive.
    worker.unref();
    return worker;
  }

  private settle(answer: Answer): void {
    const job = this.waiting.get(answer.id);
    if (!job) return;
    this.waiting.delete(answer.id);
    clearTimeout(job.timer);
    if ('error' in answer) job.reject(answer.error);
    else job.resolve(answer.output);
  }
}
