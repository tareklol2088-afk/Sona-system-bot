/* eslint-disable @typescript-eslint/no-unused-vars -- the full bot uses these parameters */
import { PermissionFlagsBits, type GuildMember, type Role } from 'discord.js';
import type { Database } from '../../core/database.js';
import { UserError } from '../../core/errors.js';
import type { GuildConfig } from '../../core/guild-config/types.js';
import { isHarmless } from '../../discord/access.js';
import { refusal } from '../../discord/errors.js';
import type { Editor } from '../../discord/editing.js';
import type { Invocation } from '../../discord/module.js';

/** Why the bot cannot give or take this role, or null if it can. */
export function roleProblem(role: Role, _config: GuildConfig): UserError | null {
  const params = { role: `${role}` };
  if (role.id === role.guild.id) return new UserError('role.everyone');
  if (role.managed) return new UserError('role.managed', params);
  return role.editable ? null : new UserError('role.tooHigh', params);
}

/** For a role that the bot hands out by itself, so it must not make anyone a moderator. */
export function publicRoleProblem(role: Role, config: GuildConfig): UserError | null {
  if (!isHarmless(role)) return new UserError('settings.roles.unsafe', { role: `${role}` });
  return roleProblem(role, config);
}

const isAbove = ({ guild, id, roles }: GuildMember, role: Role) =>
  id === guild.ownerId || roles.highest.comparePositionTo(role) > 0;

/** Refuses a role that this member may not hand out, or that the bot cannot. */
export function requireRole({ config, member }: Editor, role: Role): void {
  const problem = roleProblem(role, config);
  if (problem) throw problem;
  if (!isAbove(member, role)) throw new UserError('role.aboveYou', { role: `${role}` });
  // A command rule can give this command to someone who cannot manage roles in Discord.
  if (!isHarmless(role) && !member.permissions.has(PermissionFlagsBits.ManageRoles)) {
    throw new UserError('settings.roles.unsafe', { role: `${role}` });
  }
}

export function requirePublicRole(context: Editor, role: Role): void {
  requireRole(context, role);
  if (!isHarmless(role)) throw new UserError('settings.roles.unsafe', { role: `${role}` });
}

export function findRole({ guild }: Pick<Invocation, 'guild'>, roleId: string): Role {
  const role = guild.roles.cache.get(roleId);
  if (!role) throw new UserError('role.unknown');
  return role;
}

/**
 * Throws if this member may not get or lose roles right now. Here it allows everyone. The full bot
 * checks more, so call it before `changeRoles` whenever a member asks for a role.
 */
export async function requireFree(_db: Database, _member: GuildMember): Promise<void> {}

/** Changes several roles in one request. Returns the names of what really changed. */
export async function changeRoles(
  member: GuildMember,
  change: { add?: readonly string[]; remove?: readonly string[] },
  reason: string,
): Promise<{ added: string[]; removed: string[] }> {
  const held = member.roles.cache;
  const added = (change.add ?? []).filter((id) => !held.has(id));
  const removed = (change.remove ?? []).filter((id) => held.has(id));
  const { guild, id: user } = member;
  const [first] = [...added, ...removed];
  if (!first) return { added, removed };
  try {
    if (added.length + removed.length > 1) {
      // This writes the whole list, and the cache may not have a role that was given just now.
      // The fresh copy stays out of the cache, so that the event about that role still arrives.
      const fresh = await guild.members.fetch({ user, force: true, cache: false });
      const kept = [...fresh.roles.cache.keys()].filter(
        (id) => id !== guild.id && !removed.includes(id),
      );
      await member.roles.set([...new Set([...kept, ...added])], reason);
    } else if (added.length > 0) await guild.members.addRole({ user, role: first, reason });
    else await guild.members.removeRole({ user, role: first, reason });
  } catch (error) {
    throw refusal(error);
  }
  return { added, removed };
}
