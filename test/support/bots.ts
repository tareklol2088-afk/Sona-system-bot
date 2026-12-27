import pg from 'pg';
import { pino } from 'pino';
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';
import { Bot, type BotOptions } from '../../src/app.js';
import { createTestDatabase } from './database.js';
import { customIds, FakeDiscord, ids, type RestCall } from './fake-discord.js';

export const quiet = () => new Promise((resolve) => setTimeout(resolve, 250));

export function find(call: RestCall, part: string): string {
  const id = customIds(call).find((candidate) => candidate.includes(part));
  if (!id) throw new Error(`No component ${part} in ${customIds(call).join(', ')}`);
  return id;
}

/** A clean database and a fake Discord for each test. A test fails if the bot logs any error. */
export function setupBots() {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let bots: Bot[] = [];
  const onFatal = vi.fn<(error: Error) => void>();
  const harness = {
    discord: undefined as unknown as FakeDiscord,
    errors: [] as string[],
    onFatal,
    async query(text: string, values: unknown[] = []): Promise<Record<string, unknown>[]> {
      const client = new pg.Client({ connectionString: database.url });
      await client.connect();
      const result = await client.query(text, values);
      await client.end();
      return result.rows as Record<string, unknown>[];
    },
    /** Turns a module on with these settings. Call it before the bot starts. */
    async configure(module: string, config: Record<string, unknown>): Promise<void> {
      await harness.query('INSERT INTO guilds (id) VALUES ($1) ON CONFLICT DO NOTHING', [
        ids.guild,
      ]);
      await harness.query(
        `INSERT INTO module_settings (guild_id, module, enabled, config, config_version, updated_by)
         VALUES ($1, $2, true, $3, 1, $4)`,
        [ids.guild, module, JSON.stringify(config), ids.admin],
      );
    },
    createBot(env: Partial<BotOptions['env']> = {}): Bot {
      const bot = new Bot({
        env: {
          DISCORD_TOKEN: 'fake',
          DATABASE_URL: database.url,
          PORT: 0,
          LOG_LEVEL: 'error',
          ALERT_WEBHOOK_URL: `https://discord.com/api/webhooks/600000000000000001/${'x'.repeat(68)}`,
          ...env,
        },
        logger: pino({ level: 'error' }, { write: (line) => void harness.errors.push(line) }),
        onFatal,
        clientOptions: { rest: { api: harness.discord.apiUrl, cdn: harness.discord.cdnUrl } },
        lockRetryMs: 50,
        sweepMs: 50,
        pace: { auditMs: 80, batchMs: 40 },
      });
      bots.push(bot);
      return bot;
    },
  };

  beforeAll(async () => {
    database = await createTestDatabase();
  });
  beforeEach(async () => {
    harness.discord = await FakeDiscord.start();
    await harness.query('TRUNCATE guilds CASCADE');
  });
  afterEach(async () => {
    await Promise.all(bots.map((bot) => bot.stop()));
    bots = [];
    onFatal.mockReset();
    await harness.discord.stop();
    expect(harness.errors.splice(0)).toEqual([]);
  });
  afterAll(() => database.drop());
  return harness;
}
