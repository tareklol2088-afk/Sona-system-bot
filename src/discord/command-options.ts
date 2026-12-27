import type { Attachment, GuildBasedChannel, GuildMember, User } from 'discord.js';

export interface Getter<T> {
  (name: string, required: true): T;
  (name: string, required?: boolean): T | null;
}

/** What a command reads its options from: a slash command, or a message after the prefix. */
export interface CommandOptions {
  getSubcommand(): string;
  getString: Getter<string>;
  getInteger: Getter<number>;
  getUser: Getter<User>;
  /** Null also if this user is not in the server. */
  getMember(name: string): GuildMember | null;
  getRole: Getter<{ id: string }>;
  getChannel: Getter<GuildBasedChannel>;
  getAttachment: Getter<Attachment>;
}

export interface CommandInput {
  options: CommandOptions;
}
