import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ErrorReporter } from './error-reporter.js';
import { createLogger } from './logger.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('alerts once per error, then once with the repeat count', () => {
  const alert = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
  const reporter = new ErrorReporter(createLogger('silent'), alert);
  const error = new Error('query failed\nparams: secret');
  for (let i = 0; i < 5; i += 1) reporter.report(error, {});
  reporter.report(new Error('another'), {});
  expect(alert).toHaveBeenCalledTimes(2);

  vi.advanceTimersByTime(10 * 60_000);
  expect(alert).toHaveBeenCalledTimes(3);
  expect(alert.mock.lastCall?.[0]).toContain('+4');
  expect(alert.mock.calls.flat().join()).not.toContain('secret');
});
