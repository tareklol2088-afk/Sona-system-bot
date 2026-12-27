import { RESTJSONErrorCodes, type Client, type Guild, type GuildMember } from 'discord.js';
import type { Logger } from '../core/logger.js';
import { hasCode } from './errors.js';

/** Discord allows one full list per server every 30 seconds. */
const FRESH_MS = 5 * 60_000;

const lists = new WeakMap<Guild, { at: number; done: Promise<unknown> }>();

/** Every member of the server. After the first time, events keep the cache complete. */
export async function allMembers(guild: Guild): Promise<GuildMember[]> {
  const { cache } = guild.members;
  let list = lists.get(guild);
  if (cache.size !== guild.memberCount && !(list && Date.now() - list.at < FRESH_MS)) {
    list = { at: Date.now(), done: guild.members.fetch() };
    lists.set(guild, list);
  }
  try {
    await list?.done;
  } catch (error) {
    lists.delete(guild);
    throw error;
  }
  return [...cache.values()];
}

/** Null if this user is not in the server. */
export async function findMember(guild: Guild, userId: string): Promise<GuildMember | null> {
  try {
    return await guild.members.fetch(userId);
  } catch (error) {
    if (hasCode(error, RESTJSONErrorCodes.UnknownMember, RESTJSONErrorCodes.UnknownUser)) {
      return null;
    }
    throw error;
  }
}

/** A small picture for a card. Null if Discord does not answer: the card is fine without it. */
export async function avatarUrl(
  client: Client,
  userId: string,
  logger: Logger,
): Promise<string | null> {
  try {
    const user = await client.users.fetch(userId);
    return user.displayAvatarURL({ size: 128 });
  } catch (error) {
    logger.info({ err: error, userId }, 'no picture for a card');
    return null;
  }
}
