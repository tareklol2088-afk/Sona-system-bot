import { normalizeArabic } from './text.js';

export const MINUTE = 60;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** About 100 years, the limit of the old bot. */
const MAX_SECONDS = 36_500 * DAY;

/** Seconds, or null for permanent. */
export type Duration = number | null;

/** Keys are already normalized: no hamza, "ه" for "ة". */
// prettier-ignore
const UNITS = new Map<string, number>(Object.entries({
  s: 1, sec: 1, second: 1, seconds: 1, ثانيه: 1, ثواني: 1, ث: 1,
  m: MINUTE, min: MINUTE, mins: MINUTE, minute: MINUTE, minutes: MINUTE,
  دقيقه: MINUTE, دقايق: MINUTE, دقائق: MINUTE, د: MINUTE,
  h: HOUR, hr: HOUR, hour: HOUR, hours: HOUR, ساعه: HOUR, ساعات: HOUR, س: HOUR,
  d: DAY, day: DAY, days: DAY, يوم: DAY, ايام: DAY, يوما: DAY,
  w: 7 * DAY, week: 7 * DAY, weeks: 7 * DAY, اسبوع: 7 * DAY, اسابيع: 7 * DAY,
  mo: 30 * DAY, month: 30 * DAY, months: 30 * DAY,
  شهر: 30 * DAY, شهور: 30 * DAY, اشهر: 30 * DAY,
  y: 365 * DAY, year: 365 * DAY, years: 365 * DAY, سنه: 365 * DAY, سنين: 365 * DAY, سنوات: 365 * DAY,
}));

// prettier-ignore
const WORDS = new Map<string, Duration>(Object.entries({
  perm: null, permanent: null, دائم: null, دايم: null,
  دقيقتين: 2 * MINUTE, ساعتين: 2 * HOUR, يومين: 2 * DAY, اسبوعين: 14 * DAY, شهرين: 60 * DAY,
  سنتين: 730 * DAY,
  'نص ساعه': 30 * MINUTE, 'نصف ساعه': 30 * MINUTE, 'نص شهر': 15 * DAY, 'نصف شهر': 15 * DAY,
  'نص سنه': 182 * DAY, 'نصف سنه': 182 * DAY,
}));

const ONE_UNIT = /^(دقيقه|ساعه|يوم|يوما|اسبوع|شهر|سنه)$/;

/**
 * Reads "14d", "1d12h", "١٤ يوم", "أسبوعين" or "دائم". Returns undefined for anything else.
 * With `longTerm`, "3m" means 3 months, as in the old bot: nobody bans for minutes.
 */
export function parseDuration(text: string, longTerm = false): Duration | undefined {
  const clean = normalizeArabic(text).replace(/(\d)\s*-\s*(\p{L})/gu, '$1$2');
  if (WORDS.has(clean)) return WORDS.get(clean);
  if (ONE_UNIT.test(clean)) return UNITS.get(clean);
  if (!/^(\d+\s*\p{L}+\s*)+$/u.test(clean)) return undefined;

  let total = 0;
  for (const [, amount, name = ''] of clean.matchAll(/(\d+)\s*(\p{L}+)/gu)) {
    const unit = longTerm && name === 'm' ? 30 * DAY : UNITS.get(name);
    if (unit === undefined) return undefined;
    total += Number(amount) * unit;
  }
  return total > 0 && total <= MAX_SECONDS ? total : undefined;
}

/** Splits "14 يوم روابط مخالفة" into the duration and the rest. */
export function takeDuration(
  text: string,
  longTerm = false,
): { duration: Duration | undefined; rest: string } {
  const words = [...text.matchAll(/\S+/g)].slice(0, 2);
  for (const last of words.reverse()) {
    const end = last.index + last[0].length;
    const duration = parseDuration(text.slice(0, end), longTerm);
    if (duration !== undefined) return { duration, rest: text.slice(end).trim() };
  }
  return { duration: undefined, rest: text.trim() };
}

/** The largest units that say it exactly: 90 minutes is "1h 30m". */
export function splitDuration(
  seconds: number,
): { unit: 'day' | 'hour' | 'minute' | 'second'; count: number }[] {
  const parts: ReturnType<typeof splitDuration> = [];
  let left = Math.round(seconds);
  for (const [unit, size] of [
    ['day', DAY],
    ['hour', HOUR],
    ['minute', MINUTE],
    ['second', 1],
  ] as const) {
    const count = Math.floor(left / size);
    if (count > 0) parts.push({ unit, count });
    left -= count * size;
  }
  return parts;
}
