import { describe, expect, it } from 'vitest';
import { matchAlias } from './grammar.js';

const entry = (alias: string, command: string, presetArgs = '') =>
  [alias, { alias, command, presetArgs }] as const;
const aliases = new Map([
  entry('فك', 'open'),
  entry('فك بان', 'unban'),
  entry('تنظيف', 'clear', 'صور'),
]);

describe('matchAlias', () => {
  it('prefers the longest alias and keeps the rest as written', () => {
    expect(matchAlias('فك بان 123  بدون سبب', aliases)).toMatchObject({
      entry: { command: 'unban' },
      args: '123  بدون سبب',
    });
    expect(matchAlias('فك الباب', aliases)).toMatchObject({ entry: { command: 'open' } });
  });

  it('matches whole words at the start only', () => {
    expect(matchAlias('فكرة', aliases)).toBeNull();
    expect(matchAlias('ممكن فك بان', aliases)).toBeNull();
    expect(matchAlias('', aliases)).toBeNull();
  });

  it('puts the fixed text before what the member typed', () => {
    expect(matchAlias('تنظيف 20', aliases)?.args).toBe('صور 20');
  });
});
