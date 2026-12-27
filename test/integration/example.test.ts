import { expect, it } from 'vitest';
import { find, setupBots } from '../support/bots.js';
import { ids, textOf } from '../support/fake-discord.js';

const bots = setupBots();

it('counts every press, also when several come at once', async () => {
  await bots.createBot().start();
  const answer = await bots.discord.command('example');
  expect(Object.keys(answer.files)).toHaveLength(1);
  const press = find(answer, 'example:add');
  await Promise.all([1, 2, 3].map(() => bots.discord.press(press, ids.member)));
  expect(await bots.query('SELECT value FROM example_counts')).toEqual([{ value: 3 }]);
});

it('changes the title from its page, and refuses an outdated one', async () => {
  await bots.configure('example', { title: 'قديم' });
  await bots.createBot().start();
  const page = await bots.discord.press('example:page:');
  expect(textOf(page)).toContain('قديم');
  const modal = await bots.discord.press(find(page, 'example:title'));
  const { custom_id: id } = modal.body.data;
  expect(textOf(await bots.discord.submit(id, 'جديد'))).toContain('جديد');
  expect(textOf(await bots.discord.submit(id, 'متأخر'))).toContain('عدّل شخص آخر');
  expect(textOf(await bots.discord.command('example'))).toContain('جديد');
});
