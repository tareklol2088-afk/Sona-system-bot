import { UserError } from '../../core/errors.js';
import type { GuildConfig } from '../../core/guild-config/types.js';
import type { ModuleDefinition } from '../../discord/module.js';
import { textCommands } from './on-message.js';
import { prefixCommand } from './prefix.js';
import {
  aliasSettings,
  aliasState,
  COOLDOWN_RANGE,
  isValidPrefix,
  PREFIX_MAX,
} from './settings.js';

/** The sign that commands start with in this server. Null while text commands are off. */
export function prefixOf(config: GuildConfig): string | null {
  const { enabled, prefix } = aliasState(config);
  return enabled ? prefix : null;
}

/** The same, but null also where the server does not want text commands. */
export function prefixIn(config: GuildConfig, places: readonly string[]): string | null {
  const isIgnored = aliasState(config).ignoredChannels.some((id) => places.includes(id));
  return isIgnored ? null : prefixOf(config);
}

export const createAliasesModule = (): ModuleDefinition => ({
  name: 'aliases',
  settings: aliasSettings,
  note: 'aliases.note',
  fields: [
    {
      kind: 'channels',
      key: 'ignoredChannels',
      label: 'aliases.field.ignoredChannels',
      max: 25,
    },
    {
      kind: 'integer',
      key: 'cooldownSeconds',
      label: 'aliases.field.cooldownSeconds',
      ...COOLDOWN_RANGE,
    },
  ],
  checkConfig(_editor, { prefix }) {
    if (isValidPrefix(String(prefix))) return;
    throw new UserError('prefix.invalid', { max: PREFIX_MAX });
  },
  botPermissions: ['ViewChannel', 'SendMessages', 'ReadMessageHistory'],
  commands: [prefixCommand],
  components: [],
  onMessage: textCommands(),
});
