import { UserError } from '../../core/errors.js';
import type { Locale } from '../../core/i18n.js';
import { customId } from '../../discord/custom-id.js';
import { readField } from '../../discord/editing.js';
import { createInvocation } from '../../discord/execute.js';
import type {
  ComponentHandler,
  ComponentInvocation,
  Invocation,
  ModuleDefinition,
  SettingField,
} from '../../discord/module.js';
import { textModal } from '../../ui/components.js';
import type { View } from '../../ui/view.js';
import { modulePage, pageOfField, strings } from './module-page.js';
import { saveRules } from './lists.js';
import { commandRulesPage, guildPage, homePage, rulesPage } from './pages.js';

/** Saves, then shows the page with fresh values. A user error also refreshes it, with the reason. */
async function saveAndShow(
  context: Invocation,
  save: () => Promise<void>,
  show: (fresh: Invocation, notice: string) => View,
): Promise<View> {
  let failure: UserError | undefined;
  try {
    await save();
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    failure = error;
  }
  const fresh = await createInvocation(context.app, context);
  return show(fresh, failure ? fresh.t(failure.key, failure.params) : fresh.t('settings.saved'));
}

function findModule(context: Invocation, name: string | undefined): ModuleDefinition {
  const module = name === undefined ? undefined : context.app.registry.module(name);
  if (!module) throw new Error(`Unknown module ${name}`);
  return module;
}

const open: ComponentHandler = {
  action: 'open',
  command: 'settings',
  async run(context) {
    const { interaction } = context;
    const target = interaction.isStringSelectMenu() ? (interaction.values[0] ?? '') : context.id;
    const [kind, name, page] = target.split('.');
    if (kind === 'guild') return guildPage(context);
    if (kind === 'module') {
      return modulePage(context, findModule(context, name), Number(page ?? 0));
    }
    if (kind === 'rules') return name ? commandRulesPage(context, name) : rulesPage(context);
    return homePage(context);
  },
};

const locale: ComponentHandler = {
  action: 'locale',
  command: 'settings',
  async run(context) {
    const { app, guild, member, interaction } = context;
    const value = interaction.isStringSelectMenu() ? interaction.values[0] : undefined;
    if (value !== 'ar' && value !== 'en') throw new Error(`Unknown locale ${value}`);
    const patch: { locale: Locale } = { locale: value };
    return saveAndShow(
      context,
      () => app.guildConfig.updateGuild(guild.id, member.id, patch),
      guildPage,
    );
  },
};

const timezone: ComponentHandler = {
  action: 'timezone',
  command: 'settings',
  async run(context) {
    const { app, guild, member, config, interaction, t } = context;
    if (!interaction.isModalSubmit()) {
      return textModal(customId('settings', 'timezone'), t('settings.timezone.label'), {
        hint: t('settings.timezone.hint'),
        value: config.timezone,
      });
    }
    const value = interaction.fields.getTextInputValue('value').trim();
    return saveAndShow(
      context,
      () => app.guildConfig.updateGuild(guild.id, member.id, { timezone: value }),
      guildPage,
    );
  },
};

const toggle: ComponentHandler = {
  action: 'toggle',
  command: 'settings',
  async run(context) {
    const [name, revision, state] = context.id.split('.');
    const module = findModule(context, name);
    return saveModule(context, module, Number(revision), 0, () => ({ enabled: state === 'on' }));
  },
};

const field: ComponentHandler = {
  action: 'field',
  command: 'settings',
  async run(context) {
    const { config, interaction, t } = context;
    const [name, revision, key] = context.id.split('.');
    const module = findModule(context, name);
    const setting = module.fields.find((candidate) => candidate.key === key);
    if (!setting) throw new Error(`Unknown setting ${context.id}`);

    if (interaction.isButton()) {
      const value = config.modules.get(module.name)?.config[setting.key];
      if (setting.kind === 'integer') {
        return textModal(interaction.customId, t(setting.label), {
          hint: t('settings.integer.hint', { min: setting.min, max: setting.max }),
          value: String(value),
        });
      }
      return textModal(interaction.customId, t(setting.label), {
        hint: t('settings.lines.hint'),
        value: strings(value).join('\n'),
        required: false,
        maxLength: 4_000,
      });
    }
    const page = pageOfField(module, setting.key);
    return saveModule(context, module, Number(revision), page, () => ({
      config: { [setting.key]: readField(context, setting, answerOf(setting, interaction)) },
    }));
  },
};

/** What was typed or picked, before it is checked. */
function answerOf(setting: SettingField, interaction: ComponentInvocation['interaction']): unknown {
  if (interaction.isModalSubmit()) {
    const text = interaction.fields.getTextInputValue('value');
    return setting.kind === 'lines' ? text.split('\n') : text;
  }
  if (!interaction.isAnySelectMenu()) throw new Error(`Unexpected answer for ${setting.key}`);
  const values: string[] = [...interaction.values];
  return setting.kind === 'choice' && !setting.many ? values[0] : values;
}

function saveModule(
  context: Invocation,
  module: ModuleDefinition,
  revision: number,
  page: number,
  readPatch: () => { enabled?: boolean; config?: Record<string, unknown> },
): Promise<View> {
  const { app, guild, member } = context;
  return saveAndShow(
    context,
    async () =>
      app.guildConfig.updateModule(guild.id, member.id, module.name, revision, readPatch()),
    (fresh, notice) => modulePage(fresh, module, page, notice),
  );
}

const rules: ComponentHandler = {
  action: 'rules',
  command: 'settings',
  async run(context) {
    const { interaction } = context;
    const [name = '', effect, kind] = context.id.split('.');
    if (effect !== 'allow' && effect !== 'deny') throw new Error(`Invalid rule ${context.id}`);

    const save = () => {
      if (kind === 'channels' && interaction.isChannelSelectMenu()) {
        const subjects = interaction.values.map((id) => ({ type: 'channel' as const, id }));
        return saveRules(context, name, effect, 'channels', subjects);
      }
      if (!interaction.isMentionableSelectMenu()) throw new Error('Expected a mentionable menu');
      const subjects = interaction.values.map((id) => ({
        type: interaction.roles.has(id) ? ('role' as const) : ('user' as const),
        id,
      }));
      return saveRules(context, name, effect, 'members', subjects);
    };
    return saveAndShow(context, save, (fresh, notice) => commandRulesPage(fresh, name, notice));
  },
};

export const settingsComponents = [open, locale, timezone, toggle, field, rules];
