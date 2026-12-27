import { ButtonStyle, type GuildBasedChannel, type GuildMember } from 'discord.js';
import { UserError } from '../../core/errors.js';
import { customId } from '../../discord/custom-id.js';
import { accessChecks, commandChoices, findCommand, firstFailure } from '../../discord/execute.js';
import type { Command, Invocation, ModuleDefinition } from '../../discord/module.js';
import { describe } from '../../discord/slash.js';
import { button, panel, row } from '../../ui/components.js';
import type { View } from '../../ui/view.js';
import { missingPermissions, moduleProblems } from './module-page.js';

/** All of them may not fit in one message. The rest shows up after these are fixed. */
const SHOWN_PROBLEMS = 12;

interface Input {
  command: string | null;
  member: GuildMember | null;
  channel: GuildBasedChannel | null;
}

function enableButton({ config, t }: Invocation, module: ModuleDefinition) {
  const revision = config.modules.get(module.name)?.revision ?? 0;
  const label = t('diagnose.fix.enable', { module: t(`module.${module.name}.name`) });
  const id = customId('settings', 'toggle', `${module.name}.${revision}.on`);
  return button(id, label, ButtonStyle.Success);
}

function diagnoseCommandView(context: Invocation, name: string, input: Input): View {
  const { app, config, t } = context;
  const registered = findCommand(app, name);
  const member = input.member ?? context.member;
  const channel = input.channel ?? context.channel;
  const checks = accessChecks({ member, channel, config }, registered);
  const lines = checks.map(({ name: check, failure }) =>
    failure ? `✗ ${t(failure.key, failure.params?.(t))}` : `✓ ${t(`diagnose.check.${check}`)}`,
  );
  const blocked = firstFailure(checks) !== undefined;
  const problems = moduleProblems(context, registered.module).slice(0, SHOWN_PROBLEMS);
  lines.push(...problems.map((problem) => `✗ ${problem}`));
  if (!blocked && problems.length === 0) lines.push('', t('diagnose.command.works'));

  const container = panel(
    `### ${t('diagnose.command.title', { command: name })}`,
    `-# ${t('diagnose.command.scope', { member: `${member}`, channel: `${channel}` })}`,
    lines.join('\n'),
  );
  if (checks.some((check) => check.name === 'module' && check.failure)) {
    container.addActionRowComponents(row(enableButton(context, registered.module)));
  }
  return { components: [container] };
}

function diagnoseServerView(context: Invocation): View {
  const { app, guild, config, t } = context;
  const roles = guild.roles.cache;
  const highest = guild.members.me?.roles.highest;
  const below = highest ? roles.filter((role) => highest.comparePositionTo(role) > 0).size : 0;

  const lines: string[] = [];
  const stopped: ModuleDefinition[] = [];
  let space = SHOWN_PROBLEMS;
  for (const module of app.registry.modules) {
    const name = t(`module.${module.name}.name`);
    const permissions = missingPermissions(context, module);
    if (!config.modules.get(module.name)?.enabled) {
      stopped.push(module);
      lines.push(`✗ ${t('diagnose.server.module.off', { module: name })}`);
    } else if (permissions) {
      const params = { module: name, permissions };
      lines.push(`✗ ${t('diagnose.server.module.missing', params)}`);
    } else lines.push(`✓ ${t('diagnose.server.module.ok', { module: name })}`);
    const problems = moduleProblems(context, module).slice(0, space);
    space -= problems.length;
    lines.push(...problems.map((problem) => `  - ${problem}`));
  }

  const container = panel(
    `### ${t('diagnose.server.title')}`,
    lines.join('\n'),
    // @everyone is not a role anyone can see, so it is not counted.
    t('diagnose.server.position', { below: Math.max(below - 1, 0), total: roles.size - 1 }),
  );
  if (stopped.length > 0) {
    container.addActionRowComponents(
      row(...stopped.slice(0, 5).map((module) => enableButton(context, module))),
    );
  }
  return { components: [container] };
}

export const diagnoseCommand: Command<Input> = {
  name: 'diagnose',
  description: 'command.diagnose',
  permission: 'ManageGuild',
  fixedAccess: true,
  addOptions(builder) {
    builder
      .addStringOption((option) =>
        describe(option.setName('command'), 'command.diagnose.command').setAutocomplete(true),
      )
      .addUserOption((option) => describe(option.setName('member'), 'command.diagnose.member'))
      .addChannelOption((option) =>
        describe(option.setName('channel'), 'command.diagnose.channel'),
      );
  },
  readSlash({ options }) {
    const member = options.getMember('member');
    if (options.getUser('member') && !member) throw new UserError('diagnose.notMember');
    return {
      command: options.getString('command'),
      member,
      channel: options.getChannel('channel'),
    };
  },
  text: {
    aliases: ['فحص'],
    parse: (args) =>
      args === '' || /^\/?[a-z-]+$/.test(args)
        ? { command: args.replace('/', '') || null, member: null, channel: null }
        : null,
  },
  autocomplete: ({ app }, focused) => commandChoices(app, focused.value),
  run: async (context, input) =>
    input.command === null
      ? diagnoseServerView(context)
      : diagnoseCommandView(context, input.command, input),
};
