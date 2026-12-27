import { describe, expect, it } from 'vitest';
import { normalizeArabic, paginate } from './text.js';

describe('normalizeArabic', () => {
  it.each([
    ['أوامر', 'اوامر'],
    ['  فَكّ   بان ', 'فك بان'],
    ['مـــسح', 'مسح'],
    ['قائمة', 'قائمه'],
    ['PING', 'ping'],
    ['بنج ٢۳', 'بنج 23'],
  ])('%s becomes %s', (input, output) => {
    expect(normalizeArabic(input)).toBe(output);
  });
});

describe('paginate', () => {
  it('starts a page at the line limit or the character limit', () => {
    expect(paginate(['a', 'b', 'c'], 2, 100)).toEqual([['a', 'b'], ['c']]);
    expect(paginate(['aaaa', 'bbbb'], 10, 8)).toEqual([['aaaa'], ['bbbb']]);
    expect(paginate([], 10, 10)).toEqual([]);
  });
});
