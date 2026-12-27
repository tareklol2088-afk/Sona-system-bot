import { UserError } from '../../core/errors.js';
import type { Command } from '../../discord/module.js';
import { describe } from '../../discord/slash.js';
import { panel, successNotice } from '../../ui/components.js';
import { aliasState, isValidPrefix, PREFIX_MAX } from './settings.js';

export const prefixCommand: Command<{ prefix: string | null }> = {
  name: 'prefix',
  description: 'command.prefix',
  permission: 'ManageGuild',
  fixedAccess: true,
  addOptions(builder) {
    builder.addStringOption((option) =>
      describe(option.setName('new'), 'option.prefix').setMaxLength(PREFIX_MAX),
    );
  },
  readSlash: ({ options }) => ({ prefix: options.getString('new') }),
  async run({ app, config, guild, member, t }, input) {
    const { prefix: current, revision } = aliasState(config);
    if (input.prefix === null) {
      return { components: [panel(t('prefix.current', { prefix: current }))] };
    }
    const prefix = input.prefix.trim();
    if (!isValidPrefix(prefix)) throw new UserError('prefix.invalid', { max: PREFIX_MAX });
    if (prefix !== current) {
      await app.guildConfig.updateModule(guild.id, member.id, 'aliases', revision, {
        config: { prefix },
      });
    }
    return successNotice(t('prefix.changed', { prefix }));
  },
};
