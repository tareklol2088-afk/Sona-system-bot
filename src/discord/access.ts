import {
  PermissionFlagsBits,
  PermissionsBitField,
  type Guild,
  type GuildBasedChannel,
  type GuildMember,
  type Role,
  type PermissionsString,
} from 'discord.js';
import { UserError } from '../core/errors.js';
import type { GuildConfig, RuleEffect } from '../core/guild-config/types.js';
import type { MessageKey, MessageParams, Translator } from '../core/i18n.js';

/** Permissions that have a translated name. Using another one is a type error until it gets one. */
export type KnownPermission = {
  [Key in MessageKey]: Key extends `permission.${infer Name}` ? Name & PermissionsString : never;
}[MessageKey];

const POWERS = [
  'Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageMessages', 'ManageThreads',
  'ManageWebhooks', 'ManageNicknames', 'ManageGuildExpressions', 'ManageEvents', 'ViewAuditLog',
  'BanMembers', 'KickMembers', 'ModerateMembers', 'MuteMembers', 'DeafenMembers', 'MoveMembers',
  'MentionEveryone',
] as const satisfies PermissionsString[]; // prettier-ignore

/** True if giving this role to someone cannot make them a moderator. */
export function isHarmless(role: Role): boolean {
  return !POWERS.some((power) => role.permissions.has(power, false));
}

export function isWritable({ channels, members }: Guild, channelId: string): boolean {
  const channel = channels.cache.get(channelId);
  const needed: KnownPermission[] = ['ViewChannel', 'SendMessages', 'AttachFiles'];
  return Boolean(
    channel?.isTextBased() && members.me && channel.permissionsFor(members.me).has(needed),
  );
}

/** Refuses a channel that the bot could not write to later, when nobody is watching. */
export function requireWritable(guild: Guild, channelId: string): void {
  if (isWritable(guild, channelId)) return;
  throw new UserError('settings.channel.notWritable', { channel: `<#${channelId}>` });
}

export interface AccessRequirements {
  name: string;
  permission?: KnownPermission;
  /** Enough for a part of the command. The command itself checks which part. */
  partPermission?: KnownPermission | undefined;
  botPermissions?: readonly KnownPermission[];
}

export interface AccessSubject {
  userId: string;
  roleIds: readonly string[];
  permissions: Readonly<PermissionsBitField>;
  botPermissions: Readonly<PermissionsBitField>;
  /** The channel, then its parents: a rule on a category covers its channels and their threads. */
  channelIds: readonly string[];
}

export type AccessCheckName = 'module' | 'command' | 'rules' | 'channel' | 'permission' | 'bot';

export interface AccessCheck {
  name: AccessCheckName;
  failure?: { key: MessageKey; params?: (t: Translator) => MessageParams };
}

/**
 * Every check for one command, in the order the user should fix them. The router stops at the first
 * failure and /diagnose shows them all, so both always agree.
 */
export function checkAccess(
  command: AccessRequirements,
  module: string,
  config: GuildConfig,
  subject: AccessSubject,
): AccessCheck[] {
  const rules = config.rules.filter((rule) => rule.command === command.name);
  const memberIds = new Set([subject.userId, ...subject.roleIds]);
  const channelIds = new Set(subject.channelIds);
  const matches = (kind: 'member' | 'channel', effect: RuleEffect) => {
    const ids = kind === 'channel' ? channelIds : memberIds;
    const relevant = rules.filter(
      (rule) => rule.effect === effect && (rule.subjectType === 'channel') === (kind === 'channel'),
    );
    return { any: relevant.length > 0, hit: relevant.some((rule) => ids.has(rule.subjectId)) };
  };

  const allowedMembers = matches('member', 'allow');
  const allowedChannels = matches('channel', 'allow');
  const moduleOn = config.modules.get(module)?.enabled === true;
  // Whoever has the permission keeps the command, whoever else is allowed. Only a deny rule takes it
  // away. A command without a permission is for everyone, so there an allow rule is a limit.
  const isLimited =
    !command.permission && !subject.permissions.has(PermissionFlagsBits.Administrator);
  const memberBlocked =
    matches('member', 'deny').hit || (isLimited && allowedMembers.any && !allowedMembers.hit);
  const channelBlocked =
    matches('channel', 'deny').hit || (allowedChannels.any && !allowedChannels.hit);
  const permissionMissing =
    command.permission !== undefined &&
    !allowedMembers.hit &&
    !subject.permissions.has(command.permission) &&
    !(command.partPermission && subject.permissions.has(command.partPermission));
  const botMissing = (command.botPermissions ?? []).filter(
    (permission) => !subject.botPermissions.has(permission),
  );

  const { permission } = command;
  return [
    { name: 'module', ...(!moduleOn && { failure: { key: 'access.module' as const } }) },
    {
      name: 'command',
      ...(config.disabledCommands.has(command.name) && {
        failure: { key: 'access.command' as const },
      }),
    },
    { name: 'rules', ...(memberBlocked && { failure: { key: 'access.rules' as const } }) },
    { name: 'channel', ...(channelBlocked && { failure: { key: 'access.channel' as const } }) },
    {
      name: 'permission',
      ...(permissionMissing &&
        permission && {
          failure: {
            key: 'access.permission' as const,
            params: (t: Translator) => ({ permission: t(`permission.${permission}`) }),
          },
        }),
    },
    {
      name: 'bot',
      ...(botMissing.length > 0 && {
        failure: {
          key: 'access.bot' as const,
          params: (t: Translator) => ({
            permissions: botMissing.map((name) => t(`permission.${name}`)).join('، '),
          }),
        },
      }),
    },
  ];
}

export function accessSubject(member: GuildMember, channel: GuildBasedChannel): AccessSubject {
  const me = member.guild.members.me;
  const none = new PermissionsBitField();
  const parent = channel.parent;
  return {
    userId: member.id,
    roleIds: [...member.roles.cache.keys()],
    permissions: channel.permissionsFor(member) ?? none,
    botPermissions: (me && channel.permissionsFor(me)) ?? none,
    channelIds: [channel.id, parent?.id, parent?.parentId].filter((id) => typeof id === 'string'),
  };
}
