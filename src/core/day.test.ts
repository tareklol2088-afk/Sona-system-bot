import { describe, expect, it } from 'vitest';
import { dayIn, daysBefore, momentIn, timeIn } from './day.js';

describe('day', () => {
  it('uses the calendar of the server', () => {
    const late = new Date('2026-12-24T22:30:00Z');
    expect(dayIn('Africa/Cairo', late)).toBe('2026-12-25');
    expect(timeIn('Africa/Cairo', late)).toBe('00:30');
    expect(daysBefore('2026-03-01', 1)).toBe('2026-02-28');
    expect(daysBefore('2026-12-31', -1)).toBe('2027-01-01');
  });

  it('finds the moment for a clock time, in summer and winter', () => {
    const at = (day: string, time: string) => momentIn('Africa/Cairo', day, time).toISOString();
    expect(at('2026-12-25', '20:30')).toBe('2026-12-25T18:30:00.000Z');
    expect(at('2026-07-25', '20:30')).toBe('2026-07-25T17:30:00.000Z');
    expect(at('2026-07-25', '00:10')).toBe('2026-07-24T21:10:00.000Z');
  });

  it('moves a time that the clocks skip', () => {
    const at = momentIn('Europe/Berlin', '2026-03-29', '02:30');
    expect(['01:30', '03:30']).toContain(timeIn('Europe/Berlin', at));
  });
});
