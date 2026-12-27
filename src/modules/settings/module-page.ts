import {
  ButtonStyle,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  type MessageActionRowComponentBuilder,
} from 'discord.js';
import type { ModuleState } from '../../core/guild-config/types.js';
import { isWritable } from '../../discord/access.js';
import type { Editor } from '../../discord/editing.js';
import type { Invocation, ModuleDefinition, SettingField } from '../../discord/module.js';
import { button, panel, row } from '../../ui/components.js';
import type { View } from '../../ui/view.js';
import { backButton, page, pageId } from './pages.js';

/** Five menus with their titles stay well inside the 40 components of one message. */
const FIELDS_PER_PAGE = 5;

/** Roles the bot cannot give because of the role order, and channels it cannot write to. */
export function moduleProblems(context: Editor, module: ModuleDefinition): string[] {
  const { guild, config, t } = context;
  const values = config.modules.get(module.name)?.config ?? {};
  const found = module.fields.flatMap((field) =>
    strings(values[field.key]).flatMap((id) => {
      const name = t(field.label);
      if (field.kind === 'roles' && field.harmless && !guild.roles.cache.get(id)?.editable) {
        return t('diagnose.role', { role: `<@&${id}>`, name });
      }
      if (field.kind === 'channels' && field.writable && !isWritable(guild, id)) {
        return t('diagnose.channel', { channel: `<#${id}>`, name });
      }
      return [];
    }),
  );
  return [...found, ...(module.problems?.(context) ?? [])];
}

export function missingPermissions(context: Editor, module: ModuleDefinition): string {
  const me = context.guild.members.me;
  return module.botPermissions
    .filter((permission) => !me?.permissions.has(permission))
    .map((permission) => context.t(`permission.${permission}`))
    .join('، ');
}

/** The page that shows this field, so that saving it returns to the same place. */
export function pageOfField(module: ModuleDefinition, key: string | undefined): number {
  const index = module.fields.findIndex((field) => field.key === key);
  return Math.max(0, Math.floor(index / FIELDS_PER_PAGE));
}

export function modulePage(
  context: Invocation,
  module: ModuleDefinition,
  pageNumber = 0,
  notice?: string,
): View {
  const { config, t } = context;
  const state = config.modules.get(module.name);
  if (!state) throw new Error(`No settings for module ${module.name}`);
  const status = t(state.enabled ? 'settings.state.on' : 'settings.state.off');
  const container = panel(
    `### ${t(`module.${module.name}.name`)} · ${status}`,
    t(`module.${module.name}.description`),
  );
  const { note } = module;
  if (note) container.addTextDisplayComponents((text) => text.setContent(`-# ${t(note)}`));
  const missing = missingPermissions(context, module);
  if (missing) {
    container.addTextDisplayComponents((text) =>
      text.setContent(t('settings.missingPermissions', { permissions: missing })),
    );
  }

  const start = pageNumber * FIELDS_PER_PAGE;
  const fields = module.fields.slice(start, start + FIELDS_PER_PAGE);
  const editButtons: MessageActionRowComponentBuilder[] = [];
  for (const field of fields) {
    const id = pageId('field', `${module.name}.${state.revision}.${field.key}`);
    container.addTextDisplayComponents((text) => text.setContent(fieldText(context, field, state)));
    const menu = fieldMenu(context, field, state, id);
    if (menu) container.addActionRowComponents(row(menu));
    // Discord cuts button labels at 80 characters.
    else editButtons.push(button(id, t('settings.edit', { name: t(field.label) }).slice(0, 80)));
  }
  for (const { label, customId } of module.pages ?? [])
    editButtons.push(button(customId, t(label)));
  if (editButtons.length > 0) container.addActionRowComponents(row(...editButtons));

  const navigation = [
    button(
      pageId('toggle', `${module.name}.${state.revision}.${state.enabled ? 'off' : 'on'}`),
      t(state.enabled ? 'settings.disable' : 'settings.enable'),
      state.enabled ? ButtonStyle.Danger : ButtonStyle.Success,
    ),
    backButton(t),
  ];
  if (module.fields.length > FIELDS_PER_PAGE) {
    const open = (target: number) => pageId('open', `module.${module.name}.${target}`);
    const last = start + FIELDS_PER_PAGE >= module.fields.length;
    navigation.push(
      button(open(pageNumber - 1), t('list.previous')).setDisabled(pageNumber === 0),
      button(open(pageNumber + 1), t('list.next')).setDisabled(last),
    );
  }
  container.addActionRowComponents(row(...navigation));
  return page(container, notice);
}

function fieldText({ t }: Invocation, field: SettingField, state: ModuleState): string {
  const value = state.config[field.key];
  if (field.kind === 'integer') return `${t(field.label)}: **${String(value)}**`;
  if (field.kind !== 'lines') return t(field.label);
  const lines = strings(value).map((line) => `- ${line}`);
  return [t(field.label), ...(lines.length > 0 ? lines : [`-# ${t('settings.none')}`])]
    .join('\n')
    .slice(0, 1_000);
}

function fieldMenu(
  { guild, t }: Invocation,
  field: SettingField,
  state: ModuleState,
  id: string,
): MessageActionRowComponentBuilder | undefined {
  const value = state.config[field.key];
  // Discord rejects defaults that no longer exist, so deleted channels and roles are left out.
  switch (field.kind) {
    case 'channels':
      return new ChannelSelectMenuBuilder()
        .setCustomId(id)
        .setPlaceholder(t('settings.none'))
        .setMinValues(0)
        .setMaxValues(field.max)
        .setDefaultChannels(strings(value).filter((one) => guild.channels.cache.has(one)));
    case 'roles':
      return new RoleSelectMenuBuilder()
        .setCustomId(id)
        .setPlaceholder(t('settings.none'))
        .setMinValues(0)
        .setMaxValues(field.max)
        .setDefaultRoles(strings(value).filter((one) => guild.roles.cache.has(one)));
    case 'choice': {
      const selected = field.many ? strings(value) : [String(value)];
      return new StringSelectMenuBuilder()
        .setCustomId(id)
        .setPlaceholder(t('settings.none'))
        .setMinValues(field.many ? 0 : 1)
        .setMaxValues(field.many ? field.options.length : 1)
        .addOptions(
          field.options.map((option) => ({
            label: t(option.label),
            value: option.value,
            default: selected.includes(option.value),
          })),
        );
    }
    default:
      return undefined;
  }
}

export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}
