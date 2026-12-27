import { DiscordAPIError } from 'discord.js';
import { expect, it } from 'vitest';
import { createLogger } from './logger.js';

it('keeps webhook and interaction tokens out of the logs', () => {
  const lines: string[] = [];
  const logger = createLogger('info', { write: (line) => void lines.push(line) });
  for (const path of [
    'webhooks/1/SECRET',
    'webhooks/1/SECRET/messages/@original',
    'interactions/1/SECRET/callback',
  ]) {
    const url = `https://discord.com/api/v10/${path}?wait=true`;
    const err = new DiscordAPIError({ code: 1, message: 'x' }, 1, 404, 'POST', url, {});
    logger.warn({ err }, 'failed');
  }
  expect(lines).toHaveLength(3);
  expect(lines.join()).not.toContain('SECRET');
  expect(lines[1]).toContain('/webhooks/1/[redacted]/messages/@original');
});
