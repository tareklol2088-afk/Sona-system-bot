import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { describe, expect, it } from 'vitest';
import type { CommandRule, GuildConfig } from '../core/guild-config/types.js';
import { checkAccess, type AccessRequirements, type AccessSubject } from './access.js';

const command = {
  name: 'ban',
  permission: 'ManageGuild',
  botPermissions: ['SendMessages'],
} as const;

const rule = (
  effect: CommandRule['effect'],
  subjectType: CommandRule['subjectType'],
  subjectId: string,
): CommandRule => ({ command: 'ban', effect, subjectType, subjectId });

function failures(options: {
  command?: AccessRequirements;
  rules?: CommandRule[];
  permissions?: bigint;
  bot?: bigint;
  enabled?: boolean;
  isOff?: boolean;
}) {
  const config: GuildConfig = {
    guildId: '1',
    locale: 'ar',
    timezone: 'UTC',
    modules: new Map([['mod', { enabled: options.enabled ?? true, config: {}, revision: 0 }]]),
    rules: options.rules ?? [],
    disabledCommands: new Set(options.isOff ? ['ban'] : []),
    aliases: new Map(),
    logRoutes: new Map(),
    logIgnores: [],
  };
  const subject: AccessSubject = {
    userId: 'user',
    roleIds: ['guild', 'role'],
    permissions: new PermissionsBitField(options.permissions ?? 0n),
    botPermissions: new PermissionsBitField(options.bot ?? PermissionFlagsBits.SendMessages),
    channelIds: ['thread', 'channel', 'category'],
  };
  return checkAccess(options.command ?? command, 'mod', config, subject)
    .filter((check) => check.failure)
    .map((check) => check.name);
}

describe('checkAccess', () => {
  const manager = PermissionFlagsBits.ManageGuild;

  it('uses the default permission when there are no rules', () => {
    expect(failures({ permissions: manager })).toEqual([]);
    expect(failures({})).toEqual(['permission']);
  });

  it('keeps a command that is off from everyone', () => {
    const permissions = PermissionFlagsBits.Administrator;
    expect(failures({ permissions, isOff: true })).toEqual(['command']);
  });

  it('lets an allowed role in without the permission', () => {
    expect(failures({ rules: [rule('allow', 'role', 'role')] })).toEqual([]);
  });

  it('leaves the command to everyone with the permission when others are allowed', () => {
    const rules = [rule('allow', 'role', 'other')];
    expect(failures({ rules, permissions: manager })).toEqual([]);
    expect(failures({ rules })).toEqual(['permission']);
  });

  it('limits a command that is for everyone, except for administrators', () => {
    const open = { ...command, permission: undefined };
    const rules = [rule('allow', 'role', 'other')];
    expect(failures({ rules, permissions: manager, command: open })).toEqual(['rules']);
    const permissions = PermissionFlagsBits.Administrator;
    expect(failures({ rules, permissions, command: open })).toEqual([]);
  });

  it('puts deny above allow', () => {
    const rules = [rule('allow', 'role', 'role'), rule('deny', 'user', 'user')];
    expect(failures({ rules })).toEqual(['rules']);
  });

  it('applies a category rule to its threads', () => {
    const permissions = manager;
    expect(failures({ permissions, rules: [rule('deny', 'channel', 'category')] })).toEqual([
      'channel',
    ]);
    expect(failures({ permissions, rules: [rule('allow', 'channel', 'category')] })).toEqual([]);
    expect(failures({ permissions, rules: [rule('allow', 'channel', 'other')] })).toEqual([
      'channel',
    ]);
  });

  it('reports every problem at once', () => {
    expect(failures({ enabled: false, bot: 0n })).toEqual(['module', 'permission', 'bot']);
  });
});
