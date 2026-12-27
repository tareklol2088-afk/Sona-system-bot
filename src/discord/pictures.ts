import type { Guild, GuildMember, User } from 'discord.js';
import { download } from '../core/download.js';
import type { Logger } from '../core/logger.js';

const MAX_BYTES = 4 * 1_024 ** 2;

/** Null without a picture. The card then shows the first letter of the name. */
export async function picture(url: string | null, logger: Logger): Promise<Buffer | null> {
  if (!url) return null;
  try {
    return await download(url, MAX_BYTES);
  } catch (error) {
    logger.info({ err: error }, 'a picture for a card could not be downloaded');
    return null;
  }
}

export const iconOf = (guild: Guild) => guild.iconURL({ extension: 'png', size: 256 });

export const avatarOf = (of: GuildMember | User, size: 128 | 256 | 1024 = 256) =>
  of.displayAvatarURL({ extension: 'png', size, forceStatic: true });
