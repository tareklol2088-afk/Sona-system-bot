import { Client, GatewayIntentBits, Events, type Guild } from 'discord.js';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  createPublicRole,
  deletePublicRole,
  placeBelowBot,
  rolesLeft,
} from '../../src/modules/roles/module.js';
import { FakeDiscord, ids } from '../support/fake-discord.js';

let discord: FakeDiscord;
let client: Client;
let guild: Guild;

beforeEach(async () => {
  discord = await FakeDiscord.start();
  client = new Client({ intents: [GatewayIntentBits.Guilds], rest: { api: discord.apiUrl } });
  const ready = new Promise((resolve) => client.once(Events.ClientReady, resolve));
  await client.login('fake');
  await ready;
  guild = client.guilds.cache.get(ids.guild) as Guild;
});
afterEach(async () => {
  await client.destroy();
  await discord.stop();
});

/** From the top of the list, as Discord has it. */
const order = () =>
  [...discord.roles.values()].sort((a, b) => b.position - a.position).map(({ id }) => id);

it('makes roles without permissions, right below the bot and in order', async () => {
  const before = order();
  const first = await createPublicRole(guild, { name: 'أحمر', color: '#FF0000' }, 'test');
  const second = await createPublicRole(guild, { name: 'أزرق', color: '#0000FF' }, 'test');
  expect(discord.roles.get(first.id)).toMatchObject({ name: 'أحمر', permissions: '0' });
  expect(discord.roles.get(first.id)?.colors.primary_color).toBe(0xff0000);

  await placeBelowBot(guild, [first.id, second.id]);
  const after = order();
  const bot = after.indexOf(ids.botRole);
  expect(after.slice(bot + 1, bot + 3)).toEqual([first.id, second.id]);
  expect(after.filter((id) => id !== first.id && id !== second.id)).toEqual(before);
});

it('deletes a role, also when it is gone already', async () => {
  const free = rolesLeft(guild);
  const { id } = await createPublicRole(guild, { name: 'a', color: '#123456' }, 'test');
  expect(rolesLeft(guild)).toBe(free - 1);
  await deletePublicRole(guild, id, 'test');
  expect(discord.roles.has(id)).toBe(false);
  await expect(deletePublicRole(guild, id, 'test')).resolves.toBeUndefined();
});

it('explains a refusal of Discord', async () => {
  discord.fail(/POST .*\/roles$/, 403, 50013);
  const making = createPublicRole(guild, { name: 'a', color: '#123456' }, 'test');
  await expect(making).rejects.toMatchObject({ key: 'discord.forbidden' });
});
