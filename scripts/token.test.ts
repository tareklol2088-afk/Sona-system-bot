import { expect, it } from 'vitest';
import { problemOf } from './token.js';

it('says what to fix before the bot starts', () => {
  expect(problemOf(401, {})).toContain('Reset Token');
  expect(problemOf(500, {})).toContain('500');
  expect(problemOf(200, {})).toMatch(/Server Members Intent, Message Content Intent/);
  expect(problemOf(200, { flags: 1 << 15 })).not.toContain('Server Members');
  expect(problemOf(200, { flags: (1 << 15) | (1 << 19) })).toBeNull();
  expect(problemOf(200, { flags: (1 << 14) | (1 << 18) })).toBeNull();
});
