import { MessageFlags } from 'discord.js';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Bot } from '../../src/app.js';
import { quiet, setupBots } from '../support/bots.js';
import { waitFor } from '../support/database.js';
import { ids, textOf } from '../support/fake-discord.js';

const bots = setupBots();

async function health(bot: Bot) {
  const response = await fetch(`http://127.0.0.1:${bot.port}/healthz`);
  return { status: response.status, body: (await response.json()) as { state: string } };
}

describe('running', () => {
  it('registers commands with Arabic text and English translations', async () => {
    await bots.createBot().start();
    const call = bots.discord.calls.find(({ method }) => method === 'PUT');
    const names = call?.body.map((command: { name: string }) => command.name).sort();
    expect(names).toEqual(expect.arrayContaining(['prefix', 'ping', 'settings']));
    for (const command of call?.body ?? []) {
      // The menu of a message shows only a name.
      if (command.type === 3) {
        expect(command.name).toMatch(/[\u0600-\u06FF]/);
        expect(command.name_localizations['en-US']).toBeTruthy();
        continue;
      }
      expect(command.description).toMatch(/[\u0600-\u06FF]/);
      expect(command.description_localizations['en-US']).toBeTruthy();
    }
  });

  it('answers once when two instances run, and the second takes over', async () => {
    const first = bots.createBot();
    const second = bots.createBot();
    await first.start();
    const secondOnline = second.start();
    await waitFor(async () => second.port > 0);
    await quiet();
    expect(await health(second)).toMatchObject({ status: 200, body: { state: 'standby' } });
    expect(bots.discord.connections).toBe(1);

    bots.discord.message('بنج');
    await waitFor(() => bots.discord.replies().length > 0);
    await quiet();
    expect(bots.discord.replies()).toHaveLength(1);

    await first.stop();
    await secondOnline;
    expect(await health(second)).toMatchObject({ status: 200, body: { state: 'ready' } });
    bots.discord.message('بنج');
    await waitFor(() => bots.discord.replies().length > 1);
    await quiet();
    expect(bots.discord.replies()).toHaveLength(2);
  });

  it('leaves Discord at once when it loses the lock', async () => {
    await bots.createBot().start();
    await bots.query(
      `SELECT pg_terminate_backend(pid) FROM pg_locks
       WHERE locktype = 'advisory' AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    );
    await waitFor(() => bots.onFatal.mock.calls.length > 0);
    await waitFor(() => bots.discord.connections === 0);
    bots.discord.message('بنج');
    await quiet();
    expect(bots.discord.replies()).toHaveLength(0);
  });

  it('never logs in when it is stopped during startup', async () => {
    for (const delay of [0, 20, 60, 120, 200]) {
      const bot = bots.createBot();
      const started = bot.start();
      await new Promise((resolve) => setTimeout(resolve, delay));
      await bot.stop();
      await started;
      await waitFor(() => bots.discord.connections === 0);
    }
    await quiet();
    expect(bots.discord.connections).toBe(0);
  });

  it('stops cleanly while still waiting for the lock', async () => {
    await bots.createBot().start();
    const waiting = bots.createBot();
    const started = waiting.start();
    await waitFor(() => waiting.port > 0);
    await waiting.stop();
    await expect(started).resolves.toBeUndefined();
  });
});

describe('commands', () => {
  beforeEach(() => bots.createBot().start());

  it('replies privately with Components V2 and no pings', async () => {
    const { body } = await bots.discord.command('ping');
    expect(body.data.flags).toBe(MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral);
    expect(body.data.content).toBeUndefined();
    expect(body.data.allowed_mentions).toMatchObject({ parse: [] });
  });

  it('does not diagnose the caller in place of someone who left', async () => {
    const gone = '500000000000000009';
    const user = { id: gone, username: 'gone', discriminator: '0', avatar: null };
    const report = await bots.discord.command(
      'diagnose',
      [{ name: 'member', type: 6, value: gone }],
      ids.admin,
      { users: { [gone]: user } },
    );
    expect(textOf(report)).toContain('ليس عضوًا');
  });

  it('refuses a member without the permission, and says which one', async () => {
    expect(textOf(await bots.discord.command('settings', [], ids.member))).toContain(
      'إدارة السيرفر',
    );
    const press = await bots.discord.press('settings:toggle:aliases.0.off', ids.member);
    expect(textOf(press)).toContain('إدارة السيرفر');
    expect(textOf(await bots.discord.command('settings'))).toContain('**الاختصارات** · يعمل');
  });

  it('acknowledges slow work in time, then sends the result', async () => {
    const release = bots.query(
      'BEGIN; LOCK TABLE guilds IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(3); COMMIT',
    );
    await quiet();
    // After the lock, so that nothing can load the settings again before the command.
    await bots.query(`SELECT pg_notify('settings_changed', '${ids.guild}')`);
    await quiet();
    const result = await bots.discord.command('ping');
    const first = bots.discord.calls.find(({ path }) => path.startsWith('/interactions/'));
    expect(first?.body).toMatchObject({ type: 5, data: { flags: MessageFlags.Ephemeral } });
    await release;
    expect(result.method).toBe('PATCH');
    expect(textOf(result)).toContain('حالة البوت');
  });

  it('gives a reference number for an unknown button', async () => {
    expect(textOf(await bots.discord.press('old:button:1'))).toMatch(/`[0-9a-f]{8}`/);
    expect(bots.errors.splice(0)).toHaveLength(1);
    const isAlert = ({ path }: { path: string }) =>
      path.startsWith('/webhooks/600000000000000001/');
    await waitFor(() => bots.discord.calls.some(isAlert));
    const alert = bots.discord.calls.find(isAlert);
    expect(alert).toMatchObject({ query: expect.stringContaining('with_components=true') });
  });
});
