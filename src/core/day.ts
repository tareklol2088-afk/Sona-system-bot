const formats = new Map<string, Intl.DateTimeFormat>();

/** The day in this timezone, such as `2026-12-24`. */
export function dayIn(timezone: string, date = new Date()): string {
  let format = formats.get(timezone);
  if (!format) {
    // Canada writes dates the way PostgreSQL does.
    format = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, dateStyle: 'short' });
    formats.set(timezone, format);
  }
  return format.format(date);
}

/** Counts in the calendar, so a day with 23 hours is a day as well. */
export function daysBefore(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

/** The time of day in this timezone, such as `20:30`. */
export const timeIn = (timezone: string, date: Date): string =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);

/** The moment when clocks in this timezone show this. A time that is skipped becomes a later one. */
export function momentIn(timezone: string, day: string, time: string): Date {
  const wanted = Date.parse(`${day}T${time}:00Z`);
  const shown = (date: Date) =>
    Date.parse(`${dayIn(timezone, date)}T${timeIn(timezone, date)}:00Z`) - +date;
  const guess = new Date(wanted - shown(new Date(wanted)));
  return new Date(wanted - shown(guess));
}
