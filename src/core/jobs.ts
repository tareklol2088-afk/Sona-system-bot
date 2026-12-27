import { PgBoss } from 'pg-boss';
import type { Logger } from './logger.js';

/** A recurring job. Handlers must be safe to run twice: a crash can repeat the last run. */
export interface RecurringJob {
  name: string;
  /** Five-field cron expression, UTC. */
  cron: string;
  run: () => Promise<void>;
}

export async function startJobs(
  connectionString: string,
  jobs: readonly RecurringJob[],
  logger: Logger,
): Promise<PgBoss> {
  const boss = new PgBoss({ connectionString, max: 4, application_name: 'bot-jobs' });
  boss.on('error', (error) => logger.error({ err: error }, 'job queue error'));
  await boss.start();
  for (const job of jobs) {
    await boss.createQueue(job.name);
    await boss.schedule(job.name, job.cron);
    await boss.work(job.name, async () => {
      await job.run();
      logger.info({ job: job.name }, 'job finished');
    });
  }
  return boss;
}
