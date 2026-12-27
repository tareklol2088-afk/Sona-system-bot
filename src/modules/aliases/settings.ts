import { z } from 'zod';
import type { GuildConfig } from '../../core/guild-config/types.js';

export const COOLDOWN_RANGE = { min: 0, max: 60 };
export const PREFIX_MAX = 5;

/** Needs a symbol, or normal talk would start with it. `<`, `@` and `/` start other things. */
export const isValidPrefix = (text: string) =>
  text.length <= PREFIX_MAX && /^[^\s`<@/]+$/u.test(text) && /[^\p{L}\p{N}\p{M}]/u.test(text);

const schema = z.object({
  /** What may be in it is checked where it is typed, so that the person learns the reason. */
  prefix: z.string(),
  ignoredChannels: z.array(z.string()).max(25),
  cooldownSeconds: z.number().int().min(COOLDOWN_RANGE.min).max(COOLDOWN_RANGE.max),
});

export const aliasSettings = {
  schema,
  defaults: { prefix: '!', ignoredChannels: [], cooldownSeconds: 2 },
  version: 1,
  enabledByDefault: true,
};

export function aliasState(config: GuildConfig) {
  const state = config.modules.get('aliases');
  return {
    ...schema.parse(state?.config),
    enabled: state?.enabled === true,
    revision: state?.revision ?? 0,
  };
}
