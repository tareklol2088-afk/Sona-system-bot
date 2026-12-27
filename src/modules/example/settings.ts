import { z } from 'zod';
import type { GuildConfig, ModuleSettings } from '../../core/guild-config/types.js';

export const TITLE_MAX = 50;

const schema = z.object({ title: z.string().max(TITLE_MAX) });

export const exampleSettings: ModuleSettings<z.infer<typeof schema>> = {
  schema,
  defaults: { title: '' },
  version: 1,
  enabledByDefault: true,
};

export function exampleState(config: GuildConfig) {
  const state = config.modules.get('example');
  return { ...schema.parse(state?.config), revision: state?.revision ?? 0 };
}
