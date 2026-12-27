import { RESTJSONErrorCodes, type ColorResolvable, type Guild, type Role } from 'discord.js';
import { hasCode, refusal } from '../../discord/errors.js';

/** Discord allows no more in one server. The role for everyone counts too. */
export const MAX_GUILD_ROLES = 250;

/** How many more roles fit into this server. */
export const rolesLeft = (guild: Guild): number =>
  Math.max(MAX_GUILD_ROLES - guild.roles.cache.size, 0);

/**
 * Makes a role without any permission, for the bot to hand out. It starts at the bottom of the
 * list. Save its ID at once, so that a restart does not make it again.
 */
export async function createPublicRole(
  guild: Guild,
  { name, color }: { name: string; color: ColorResolvable },
  reason: string,
): Promise<Role> {
  try {
    return await guild.roles.create({
      ...{ name, reason, permissions: [], hoist: false, mentionable: false },
      colors: { primaryColor: color },
    });
  } catch (error) {
    throw refusal(error);
  }
}

/** Puts these roles right below the role of the bot, the first one on top. One request for all. */
export async function placeBelowBot(guild: Guild, roleIds: readonly string[]): Promise<void> {
  const top = guild.members.me?.roles.highest;
  if (!top) throw new Error('The bot is not in its own member cache');
  const below = guild.roles.cache.filter(
    (role) => role.id !== guild.id && role.comparePositionTo(top) < 0,
  );
  const moved = roleIds.filter((id) => below.has(id));
  if (moved.length === 0) return;
  const others = [...below.values()]
    .filter(({ id }) => !moved.includes(id))
    .sort((a, b) => a.comparePositionTo(b))
    .map(({ id }) => id);
  const order = [...others, ...moved.toReversed()];
  try {
    await guild.roles.setPositions(order.map((role, index) => ({ role, position: index + 1 })));
  } catch (error) {
    throw refusal(error);
  }
}

/** Deletes a role that the bot made. Fine if someone deleted it before. */
export async function deletePublicRole(
  guild: Guild,
  roleId: string,
  reason: string,
): Promise<void> {
  if (!guild.roles.cache.has(roleId)) return;
  try {
    await guild.roles.delete(roleId, reason);
  } catch (error) {
    if (hasCode(error, RESTJSONErrorCodes.UnknownRole)) return;
    throw refusal(error);
  }
}
