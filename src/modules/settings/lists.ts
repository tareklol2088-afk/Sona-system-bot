import { z } from 'zod';
import { UserError } from '../../core/errors.js';
import type { RuleEffect, RuleSubjectType } from '../../core/guild-config/types.js';
import { listAction, type DataList, type Editor } from '../../discord/editing.js';
import { findCommand } from '../../discord/execute.js';

const MAX_SUBJECTS = 25;
const AUDIT_PAGE = 30;
const TYPES = { members: ['role', 'user'], channels: ['channel'] } as const;

/** Puts these members or channels in place of the ones that a command had. */
export async function saveRules(
  editor: Editor,
  name: string,
  effect: RuleEffect,
  kind: keyof typeof TYPES,
  subjects: readonly { type: RuleSubjectType; id: string }[],
): Promise<void> {
  const { app, guild, member, t } = editor;
  const { command } = findCommand(app, name);
  if (command.fixedAccess) throw new UserError('rules.fixed', { command: name });
  const { permission } = command;
  // Otherwise Manage Server would be enough to hand out any command.
  const isHandedOut = kind === 'members' && effect === 'allow' && permission;
  if (isHandedOut && !member.permissions.has(permission)) {
    throw new UserError('rules.needPermission', { permission: t(`permission.${permission}`) });
  }
  await app.guildConfig.replaceRules(guild.id, member.id, name, effect, TYPES[kind], subjects);
}

const ids = z.array(z.string().regex(/^\d{17,20}$/)).max(MAX_SUBJECTS);
const rulesInput = z.object({
  command: z.string(),
  effect: z.enum(['allow', 'deny']),
  roles: ids,
  users: ids,
  channels: ids,
});

/** Every command with who may use it, and where. */
export const rulesList: DataList = {
  name: 'rules',
  async read({ app, config, t }) {
    return [...app.registry.commands.values()].map(({ command, module }) => {
      const { name, permission, fixedAccess = false } = command;
      const rules = config.rules.filter((rule) => rule.command === name);
      const pick = (effect: RuleEffect, type: RuleSubjectType) =>
        rules
          .filter((rule) => rule.effect === effect && rule.subjectType === type)
          .map(({ subjectId }) => subjectId);
      const subjects = (effect: RuleEffect) => ({
        roles: pick(effect, 'role'),
        users: pick(effect, 'user'),
        channels: pick(effect, 'channel'),
      });
      return {
        ...{ name, fixedAccess, module: module.name, description: t(command.description) },
        isOn: !config.disabledCommands.has(name),
        permission: permission ? t(`permission.${permission}`) : null,
        aliases: [...config.aliases.values()]
          .filter((entry) => entry.command === name)
          .map(({ alias }) => alias),
        ...{ allow: subjects('allow'), deny: subjects('deny') },
      };
    });
  },
  actions: {
    toggle: listAction(
      z.object({ command: z.string(), isOn: z.boolean() }),
      ({ app, guild, member }, { command: name, isOn }) => {
        const { command } = findCommand(app, name);
        if (command.fixedAccess) throw new UserError('rules.fixed', { command: name });
        return app.guildConfig.setCommand(guild.id, member.id, name, isOn);
      },
    ),
    save: listAction(rulesInput, async (editor, { command, effect, roles, users, channels }) => {
      const members = [
        ...roles.map((id) => ({ type: 'role' as const, id })),
        ...users.map((id) => ({ type: 'user' as const, id })),
      ];
      if (members.length > MAX_SUBJECTS) throw new UserError('web.invalid');
      const places = channels.map((id) => ({ type: 'channel' as const, id }));
      const stored = editor.config.rules.filter(
        (rule) => rule.command === command && rule.effect === effect,
      );
      for (const [kind, wanted] of [
        ['members', members],
        ['channels', places],
      ] as const) {
        const types: readonly RuleSubjectType[] = TYPES[kind];
        const old = new Set(
          stored.filter((rule) => types.includes(rule.subjectType)).map((rule) => rule.subjectId),
        );
        const isSame = old.size === wanted.length && wanted.every(({ id }) => old.has(id));
        // Otherwise the audit would show a change that nobody made.
        if (!isSame) await saveRules(editor, command, effect, kind, wanted);
      }
    }),
  },
};

/** Who changed which setting, the newest first. */
export const auditList: DataList = {
  name: 'audit',
  read: ({ app, guild }, cursor) =>
    app.guildConfig.history(
      guild.id,
      AUDIT_PAGE,
      cursor && /^\d{1,18}$/.test(cursor) ? cursor : null,
    ),
};
