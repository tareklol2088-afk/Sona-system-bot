import { expect, it, vi } from 'vitest';
import { find, setupBots } from '../support/bots.js';
import { ids, textOf } from '../support/fake-discord.js';
import { palettes } from '../../src/modules/colors/palettes.js';
import { InteractionResponseType } from 'discord.js';
import { WorkerThread } from '../../src/worker/worker-thread.js';

const bots = setupBots();
const page = () => bots.discord.press('colors:page:');
const action = async (key: string) => find(await page(), 'colors:' + key + ':');
const preview = async (key = 'soft') => bots.discord.select(await action('set'), [key]);
const confirm = async () => find(await preview(), 'colors:confirm');
const memberCounts = () => bots.discord.requests(/GET .*\/roles\/member-counts$/);
const firstColor = Number('0x' + palettes.soft[0].slice(1));
const pick = (value: number) =>
  bots.discord.command('color', [{ name: 'number', type: 4, value }], ids.member);
const picture = () => bots.discord.command('colors', [], ids.member);
const creates = () => bots.discord.requests(/POST .*\/roles$/);
const state = async () => (await bots.query('SELECT * FROM color_state'))[0];
async function wait(stage = 'idle') {
  await vi.waitFor(async () => expect((await state())?.stage).toBe(stage), { timeout: 8000 });
}
async function apply() {
  await bots.discord.press(await confirm());
  await wait();
}
function paint(id: string, color: number) {
  const role = bots.discord.roles.get(id);
  if (!role) throw new Error('Missing role');
  role.colors = { ...role.colors, primary_color: color };
  role.color = color;
}
// The fake resolves built-in roles from its static fixtures. Use a guild-specific role.
const manual = String(BigInt(ids.plainRole) * 2n);
function staffRole(color: number, name?: string) {
  const d = bots.discord;
  const original = d.roles.get(ids.plainRole);
  if (!original) throw new Error('Missing role');
  d.roles.delete(ids.plainRole);
  d.roles.set(manual, { ...original, id: manual, name: name ?? original.name });
  d.members.set(ids.target, { roles: [manual] });
  paint(manual, color);
}
const add = async (id: string) => bots.discord.select(await action('add'), [id], 'Role');

it('requires staff, confirms before creating, ignores double clicks and orders once', async () => {
  const d = bots.discord;
  await bots.createBot().start();
  expect(textOf(await picture())).toContain('لا توجد');
  expect(textOf(await pick(1))).toContain('لا توجد');
  expect(textOf(await d.press('colors:page:', ids.member))).toContain('إدارة السيرفر');
  const id = await confirm();
  expect(creates()).toHaveLength(0);
  await d.press(id, ids.member);
  expect(creates()).toHaveLength(0);
  await Promise.all([d.press(id), d.press(id)]);
  await wait();
  expect(creates()).toHaveLength(20);
  expect(d.requests(/PATCH .*\/roles$/)).toHaveLength(1);
  const ordered = [...d.roles.values()].sort((a, b) => b.position - a.position);
  const start = ordered.findIndex((r) => r.id === ids.botRole) + 1;
  const made = ordered.slice(start, start + 20);
  expect(made.map((r) => r.colors.primary_color)).toEqual(
    palettes.soft.map((h) => parseInt(h.slice(1), 16)),
  );
  expect(made.every((r) => r.permissions === '0')).toBe(true);
  expect((await state())?.roles).toEqual(made.map((r) => ({ id: r.id, owned: true })));
  expect(textOf(await pick(21))).toContain('غير موجود');
  expect(textOf(await pick(3))).toContain('رقم 3');
  await pick(7);
  expect(d.members.get(ids.member)?.roles).toEqual([made[6]?.id]);
  expect(d.requests(/PATCH .*\/members\/\d+$/)).toHaveLength(1);
  await apply();
  expect(creates()).toHaveLength(20);
  expect(d.requests(/PATCH .*\/roles$/)).toHaveLength(1);
  expect(d.members.get(ids.member)?.roles).toEqual([made[6]?.id]);
  expect(made.map((r) => r.name)).toEqual(palettes.soft.map((_, i) => 'لون ' + (i + 1)));
  await Promise.all([pick(3), pick(4)]);
  expect(d.members.get(ids.member)?.roles).toHaveLength(1);
  await pick(0);
  expect(d.members.get(ids.member)?.roles).toEqual([]);
});

it('keeps staff roles, counts role assignments and replaces only owned roles', async () => {
  const d = bots.discord;
  staffRole(0xb88967);
  paint(ids.topRole, 0x777777);
  d.members.set(ids.member, { roles: [ids.topRole] });
  await bots.createBot().start();
  await add(manual);
  expect(textOf(await add(manual))).toContain('بالفعل');
  expect(textOf(await pick(1))).toContain('أعلى');
  await apply();
  expect(d.roles.has(manual)).toBe(true);
  await pick(2);
  const selected = [...d.roles.values()].filter((r) => /^لون [12]$/.test(r.name));
  d.members.set(ids.member, { roles: selected.map((r) => r.id) });
  const review = await preview('earth');
  expect(textOf(review)).toContain('سيُزال 20');
  expect(textOf(review)).toContain('الرولات 2');
  await d.press(find(review, 'colors:confirm'));
  await wait();
  expect(memberCounts()).toHaveLength(1);
  expect(d.requests(/GET .*\/members$/)).toHaveLength(0);
  expect(d.roles.size).toBe(28);
  expect(d.requests(/DELETE .*\/guilds\/\d+\/roles\/\d+$/)).toHaveLength(20);
  const all = await d.press(await action('all'));
  expect(textOf(all)).toContain('سيُزال 21');
  await d.press(find(all, 'colors:confirm'));
  await wait();
  expect(d.roles.has(manual)).toBe(true);
  expect(d.roles.size).toBe(8);
  expect(textOf(await picture())).toContain('لا توجد');
});

it('stops after a slow request, checkpoints it and resumes after restarting', async () => {
  const d = bots.discord;
  staffRole(0xb88967);
  const bot = bots.createBot();
  await bot.start();
  await add(manual);
  const id = await confirm();
  const release = d.hold(/POST .*\/roles$/);
  try {
    const running = await d.press(id);
    await vi.waitFor(() => expect(creates()).toHaveLength(1));
    const board = await picture();
    expect(board.files['colors.png']).toBeTruthy();
    expect(textOf(board)).toContain('لاختيار لون: `/color 5`\nلإزالة لونك: `/color 0`');
    expect(textOf(await pick(1))).toContain('يجري');
    await d.press(find(running, 'colors:stop'));
  } finally {
    release();
  }
  await wait('paused');
  expect((await state())?.roles).toHaveLength(2);
  await bot.stop();
  await bots.createBot().start();
  await d.press(await action('resume'));
  await wait();
  expect(creates()).toHaveLength(20);
});

function fillRoles(limit: number) {
  const d = bots.discord;
  const sample = d.roles.get(ids.plainRole);
  if (!sample) throw new Error('Missing role');
  while (d.roles.size < limit) {
    const id = String(BigInt(ids.plainRole) + BigInt(d.roles.size));
    d.roles.set(id, { ...sample, id, position: d.roles.size });
  }
}

it('refuses a full server before applying', async () => {
  fillRoles(231);
  await bots.createBot().start();
  expect(textOf(await preview())).toContain('19');
  expect(creates()).toHaveLength(0);
});

it('invalidates cached pictures after title edits and role deletion', async () => {
  const d = bots.discord;
  const draw = vi.spyOn(WorkerThread.prototype, 'run');
  try {
    await bots.createBot().start();
    await apply();
    const before = await picture();
    expect(before.files['colors.png']).toBeTruthy();
    await picture();
    const draws = () => draw.mock.calls.filter(([key]) => key === 'colorsCard').length;
    expect(draws()).toBe(2);
    const modal = await d.press(await action('title'));
    await d.submit(modal.body.data.custom_id, 'أسماء الأعضاء');
    expect((await picture()).files).not.toEqual(before.files);
    const role = [...d.roles.values()].find((r) => r.colors.primary_color === firstColor);
    if (!role) throw new Error('Missing color');
    d.deleteRole(role.id);
    await vi.waitFor(async () => expect((await state())?.roles).toHaveLength(19));
    await picture();
    expect(draws()).toBe(4);
    expect(textOf(await pick(20))).toContain('غير موجود');
  } finally {
    draw.mockRestore();
  }
});
it('recovers an interrupted POST and ignores an unrelated old matching role', async () => {
  const d = bots.discord;
  staffRole(firstColor, 'لون 1');
  const bot = bots.createBot();
  await bot.start();
  const release = d.hold(/POST .*\/roles$/);
  let pending;
  try {
    await d.press(await confirm());
    await vi.waitFor(() => expect(creates()).toHaveLength(1));
    pending = (await state())?.plan;
  } finally {
    release();
  }
  await wait();
  await bot.stop();
  const first = (await state())?.roles as { id: string }[];
  for (const role of first.slice(1)) d.roles.delete(role.id);
  // Restore the last durable checkpoint just before the first HTTP response.
  await bots.query("UPDATE color_state SET stage='running',plan=$1,roles='[]'", [pending]);
  await bots.createBot().start();
  await wait();
  expect(d.roles.size).toBe(28);
  expect(creates()).toHaveLength(39);
  expect((await state())?.roles).toContainEqual(first[0]);
  expect((await state())?.roles).not.toContainEqual({ id: manual, owned: true });
  expect(d.roles.has(manual)).toBe(true);
});

it('blocks unsafe roles and handles a refused request without a retry loop', async () => {
  const d = bots.discord;
  staffRole(0x896755);
  await bots.createBot().start();
  expect(textOf(await add(manual))).toContain('أوضح');
  await add(ids.modRole);
  expect((await state())?.roles).toEqual([]);
  d.fail(/POST .*\/roles$/, 403, 50013);
  await d.press(await confirm());
  await wait('paused');
  expect(textOf(await page())).toContain('صلاحية');
  expect(creates()).toHaveLength(1);
  await d.press(await action('resume'));
  await wait();
  expect(d.roles.size).toBe(28);
  d.setPermissions(ids.botRole, 0n);
  await vi.waitFor(async () => expect(textOf(await pick(1))).toContain('الرولات'));
  expect(d.members.get(ids.member)?.roles).toEqual([]);
});

it('keeps an existing color, supports aliases and confirms removing one', async () => {
  const d = bots.discord;
  staffRole(firstColor);
  await bots.configure('aliases', { cooldownSeconds: 0 });
  await bots.createBot().start();
  await add(manual);
  await apply();
  expect(creates()).toHaveLength(19);
  const count = d.replies().length;
  d.message('الوان');
  await vi.waitFor(() =>
    expect(
      d
        .replies()
        .slice(count)
        .some((r) => r.files['colors.png']),
    ).toBe(true),
  );
  d.message('لون ١');
  await vi.waitFor(() => expect(d.members.get(ids.member)?.roles).toEqual([manual]));
  const modal = await d.press(await action('remove'));
  const review = await d.submit(modal.body.data.custom_id, '1');
  expect(textOf(review)).toContain('الرولات 2');
  d.message('لون ٠');
  await vi.waitFor(() => expect(d.members.get(ids.member)?.roles).toEqual([]));
  await d.press(find(review, 'colors:confirm'));
  expect(memberCounts()).toHaveLength(1);
  await wait();
  expect(d.roles.has(manual)).toBe(true);
  expect((await state())?.roles).toHaveLength(19);
});
it('uses the settings fields, validates title color and rejects a stale title', async () => {
  const d = bots.discord;
  await bots.createBot().start();
  await apply();
  const open = () => d.press('settings:open:module.colors');
  const initial = await picture();
  const title = await d.press(await action('title'));
  const ink = await d.press(await action('ink'));
  expect(textOf(await d.submit(ink.body.data.custom_id, 'wrong'))).toContain('#B79BFF');
  await d.submit(ink.body.data.custom_id, '#FF0011');
  const red = await picture();
  expect(red.files).not.toEqual(initial.files);
  expect(textOf(await d.submit(title.body.data.custom_id, 'قديم'))).toContain('عدّل شخص آخر');
  await d.select(find(await open(), '.shape'), ['circle']);
  const circle = await picture();
  expect(circle.files).not.toEqual(red.files);
  await d.select(find(await open(), '.background'), ['clear']);
  expect((await picture()).files).not.toEqual(circle.files);
});

it('does not replace a set on a cancelled or stale confirmation', async () => {
  const d = bots.discord;
  await bots.createBot().start();
  await apply();
  const old = await preview('cool');
  await d.press(find(old, 'colors:cancel'));
  await d.press(find(old, 'colors:confirm'));
  expect(d.requests(/DELETE .*\/roles\//)).toHaveLength(0);
  expect(creates()).toHaveLength(20);
});

it('rechecks capacity before confirming, including the roles to be replaced', async () => {
  fillRoles(230);
  const d = bots.discord;
  await bots.createBot().start();
  await apply();
  expect(d.roles.size).toBe(250);
  const release = d.hold(/GET .*\/roles\/member-counts$/);
  const pending = preview('cool');
  const deferred = () =>
    d
      .requests(/POST .*\/interactions\//)
      .some(({ body }) => body.type === InteractionResponseType.DeferredMessageUpdate);
  await vi.waitFor(() => expect(deferred()).toBe(true), { timeout: 4000 }).finally(release);
  expect(textOf(await pending)).toContain('سيُزال 20');
});
