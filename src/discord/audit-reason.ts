import type { User } from 'discord.js';

/** What our own actions say in the audit log. The bot is the executor there, not this member. */
export const actingFor = ({ id, username }: Pick<User, 'id' | 'username'>): string =>
  `${username} (${id})`;

/**
 * Who asked our bot, read back from a reason that starts with `actingFor`, maybe after a case
 * number. Only the start counts, because the rest is text that a moderator wrote.
 */
export const actedFor = (reason: string | null): string | undefined =>
  /^(?:\[#\d+\] )?[\w.]* ?\((\d{17,20})\)/.exec(reason ?? '')?.[1];
