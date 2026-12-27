import { Bot } from './app.js';
import { loadEnv } from './core/env.js';
import { createLogger } from './core/logger.js';

const FORCED_EXIT_MS = 9_500;

const env = loadEnv(process.env);
const logger = createLogger(env.LOG_LEVEL);

const bot = new Bot({
  env,
  logger,
  onFatal: (error) => {
    logger.fatal({ err: error }, 'stopping: the host should restart the bot');
    process.exit(1);
  },
});

function shutdown(signal: NodeJS.Signals): void {
  logger.info({ signal }, 'stopping');
  setTimeout(() => {
    logger.error('stop took too long, exiting now');
    process.exit(1);
  }, FORCED_EXIT_MS).unref();
  bot.stop().then(
    () => process.exit(0),
    (error: unknown) => {
      logger.error({ err: error }, 'stop failed');
      process.exit(1);
    },
  );
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

try {
  await bot.start();
} catch (error) {
  logger.fatal({ err: error }, 'could not start');
  process.exit(1);
}
