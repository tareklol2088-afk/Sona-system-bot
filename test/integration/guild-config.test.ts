import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pg from 'pg';
import { openDatabase } from '../../src/core/database.js';
import { loadEnv } from '../../src/core/env.js';
import { GuildConfigRepository } from '../../src/core/guild-config/repository.js';
import type { SettingsChange } from '../../src/core/guild-config/service.js';
import { GuildConfigService } from '../../src/core/guild-config/service.js';
import { createLogger } from '../../src/core/logger.js';
import { createClient } from '../../src/discord/client.js';
import { Registry } from '../../src/discord/registry.js';
import { runMigrations } from '../../src/migrate.js';
import { createModules } from '../../src/modules/index.js';
import { WorkerThread } from '../../src/worker/worker-thread.js';
import { createTestDatabase } from '../support/database.js';

const logger = createLogger('silent');
const actor = '500000000000000001';
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let connection: ReturnType<typeof openDatabase>;
let repository: GuildConfigRepository;
let service: GuildConfigService;
let guild: string;
const changes: SettingsChange[] = [];
let guildCounter = 9223372036854770000n; // near the bigint limit: IDs must survive as strings

const query = async (text: string, values: unknown[] = []) =>
  (await connection.pool.query(text, values)).rows as Record<string, unknown>[];

beforeAll(async () => {
  database = await createTestDatabase();
  connection = openDatabase(database.url, logger);
  repository = new GuildConfigRepository(connection.db);
});
beforeEach(() => {
  const { db } = connection;
  const env = loadEnv({
    DISCORD_TOKEN: 'fake',
    DATABASE_URL: database.url,
  });
  const registry = new Registry(
    createModules({
      ...{ client: createClient(), db, env, logger },
      worker: new WorkerThread(logger),
      pace: { auditMs: 0, batchMs: 0 },
    }),
  );
  service = new GuildConfigService(
    repository,
    registry.moduleSettings(),
    registry.builtInAliases,
    logger,
    (change) => changes.push(change),
  );
  guild = String((guildCounter += 1n));
});
afterAll(async () => {
  await connection.pool.end();
  await database.drop();
});

it('migrates again without changes', async () => {
  await expect(runMigrations(database.url)).resolves.toBeUndefined();
});

describe('module settings', () => {
  it('starts from the defaults and saves changes with an audit row', async () => {
    const before = (await service.get(guild)).modules.get('aliases');
    expect(before).toMatchObject({ enabled: true, revision: 0, config: { cooldownSeconds: 2 } });

    await service.updateModule(guild, actor, 'aliases', 0, { config: { cooldownSeconds: 9 } });
    await service.updateModule(guild, actor, 'aliases', 1, { enabled: false });

    const after = (await service.get(guild)).modules.get('aliases');
    expect(after).toMatchObject({ enabled: false, revision: 2, config: { cooldownSeconds: 9 } });
    const audit = await query(
      'SELECT actor_id, subject, before, after FROM settings_audit WHERE guild_id = $1 ORDER BY id',
      [guild],
    );
    expect(audit).toHaveLength(2);
    expect(audit[0]).toMatchObject({
      actor_id: actor,
      subject: 'module:aliases',
      before: { config: { cooldownSeconds: 2 } },
      after: { config: { cooldownSeconds: 9 } },
    });
  });

  it('lets only one of many simultaneous edits win, and audits only that one', async () => {
    await service.get(guild);
    const edits = Array.from({ length: 10 }, (_, index) =>
      service.updateModule(guild, actor, 'aliases', 0, { config: { cooldownSeconds: index } }),
    );
    const results = await Promise.allSettled(edits);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected')?.reason).toMatchObject({
      key: 'settings.conflict',
    });
    expect(await query('SELECT 1 FROM settings_audit WHERE guild_id = $1', [guild])).toHaveLength(
      1,
    );
  });

  it('rejects values outside the schema', async () => {
    await service.get(guild);
    const save = service.updateModule(guild, actor, 'aliases', 0, {
      config: { cooldownSeconds: -1 },
    });
    await expect(save).rejects.toThrow();
    expect(await query('SELECT 1 FROM module_settings WHERE guild_id = $1', [guild])).toEqual([]);
  });

  it('turns a module off when its stored settings are damaged', async () => {
    await service.get(guild);
    await query(
      `INSERT INTO module_settings (guild_id, module, enabled, config, config_version, updated_by)
       VALUES ($1, 'aliases', true, '{"cooldownSeconds":"x"}', 1, $2)`,
      [guild, actor],
    );
    service.invalidate(guild);
    expect((await service.get(guild)).modules.get('aliases')?.enabled).toBe(false);
  });
});

describe('guild settings', () => {
  it('saves the time zone and rejects an unknown one', async () => {
    await service.get(guild);
    await service.updateGuild(guild, actor, { timezone: 'Asia/Riyadh' });
    await expect(
      service.updateGuild(guild, actor, { timezone: 'Mars/Base' }),
    ).rejects.toMatchObject({ key: 'settings.timezone.invalid' });
    expect(await service.get(guild)).toMatchObject({ timezone: 'Asia/Riyadh', guildId: guild });
  });
});

describe('command rules', () => {
  it('replaces one list, leaves the others, and moves a role between allow and deny', async () => {
    await service.get(guild);
    const types = ['role', 'user'] as const;
    const role = { type: 'role' as const, id: '1' };
    await service.replaceRules(
      guild,
      actor,
      'ping',
      'deny',
      ['channel'],
      [{ type: 'channel', id: '7' }],
    );
    await service.replaceRules(guild, actor, 'ping', 'allow', types, [role]);
    await service.replaceRules(guild, actor, 'ping', 'deny', types, [role]);
    const rules = (await service.get(guild)).rules.map((r) => `${r.effect}:${r.subjectType}`);
    expect(rules.sort()).toEqual(['deny:channel', 'deny:role']);
  });
});

it('keeps the words that a server added or turned off before', async () => {
  await service.get(guild);
  await query(
    `INSERT INTO command_aliases (guild_id, alias, command, disabled)
     VALUES ($1, 'سرعه', 'ping', false), ($1, 'بنج', 'ping', true)`,
    [guild],
  );
  await service.updateGuild(guild, actor, { locale: 'en' });
  const { aliases } = await service.get(guild);
  expect(aliases.get('سرعه')?.command).toBe('ping');
  expect(aliases.has('بنج')).toBe(false);
});

it('records guilds joined and left while the bot was offline', async () => {
  const [first, second] = [guild, String((guildCounter += 1n))];
  await repository.syncGuilds([first, second]);
  await repository.syncGuilds([second]);
  const rows = await query('SELECT id FROM guilds WHERE left_at IS NULL');
  expect(rows).toEqual([{ id: second }]);
  await repository.syncGuilds([]);
  expect(await query('SELECT id FROM guilds WHERE left_at IS NULL')).toEqual([]);
});

it('deletes only old audit rows', async () => {
  await service.get(guild);
  await service.updateGuild(guild, actor, { locale: 'en' });
  await query(
    `INSERT INTO settings_audit (guild_id, actor_id, subject, created_at)
     VALUES ($1, $2, 'old', now() - interval '200 days')`,
    [guild, actor],
  );
  await repository.deleteAuditBefore(new Date(Date.now() - 180 * 86_400_000));
  expect(await query('SELECT subject FROM settings_audit WHERE guild_id = $1', [guild])).toEqual([
    { subject: 'guild' },
  ]);
});

it('finds settings through the primary keys', async () => {
  const client = new pg.Client({ connectionString: database.url });
  await client.connect();
  await client.query('SET enable_seqscan = off');
  for (const table of ['module_settings', 'command_rules', 'command_aliases']) {
    const plan = await client.query(`EXPLAIN SELECT * FROM ${table} WHERE guild_id = 1`);
    expect(JSON.stringify(plan.rows), table).toContain(`${table}_guild_id`);
  }
  await client.end();
});
