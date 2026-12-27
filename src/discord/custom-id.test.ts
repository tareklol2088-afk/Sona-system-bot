import { expect, it } from 'vitest';
import { customId, parseCustomId } from './custom-id.js';

it('round trips, and keeps colons in the id', () => {
  expect(parseCustomId(customId('m', 'a', '1:2'))).toEqual({ module: 'm', action: 'a', id: '1:2' });
  expect(parseCustomId('old-format')).toBeNull();
  expect(() => customId('m', 'a', 'x'.repeat(100))).toThrow(/too long/);
});
