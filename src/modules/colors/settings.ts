import { z } from 'zod';
import type { GuildConfig, ModuleSettings } from '../../core/guild-config/types.js';
import type { SettingField } from '../../discord/module.js';
export const titleColor = z.string().regex(/^#[a-fA-F0-9]{6}$/);
const schema = z.object({
  title: z.string().max(50),
  titleColor,
  shape: z.enum(['round', 'circle']),
  background: z.enum(['theme', 'clear']),
});
export const settings: ModuleSettings<z.infer<typeof schema>> = {
  schema,
  defaults: { title: '', titleColor: '#B79BFF', shape: 'round', background: 'theme' },
  version: 1,
  enabledByDefault: true,
};
export const fields: SettingField[] = [
  {
    key: 'background',
    label: 'colors.background',
    kind: 'choice',
    many: false,
    options: [
      { value: 'theme', label: 'colors.theme' },
      { value: 'clear', label: 'colors.clear' },
    ],
  },
  {
    key: 'shape',
    label: 'colors.shape',
    kind: 'choice',
    many: false,
    options: [
      { value: 'round', label: 'colors.round' },
      { value: 'circle', label: 'colors.circle' },
    ],
  },
];
export function appearance(config: GuildConfig) {
  const state = config.modules.get('colors');
  return { ...schema.parse(state?.config), revision: state?.revision ?? 0 };
}
