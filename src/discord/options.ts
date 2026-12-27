import type {
  BaseInteraction,
  SlashCommandBuilder,
  SlashCommandSubcommandBuilder,
} from 'discord.js';
import { parseDuration, type Duration } from '../core/duration.js';
import { UserError } from '../core/errors.js';
import type { MessageKey } from '../core/i18n.js';
import { describe } from './slash.js';

export type OptionHolder = SlashCommandBuilder | SlashCommandSubcommandBuilder;

export function addUser(to: OptionHolder, required = true): void {
  to.addUserOption((option) =>
    describe(option.setName('user'), 'option.user').setRequired(required),
  );
}

export function addRole(
  to: OptionHolder,
  key: MessageKey = 'option.role',
  options: { name?: string; required?: boolean } = {},
): void {
  const { name = 'role', required = true } = options;
  to.addRoleOption((option) => describe(option.setName(name), key).setRequired(required));
}

export function addText(
  to: OptionHolder,
  name: string,
  key: MessageKey,
  options: { required?: boolean; maxLength?: number } = {},
): void {
  to.addStringOption((option) =>
    describe(option.setName(name), key)
      .setMaxLength(options.maxLength ?? 32)
      .setRequired(options.required ?? false),
  );
}

export function addNumber(to: OptionHolder, name: string, key: MessageKey, max?: number): void {
  to.addIntegerOption((option) => {
    describe(option.setName(name), key).setMinValue(1).setRequired(true);
    return max === undefined ? option : option.setMaxValue(max);
  });
}

/** What was typed in a `textModal`, or null before it was sent. */
export const modalText = (interaction: BaseInteraction): string | null =>
  interaction.isModalSubmit() ? interaction.fields.getTextInputValue('value').trim() : null;

export function readDuration(text: string | null, longTerm = false): Duration | undefined {
  if (text === null) return undefined;
  const duration = parseDuration(text, longTerm);
  if (duration === undefined) throw new UserError('duration.invalid', { text });
  return duration;
}

/** Reads a mention or an ID at the start of the text. */
export function takeUser(args: string): { userId: string; rest: string } | null {
  const match = /^(?:<@!?(\d{17,20})>|(\d{17,20})(?=\s|$))\s*([\s\S]*)$/.exec(args);
  const userId = match?.[1] ?? match?.[2];
  return userId ? { userId, rest: (match?.[3] ?? '').trim() } : null;
}
