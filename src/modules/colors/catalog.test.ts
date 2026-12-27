import { expect, it } from 'vitest';
import { readable } from './palettes.js';
import { solid } from './catalog.js';
import type { Role } from 'discord.js';

it('rejects names that blend into either Discord background', () => {
  expect(readable('#313338')).toBe(false);
  expect(readable('#FFFFFF')).toBe(false);
  expect(readable('#B88967')).toBe(true);
});
it('does not offer uncolored, gradient or multi-color roles', () => {
  const role = (
    primaryColor: number,
    secondaryColor: number | null,
    tertiaryColor: number | null,
  ) => ({ colors: { primaryColor, secondaryColor, tertiaryColor } }) as Role;
  expect(solid(role(0, null, null))).toBe(false);
  expect(solid(role(1, 2, null))).toBe(false);
  expect(solid(role(1, 2, 3))).toBe(false);
  expect(solid(role(1, null, null))).toBe(true);
});
