import { beforeEach, describe, expect, it } from 'vitest';
import { find, quiet, setupBots } from '../support/bots.js';
import { waitFor } from '../support/database.js';
import { ids, textOf } from '../support/fake-discord.js';

const bots = setupBots();

describe('settings panel', () => {
  beforeEach(() => bots.createBot().start());

  it('changes the language at once, without a restart', async () => {
    const page = await bots.discord.select('settings:open:', ['guild']);
    const saved = await bots.discord.select(find(page, 'locale'), ['en']);
    expect(textOf(saved)).toContain('Saved.');
    expect(textOf(await bots.discord.command('ping'))).toContain('Bot status');
  });

  it('edits a number through a modal, and explains a wrong one', async () => {
    const page = await bots.discord.select('settings:open:', ['module.aliases']);
    const modal = await bots.discord.press(find(page, 'cooldownSeconds'));
    expect(modal.body.type).toBe(9);
    const wrong = await bots.discord.submit(modal.body.data.custom_id, '500');
    expect(textOf(wrong)).toContain('من 0 إلى 60');
    const saved = await bots.discord.submit(modal.body.data.custom_id, '٥');
    expect(textOf(saved)).toContain('**5**');
  });

  it('refuses an edit from an outdated page and shows the current values', async () => {
    const page = await bots.discord.select('settings:open:', ['module.aliases']);
    const toggle = find(page, 'toggle');
    expect(textOf(await bots.discord.press(toggle))).toContain('متوقف');
    const stale = await bots.discord.press(toggle);
    expect(textOf(stale)).toContain('عدّل شخص آخر');
    expect(find(stale, 'toggle')).toBe('settings:toggle:aliases.1.on');
  });

  it('applies command rules to slash commands and explains them in /diagnose', async () => {
    const page = await bots.discord.select('settings:open:', ['rules.ping']);
    await bots.discord.select(find(page, 'deny.channels'), [ids.channel], 'Channel');
    expect(textOf(await bots.discord.command('ping'))).toContain('غير مسموح في هذه القناة');
    const report = await bots.discord.command('diagnose', [
      { name: 'command', type: 3, value: 'ping' },
    ]);
    expect(textOf(report)).toContain('✗ هذا الأمر غير مسموح في هذه القناة.');
    expect(textOf(report)).toContain('✓ الموديول يعمل');
  });

  it('allows a role through the mentionable menu', async () => {
    const page = await bots.discord.select('settings:open:', ['rules.ping']);
    const saved = await bots.discord.select(
      find(page, 'allow.members'),
      [ids.modRole],
      'Mentionable',
    );
    expect(textOf(saved)).toContain('تم الحفظ');
    expect(textOf(await bots.discord.command('ping', [], ids.member))).toContain('غير مسموح لك');
    expect(textOf(await bots.discord.command('ping'))).toContain('حالة البوت');
  });

  it('picks up a change made outside this process', async () => {
    await bots.discord.command('ping');
    await bots.query(`UPDATE guilds SET locale = 'en'`);
    await bots.query(`SELECT pg_notify('settings_changed', $1)`, [ids.guild]);
    await quiet();
    expect(textOf(await bots.discord.command('ping'))).toContain('Bot status');
  });

  it('turns a stopped module on from /diagnose', async () => {
    await bots.discord.press('settings:toggle:info.0.off');
    expect(textOf(await bots.discord.command('ping'))).toContain('الموديول متوقف');
    const report = await bots.discord.command('diagnose');
    await bots.discord.press(find(report, 'toggle:info'));
    expect(textOf(await bots.discord.command('ping'))).toContain('حالة البوت');
  });
});

describe('Arabic aliases', () => {
  beforeEach(() => bots.createBot().start());

  it('runs only when the whole message fits', async () => {
    bots.discord.message('بنج يا جماعة شغال؟');
    await quiet();
    expect(bots.discord.replies()).toHaveLength(0);
    bots.discord.message('بنج');
    await waitFor(() => bots.discord.replies().length === 1);
  });

  it('stays silent where Discord would reject the reply', async () => {
    bots.discord.message('بنج', { author: ids.member, channelId: ids.noHistoryChannel });
    await quiet();
    expect(bots.discord.replies()).toHaveLength(0);
  });

  it('stays silent for a member without the permission', async () => {
    bots.discord.message('فحص');
    await quiet();
    expect(bots.discord.replies()).toHaveLength(0);
    bots.discord.message('فحص', ids.admin);
    await waitFor(() => bots.discord.replies().length === 1);
  });

  it('waits between two uses and respects ignored channels', async () => {
    bots.discord.message('بنج');
    bots.discord.message('بنج');
    await waitFor(() => bots.discord.replies().length > 0);
    await quiet();
    expect(bots.discord.replies()).toHaveLength(1);

    const page = await bots.discord.select('settings:open:', ['module.aliases']);
    await bots.discord.select(find(page, 'ignoredChannels'), [ids.otherChannel], 'Channel');
    const before = bots.discord.replies().length;
    bots.discord.message('بنج', { author: ids.admin, channelId: ids.otherChannel });
    await quiet();
    expect(bots.discord.replies()).toHaveLength(before);
  });
});
