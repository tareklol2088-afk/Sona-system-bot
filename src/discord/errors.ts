import { DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';
import { UserError } from '../core/errors.js';

export function hasCode(error: unknown, ...codes: RESTJSONErrorCodes[]): boolean {
  return error instanceof DiscordAPIError && codes.includes(Number(error.code));
}

/**
 * Turns a refusal into a message for the user. Anything else, such as a lost connection, is thrown
 * as it is, because the action may have happened.
 */
export function refusal(error: unknown): unknown {
  if (!(error instanceof DiscordAPIError) || error.status >= 500 || error.status === 429) {
    return error;
  }
  if (hasCode(error, RESTJSONErrorCodes.MissingPermissions, RESTJSONErrorCodes.MissingAccess)) {
    return new UserError('discord.forbidden');
  }
  if (hasCode(error, RESTJSONErrorCodes.UnknownMember)) return new UserError('target.notMember');
  if (hasCode(error, RESTJSONErrorCodes.UnknownUser)) return new UserError('target.unknown');
  return new UserError('discord.refused', { reason: error.message });
}
