import {
  ApplicationCommandType,
  ContextMenuCommandBuilder,
  InteractionContextType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type LocalizationMap,
  type RESTPostAPIContextMenuApplicationCommandsJSONBody,
  type RESTPostAPIChatInputApplicationCommandsJSONBody,
} from 'discord.js';
import { translate, type MessageKey } from '../core/i18n.js';
import type { Command, MessageMenu } from './module.js';

interface Describable {
  setDescription(text: string): unknown;
  setDescriptionLocalizations(map: LocalizationMap): unknown;
}

/** Arabic is the base text because Discord has no Arabic locale. English clients get English. */
export function describe<T extends Describable>(builder: T, key: MessageKey): T {
  const english = translate('en', key);
  builder.setDescription(translate('ar', key));
  builder.setDescriptionLocalizations({ 'en-US': english, 'en-GB': english });
  return builder;
}

export function slashJson(command: Command): RESTPostAPIChatInputApplicationCommandsJSONBody {
  const builder = describe(new SlashCommandBuilder().setName(command.name), command.description);
  builder.setContexts(InteractionContextType.Guild);
  // Only fixed commands are hidden from members. Others can be granted to a role by a rule,
  // and Discord would hide them from that role.
  if (command.fixedAccess && command.permission) {
    builder.setDefaultMemberPermissions(PermissionFlagsBits[command.permission]);
  }
  command.addOptions?.(builder);
  return builder.toJSON();
}

export function menuJson(menu: MessageMenu): RESTPostAPIContextMenuApplicationCommandsJSONBody {
  const english = translate('en', menu.name);
  return new ContextMenuCommandBuilder()
    .setType(ApplicationCommandType.Message)
    .setName(translate('ar', menu.name))
    .setNameLocalizations({ 'en-US': english, 'en-GB': english })
    .setContexts(InteractionContextType.Guild)
    .toJSON();
}
