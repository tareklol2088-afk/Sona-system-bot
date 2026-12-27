import { MessageFlags } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { translator } from '../core/i18n.js';
import { button, pageOf, paginatedList, panel, row } from './components.js';
import { toMessage } from './view.js';

describe('toMessage', () => {
  it('marks the message as Components V2', () => {
    expect(toMessage({ components: [panel('hi')] }).flags).toBe(MessageFlags.IsComponentsV2);
  });

  it('counts nested components', () => {
    const texts = (count: number) => Array.from({ length: count }, () => 'x');
    expect(() => toMessage({ components: [panel(...texts(39))] })).not.toThrow();
    expect(() => toMessage({ components: [panel(...texts(40))] })).toThrow(/41 comp/);
  });

  it('counts text across containers', () => {
    const half = panel('x'.repeat(2_001));
    expect(() => toMessage({ components: [half, half] })).toThrow(/4002 characters/);
  });

  it('rejects an empty message and a row of six', () => {
    expect(() => toMessage({ components: [] })).toThrow();
    const buttons = Array.from({ length: 6 }, (_, index) => button(`m:a:${index}`, 'x'));
    const crowded = panel('x').addActionRowComponents(row(...buttons));
    expect(() => toMessage({ components: [crowded] })).toThrow();
  });
});

describe('paginatedList', () => {
  const list = (page: number) =>
    JSON.stringify(
      toMessage(
        paginatedList({
          t: translator('en'),
          title: 'T',
          ...pageOf([['one'], ['two']], page),
          pageId: (target) => `m:list:${target}`,
        }),
      ),
    );

  it('keeps a page number from an old button inside the list', () => {
    expect(list(99)).toContain('two');
    expect(list(NaN)).toContain('one');
  });
});
