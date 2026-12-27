import { describe, expect, it } from 'vitest';
import { DAY, HOUR, MINUTE, parseDuration, splitDuration, takeDuration } from './duration.js';

describe('parseDuration', () => {
  // Every form the old bot accepted, with the days it gave.
  it.each([
    ['14d', 14], ['14 day', 14], ['14 days', 14], ['14 يوم', 14], ['١٤ يوم', 14], ['3 ايام', 3],
    ['3 أيام', 3], ['14 يومًا', 14], ['2w', 14], ['2 weeks', 14], ['2 اسبوع', 14], ['3 اسابيع', 21],
    ['3m', 90], ['3 months', 90], ['3 شهر', 90], ['3 شهور', 90], ['3 أشهر', 90],
    ['9y', 3285], ['9-year', 3285], ['9 سنين', 3285], ['يوم', 1], ['يومًا', 1], ['يومين', 2],
    ['اسبوع', 7], ['أسبوع', 7], ['أسبوعين', 14], ['نصف شهر', 15], ['نص شهر', 15], ['شهر', 30],
    ['شهرين', 60], ['نص سنة', 182], ['سنة', 365], ['سنتين', 730],
  ])('%s', (text, days) => expect(parseDuration(text, true)).toBe(days * DAY)); // prettier-ignore

  it.each(['perm', 'permanent', 'دائم'])('%s is permanent', (text) =>
    expect(parseDuration(text)).toBeNull(),
  );

  it.each([
    ['10m', 10 * MINUTE], ['1h30m', 90 * MINUTE], ['1d 12h', 36 * HOUR], ['ساعتين', 2 * HOUR],
    ['١٠ دقايق', 10 * MINUTE], ['نص ساعة', 30 * MINUTE],
  ])('%s', (text, seconds) => expect(parseDuration(text)).toBe(seconds)); // prettier-ignore

  it.each(['', '14', '0d', 'سبام', '5 تفاح', '99999999y', 'constructor', '2constructor'])(
    '"%s" is not a duration',
    (text) => expect(parseDuration(text)).toBeUndefined(),
  );
});

it('takes the duration from the start and leaves the reason as written', () => {
  expect(takeDuration('14 يوم روابط  مخالفة', true)).toEqual({
    duration: 14 * DAY,
    rest: 'روابط  مخالفة',
  });
  expect(takeDuration('دائم سب')).toEqual({ duration: null, rest: 'سب' });
  expect(takeDuration('سبام في الشات')).toEqual({ duration: undefined, rest: 'سبام في الشات' });
  expect(takeDuration('')).toEqual({ duration: undefined, rest: '' });
});

it('splits seconds into units', () => {
  expect(splitDuration(36 * HOUR)).toEqual([
    { unit: 'day', count: 1 },
    { unit: 'hour', count: 12 },
  ]);
});
