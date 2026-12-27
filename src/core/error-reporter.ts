import { randomBytes } from 'node:crypto';
import type { Logger } from './logger.js';

const REPEAT_WINDOW_MS = 10 * 60_000;

interface Repeated {
  count: number;
  timer: NodeJS.Timeout;
}

/** Logs unexpected errors and alerts the developer once per error, then once with a repeat count. */
export class ErrorReporter {
  private readonly recent = new Map<string, Repeated>();

  constructor(
    private readonly logger: Logger,
    private readonly alert: ((text: string) => Promise<void>) | undefined,
  ) {}

  /** Returns the reference shown to the user, to find the log line later. */
  report(error: unknown, context: Record<string, unknown>): string {
    const reference = randomBytes(4).toString('hex');
    this.logger.error({ err: error, reference, ...context }, 'unexpected error');
    if (this.alert) this.sendAlert(summarize(error), reference);
    return reference;
  }

  private sendAlert(summary: string, reference: string): void {
    const seen = this.recent.get(summary);
    if (seen) {
      seen.count += 1;
      return;
    }
    const timer = setTimeout(() => {
      const count = this.recent.get(summary)?.count ?? 0;
      this.recent.delete(summary);
      if (count > 0) this.send(`${summary}\n+${count} (10m)`);
    }, REPEAT_WINDOW_MS);
    timer.unref();
    this.recent.set(summary, { count: 0, timer });
    this.send(`${summary}\nref: ${reference}`);
  }

  private send(text: string): void {
    this.alert?.(text).catch((error: unknown) => {
      this.logger.warn({ err: error }, 'could not send the alert');
    });
  }
}

/** First line only: database errors list query parameters on the next lines. */
function summarize(error: unknown): string {
  if (!(error instanceof Error)) return 'Unknown error';
  return `${error.name}: ${error.message.split('\n')[0]}`.slice(0, 300);
}
