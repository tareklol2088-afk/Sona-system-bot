import {
  ApplicationCommandOptionType as Type,
  type APIApplicationCommandBasicOption,
  type APIApplicationCommandOption,
  type APIApplicationCommandSubcommandOption,
  type Attachment,
  type GuildBasedChannel,
  type GuildMember,
  type Message,
  type User,
} from 'discord.js';
import { takeDuration } from '../core/duration.js';
import { toLatinDigits } from '../core/text.js';
import type { CommandInput, CommandOptions, Getter } from './command-options.js';
import { refusal } from './errors.js';
import { findMember } from './members.js';
import type { Command } from './module.js';
import { slashJson } from './slash.js';

/** Options that are read in order from the start of the text. */
class TextOptions implements CommandOptions {
  readonly strings = new Map<string, string>();
  readonly integers = new Map<string, number>();
  readonly users = new Map<string, User>();
  readonly members = new Map<string, GuildMember>();
  readonly roles = new Map<string, { id: string }>();
  readonly channels = new Map<string, GuildBasedChannel>();
  readonly attachments = new Map<string, Attachment>();

  readonly getString = getter(this.strings);
  readonly getInteger = getter(this.integers);
  readonly getUser = getter(this.users);
  readonly getRole = getter(this.roles);
  readonly getChannel = getter(this.channels);
  readonly getAttachment = getter(this.attachments);

  constructor(private readonly subcommand: string | undefined) {}

  getMember(name: string): GuildMember | null {
    return this.members.get(name) ?? null;
  }

  getSubcommand(): string {
    if (this.subcommand === undefined) throw new Error('This command has no subcommands');
    return this.subcommand;
  }
}

function getter<T>(values: ReadonlyMap<string, T>): Getter<T> {
  function get(name: string, required: true): T;
  function get(name: string, required?: boolean): T | null;
  function get(name: string, required = false): T | null {
    const value = values.get(name);
    if (value === undefined && required) throw new Error(`The option ${name} is missing`);
    return value ?? null;
  }
  return get;
}

const isSubcommand = (
  option: APIApplicationCommandOption,
): option is APIApplicationCommandSubcommandOption => option.type === Type.Subcommand;

const isBasic = (option: APIApplicationCommandOption): option is APIApplicationCommandBasicOption =>
  option.type !== Type.Subcommand && option.type !== Type.SubcommandGroup;

/** Splits the first word from the rest. */
export function takeWord(text: string): [word: string, rest: string] {
  const [, word = '', rest = ''] = /^(\S*)\s*([\s\S]*)$/.exec(text.trim()) ?? [];
  return [word, rest];
}

/**
 * Reads the text after a command by the options of its slash form, in the same order.
 * Null unless the whole text fits them.
 */
export async function readTextOptions(
  command: Command,
  message: Message<true>,
  args: string,
): Promise<CommandInput | null> {
  const declared = slashJson(command).options ?? [];
  const subcommands = declared.filter(isSubcommand);
  let list = declared.filter(isBasic);
  let rest = args.trim();
  let name: string | undefined;
  if (subcommands.length > 0) {
    const [word, after] = takeWord(rest);
    const subcommand = subcommands.find((one) => one.name === word.toLowerCase());
    if (!subcommand) return null;
    name = subcommand.name;
    list = subcommand.options ?? [];
    rest = after;
  }

  const options = new TextOptions(name);
  const files = [...message.attachments.values()];
  for (const [index, option] of list.entries()) {
    const isLast = !list.slice(index + 1).some(({ type }) => type !== Type.Attachment);
    const left =
      option.type === Type.Attachment
        ? takeFile(options, option.name, files, rest)
        : await takeOption(options, option, message, rest, isLast);
    if (left !== null) rest = left;
    else if (option.required) return null;
  }
  return rest === '' ? { options } : null;
}

function takeFile(options: TextOptions, name: string, files: Attachment[], rest: string) {
  const file = files.shift();
  if (!file) return null;
  options.attachments.set(name, file);
  return rest;
}

/** Saves the option and returns the text after it, or null if the text does not start with one. */
async function takeOption(
  options: TextOptions,
  option: APIApplicationCommandBasicOption,
  { guild, client }: Message<true>,
  text: string,
  isLast: boolean,
): Promise<string | null> {
  const [word, rest] = takeWord(text);
  if (word === '') return null;
  const { name } = option;
  switch (option.type) {
    case Type.User: {
      const userId = /^(?:<@!?(\d{17,20})>|(\d{17,20}))$/.exec(word)?.slice(1).find(Boolean);
      if (!userId) return null;
      const member = await findMember(guild, userId);
      if (member) options.members.set(name, member);
      try {
        options.users.set(name, member?.user ?? (await client.users.fetch(userId)));
      } catch (error) {
        throw refusal(error);
      }
      return rest;
    }
    case Type.Role: {
      const roleId = /^(?:<@&)?(\d{17,20})>?$/.exec(word)?.[1];
      const role = roleId && guild.roles.cache.get(roleId);
      if (!role) return null;
      options.roles.set(name, role);
      return rest;
    }
    case Type.Channel: {
      const channelId = /^(?:<#)?(\d{17,20})>?$/.exec(word)?.[1];
      const channel = channelId && guild.channels.cache.get(channelId);
      if (!channel) return null;
      const types: readonly number[] | undefined = option.channel_types;
      if (types && !types.includes(channel.type)) return null;
      options.channels.set(name, channel);
      return rest;
    }
    case Type.Integer: {
      const digits = toLatinDigits(word);
      const number = /^\d{1,9}$/.test(digits) ? Number(digits) : null;
      const choices = 'choices' in option ? option.choices : undefined;
      if (choices) {
        const choice = choices.find((one) => one.value === number || one.name === word);
        if (!choice) return null;
        options.integers.set(name, choice.value);
        return rest;
      }
      const { min_value: min = 0, max_value: max = Infinity } =
        'min_value' in option || 'max_value' in option ? option : {};
      if (number === null || number < min || number > max) return null;
      options.integers.set(name, number);
      return rest;
    }
    case Type.String: {
      const choices = 'choices' in option ? option.choices : undefined;
      if (choices) {
        const choice = choices.find(({ value }) => value === word.toLowerCase());
        if (!choice) return null;
        options.strings.set(name, choice.value);
        return rest;
      }
      const taken = isLast ? { value: text, rest: '' } : takeText(name, text);
      const { min_length: min = 0, max_length: max = Infinity } =
        'min_length' in option || 'max_length' in option ? option : {};
      if (!taken || taken.value.length < min || taken.value.length > max) return null;
      options.strings.set(name, taken.value);
      return taken.rest;
    }
    default:
      return null;
  }
}

/** Text before another option ends after the duration, the closing quote, or one word. */
function takeText(name: string, text: string): { value: string; rest: string } | null {
  if (name === 'duration') {
    const { duration, rest } = takeDuration(text);
    if (duration === undefined) return null;
    return { value: text.slice(0, text.length - rest.length).trim(), rest };
  }
  const quoted = /^["«“]([^"»”]+)["»”]\s*([\s\S]*)$/.exec(text);
  if (quoted?.[1]) return { value: quoted[1].trim(), rest: quoted[2] ?? '' };
  const [value, rest] = takeWord(text);
  return { value, rest };
}

/** How to write the command after the prefix, one line for each subcommand. */
export function usageLines(command: Command, prefix: string): string[] {
  const declared = slashJson(command).options ?? [];
  const write = (parts: string[], options: readonly APIApplicationCommandOption[]) => {
    const words = options.map((option) => {
      const choices = 'choices' in option ? option.choices : undefined;
      const text =
        choices && choices.length <= 5
          ? choices.map(({ value }) => String(value)).join('|')
          : option.name;
      return option.required ? `<${text}>` : `[${text}]`;
    });
    return `\`${prefix}${[...parts, ...words].join(' ')}\``;
  };
  const subcommands = declared.filter(isSubcommand);
  if (subcommands.length === 0) return [write([command.name], declared)];
  return subcommands.map((one) => write([command.name, one.name], one.options ?? []));
}
