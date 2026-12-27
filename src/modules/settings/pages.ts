import {
  ChannelSelectMenuBuilder,
  MentionableSelectMenuBuilder,
  StringSelectMenuBuilder,
  type ContainerBuilder,
} from 'discord.js';
import { intlLocale } from '../../core/i18n.js';
import type { RuleEffect } from '../../core/guild-config/types.js';
import { customId } from '../../discord/custom-id.js';
import { findCommand } from '../../discord/execute.js';
import type { Invocation } from '../../discord/module.js';
import { button, panel, row } from '../../ui/components.js';
import type { View } from '../../ui/view.js';

export const pageId = (action: string, value = '') => customId('settings', action, value);

/** `notice` is a line above the page after an edit, such as "Saved." */
export function page(container: ContainerBuilder, notice?: string): View {
  return { components: notice ? [panel(notice), container] : [container] };
}

export function homePage(context: Invocation, notice?: string): View {
  const { app, guild, config, t } = context;
  const modules = app.registry.modules.filter((module) => !module.settings.alwaysOn);
  const lines = modules.map((module) => {
    const state = config.modules.get(module.name)?.enabled ? 'on' : 'off';
    return `**${t(`module.${module.name}.name`)}** · ${t(`settings.state.${state}`)}`;
  });
  const container = panel(
    `### ${t('settings.title', { guild: guild.name })}`,
    t('settings.home.guild', {
      locale: t(`settings.locale.${config.locale}`),
      timezone: config.timezone,
    }),
    lines.join('\n'),
  );
  container.addActionRowComponents(
    row(
      new StringSelectMenuBuilder()
        .setCustomId(pageId('open'))
        .setPlaceholder(t('settings.home.pick'))
        .addOptions(
          { label: t('settings.page.guild'), value: 'guild' },
          { label: t('settings.page.rules'), value: 'rules' },
          ...modules.map((module) => ({
            label: t(`module.${module.name}.name`),
            description: t(`module.${module.name}.description`),
            value: `module.${module.name}`,
          })),
        ),
    ),
  );
  return page(container, notice);
}

export function guildPage({ config, t }: Invocation, notice?: string): View {
  const now = new Intl.DateTimeFormat(intlLocale(config.locale), {
    timeZone: config.timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date());
  const container = panel(
    `### ${t('settings.page.guild')}`,
    t('settings.timezone.current', { timezone: config.timezone, now }),
  );
  container
    .addActionRowComponents(
      row(
        new StringSelectMenuBuilder()
          .setCustomId(pageId('locale'))
          .setPlaceholder(t('settings.locale.label'))
          .addOptions(
            (['ar', 'en'] as const).map((locale) => ({
              label: t(`settings.locale.${locale}`),
              value: locale,
              default: locale === config.locale,
            })),
          ),
      ),
    )
    .addActionRowComponents(
      row(
        button(pageId('timezone'), t('settings.edit', { name: t('settings.timezone.label') })),
        backButton(t),
      ),
    );
  return page(container, notice);
}

export function rulesPage({ app, t }: Invocation): View {
  const container = panel(`### ${t('settings.page.rules')}`, t('rules.intro'));
  for (const module of app.registry.modules) {
    const commands = module.commands.filter((command) => !command.fixedAccess);
    if (commands.length === 0) continue;
    container.addActionRowComponents(
      row(
        new StringSelectMenuBuilder()
          .setCustomId(pageId('open', `pick.${module.name}`))
          .setPlaceholder(t('rules.pick', { module: t(`module.${module.name}.name`) }))
          .addOptions(
            commands.map((command) => ({
              label: `/${command.name}`,
              description: t(command.description).slice(0, 100),
              value: `rules.${command.name}`,
            })),
          ),
      ),
    );
  }
  container.addActionRowComponents(row(backButton(t)));
  return page(container);
}

export function commandRulesPage(context: Invocation, name: string, notice?: string): View {
  const { app, guild, config, t } = context;
  const { command } = findCommand(app, name);
  const rules = config.rules.filter((rule) => rule.command === name);
  const container = panel(
    `### /${name}`,
    command.permission
      ? t('rules.default.permission', { permission: t(`permission.${command.permission}`) })
      : t('rules.default.everyone'),
  );

  for (const effect of ['allow', 'deny'] as const satisfies RuleEffect[]) {
    const ofEffect = rules.filter((rule) => rule.effect === effect);
    const channels = ofEffect
      .filter((rule) => rule.subjectType === 'channel')
      .map((rule) => rule.subjectId)
      .filter((channelId) => guild.channels.cache.has(channelId));
    const roles = ofEffect
      .filter((rule) => rule.subjectType === 'role')
      .map((rule) => rule.subjectId)
      .filter((roleId) => guild.roles.cache.has(roleId));
    const users = ofEffect
      .filter((rule) => rule.subjectType === 'user')
      .map((rule) => rule.subjectId);
    container
      .addTextDisplayComponents((text) => text.setContent(t(`rules.${effect}.members`)))
      .addActionRowComponents(
        row(
          new MentionableSelectMenuBuilder()
            .setCustomId(pageId('rules', `${name}.${effect}.members`))
            .setPlaceholder(t('rules.placeholder.members'))
            .setMinValues(0)
            .setMaxValues(25)
            .addDefaultRoles(roles)
            .addDefaultUsers(users),
        ),
      )
      .addTextDisplayComponents((text) => text.setContent(t(`rules.${effect}.channels`)))
      .addActionRowComponents(
        row(
          new ChannelSelectMenuBuilder()
            .setCustomId(pageId('rules', `${name}.${effect}.channels`))
            .setPlaceholder(t('rules.placeholder.channels'))
            .setMinValues(0)
            .setMaxValues(25)
            .setDefaultChannels(channels),
        ),
      );
  }
  container.addActionRowComponents(row(button(pageId('open', 'rules'), t('settings.page.rules'))));
  return page(container, notice);
}

export function backButton(t: Invocation['t']) {
  return button(pageId('open', 'home'), t('settings.home.open'));
}
