import type { Guild, Role } from 'discord.js';
import { UserError } from '../../core/errors.js';
import type { GuildConfig } from '../../core/guild-config/types.js';
import { isHarmless } from '../../discord/access.js';
import { refusal } from '../../discord/errors.js';
import { findRole, publicRoleProblem, rolesLeft } from '../roles/module.js';
import { palettes, readable } from './palettes.js';
import type { ColorItem, Plan, State } from './schema.js';
import type { ColorRepository } from './repository.js';

export function lookup(guild: Guild, id: string) {
  try {
    return findRole({ guild }, id);
  } catch (error) {
    if (error instanceof UserError && error.key === 'role.unknown') return undefined;
    throw error;
  }
}
export function solid(role: Role) {
  return (
    role.colors.primaryColor !== 0 &&
    role.colors.secondaryColor == null &&
    role.colors.tertiaryColor == null
  );
}
export function hex(role: Role) {
  return '#' + role.colors.primaryColor.toString(16).padStart(6, '0').toUpperCase();
}
export function visible(guild: Guild, roles: ColorItem[]) {
  return roles.flatMap((item) => {
    const role = lookup(guild, item.id);
    return role && solid(role) && readable(hex(role)) && isHarmless(role) && !role.managed
      ? [{ ...item, role, hex: hex(role) }]
      : [];
  });
}
export async function current(repo: ColorRepository, guild: Guild) {
  const state = await repo.get(guild.id);
  const roles = state.roles.filter((item) => lookup(guild, item.id));
  return roles.length === state.roles.length ? state : repo.save(state, { roles });
}
export function checkPower(guild: Guild) {
  if (!guild.members.me?.permissions.has('ManageRoles')) throw new UserError('colors.permission');
}
export function recoverableRole(guild: Guild, { roles, plan }: State, color: string) {
  const pending = plan?.pending;
  if (pending?.hex !== color || pending.attemptedAt === undefined) return undefined;
  const earliest = pending.attemptedAt - 60_000;
  return guild.roles.cache.find(
    (role) =>
      role.name === pending.name &&
      role.createdTimestamp >= earliest &&
      role.permissions.bitfield === 0n &&
      !role.managed &&
      solid(role) &&
      hex(role) === color &&
      !roles.some((item) => item.id === role.id),
  );
}

export function checkRoom(guild: Guild, config: GuildConfig, state: State, plan: Plan) {
  const removing = state.roles.filter((r) => plan.targets.includes(r.id) && r.owned);
  for (const item of removing) {
    const role = lookup(guild, item.id);
    if (role) {
      const problem = publicRoleProblem(role, config);
      if (problem) throw problem;
    }
  }
  const kept = visible(
    guild,
    state.roles.filter((r) => !plan.targets.includes(r.id)),
  );
  const needed = plan.set
    ? palettes[plan.set].filter((h) => !kept.some((item) => item.hex === h)).length
    : 0;
  if (needed || removing.length) checkPower(guild);
  const pending = plan.pending?.hex;
  const recovering =
    pending &&
    plan.set &&
    palettes[plan.set].some((color) => color === pending) &&
    recoverableRole(guild, state, pending);
  const free = rolesLeft(guild) + removing.length + (recovering ? 1 : 0);
  if (needed > free) throw new UserError('colors.limit', { needed, free });
  return needed;
}

export async function affected(guild: Guild, targets: string[]) {
  if (!targets.length) return 0;
  const counts = await guild.roles.fetchMemberCounts().catch((error: unknown) => {
    throw refusal(error);
  });
  return targets.reduce((total, id) => total + (counts.get(id) ?? 0), 0);
}
