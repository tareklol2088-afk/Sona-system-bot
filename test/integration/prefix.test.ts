import { beforeEach, describe, expect, it } from 'vitest';
import { find, quiet, setupBots } from '../support/bots.js';
import { waitFor } from '../support/database.js';
import { ids, textOf, type RestCall } from '../support/fake-discord.js';

const bots = setupBots();
const { admin } = ids;

/** Sends a message and waits for the answer of the bot. */
async function say(content: string, author: string = admin): Promise<string> {
  const before = bots.discord.replies().length;
  bots.discord.message(content, author);
  await waitFor(() => bots.discord.replies().length > before);
  return textOf(bots.discord.replies().at(-1) as RestCall);
}

async function expectSilence(content: string, author: string = admin): Promise<void> {
  const before = bots.discord.replies().length;
  bots.discord.message(content, author);
  await quiet();
  expect(bots.discord.replies()).toHaveLength(before);
}

beforeEach(async () => {
  // Every message of a test comes at once.
  await bots.query(`INSERT INTO guilds (id) VALUES ($1)`, [ids.guild]);
  await bots.query(
    `INSERT INTO module_settings (guild_id, module, enabled, config, config_version, updated_by)
     VALUES ($1, 'aliases', true, '{"cooldownSeconds": 0}', 1, $2)`,
    [ids.guild, admin],
  );
  await bots.createBot().start();
});

describe('the prefix', () => {
  it('runs a command by its name and by its Arabic word', async () => {
    expect(await say('!ping')).toContain('حالة البوت');
    expect(await say('!PING')).toContain('حالة البوت');
    expect(await say('!بنج')).toContain('حالة البوت');
    expect(await say('بنج')).toContain('حالة البوت');
  });

  it('ignores anything that is not a command', async () => {
    await expectSilence('!!!');
    await expectSilence('! ping');
    await expectSilence('!unknown thing');
  });
});

describe('/prefix', () => {
  const change = (value: string, author: string = admin) =>
    bots.discord.command('prefix', [{ name: 'new', type: 3, value }], author);

  it('shows the prefix, and changes it at once', async () => {
    expect(textOf(await bots.discord.command('prefix'))).toContain('`!`');
    expect(textOf(await change('$'))).toContain('`$`');
    expect(await say('$ping')).toContain('حالة البوت');
    await expectSilence('!ping');
    expect(await say('$prefix ?')).toContain('`?`');
    expect(await say('?ping')).toContain('حالة البوت');
  });

  it('refuses one that would start normal talk, and members without the permission', async () => {
    for (const bad of ['a', 'بوت', '`', '<@', '/', 'a b!']) {
      expect(textOf(await change(bad)), bad).toContain('رمز واحد على الأقل');
    }
    await change('$', ids.member);
    expect(await say('!ping')).toContain('حالة البوت');
  });
});

it('stops with the module, together with the Arabic words', async () => {
  const page = await bots.discord.select('settings:open:', ['module.aliases']);
  await bots.discord.press(find(page, 'settings:toggle:aliases'));
  await expectSilence('!ping');
  await expectSilence('بنج');
});
