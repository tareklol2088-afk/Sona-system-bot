import { expect, it } from 'vitest';
import { palettes, luminance, digitColor } from './palettes.js';

function oklab(hex: string) {
  const channel = (start: number) => {
    const c = Number('0x' + hex.slice(start, start + 2)) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = channel(1),
    g = channel(3),
    b = channel(5);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, a, B, h: ((Math.atan2(B, a) * 180) / Math.PI + 360) % 360 };
}
it('has four sets of twenty distinct solid colors', () => {
  const sets = Object.values(palettes);
  expect(sets).toHaveLength(4);
  for (const set of sets) expect(set).toHaveLength(20);
  const all = sets.flat();
  for (const hex of all) expect(hex).toMatch(/^#[0-9A-F]{6}$/);
  expect(new Set(all).size).toBe(80);
});
for (const [key, set] of Object.entries(palettes)) {
  it(key + ' keeps member names legible on both themes and maximizes digit contrast', () => {
    for (const hex of set) {
      const y = luminance(hex) + 0.05;
      expect(y / (luminance('#313338') + 0.05)).toBeGreaterThanOrEqual(3);
      expect(1.05 / y).toBeGreaterThanOrEqual(2);
      expect(digitColor(hex)).toBe(y / 0.05 >= 1.05 / y ? '#000000' : '#FFFFFF');
    }
  });
  it(key + ' is in hue order, with at least 0.065 ΔE OK between every pair', () => {
    const points = set.map(oklab);
    for (const [i, p] of points.entries())
      for (const q of points.slice(i + 1)) {
        expect(q.h).toBeGreaterThan(p.h);
        expect(Math.hypot(p.L - q.L, p.a - q.a, p.B - q.B)).toBeGreaterThanOrEqual(0.065);
      }
  });
}
it('uses white digits on dark custom roles', () => expect(digitColor('#142133')).toBe('#FFFFFF'));
