import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

describe('loadEnv', () => {
  it('fills defaults and treats an empty optional value as missing', () => {
    const env = loadEnv({
      DISCORD_TOKEN: 'x',
      DATABASE_URL: 'postgres://a:b@localhost/c',
      ALERT_WEBHOOK_URL: '',
    });
    expect(env).toMatchObject({ PORT: 8080, LOG_LEVEL: 'info', ALERT_WEBHOOK_URL: undefined });
  });

  it('names every wrong variable without printing its value', () => {
    const load = () => loadEnv({ DATABASE_URL: 'mysql://secret@host' });
    expect(load).toThrow(/DISCORD_TOKEN, DATABASE_URL/);
    expect(load).not.toThrow(/secret/);
  });
});
