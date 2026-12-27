import type {
  AutocompleteFocusedOption,
  ButtonInteraction,
  Client,
  ClientEvents,
  Guild,
  GuildBasedChannel,
  GuildMember,
  Message,
  MessageComponentInteraction,
  ModalBuilder,
  ModalSubmitInteraction,
  SlashCommandBuilder,
} from 'discord.js';
import type { Database } from '../core/database.js';
import type { RecurringJob } from '../core/jobs.js';
import type { ErrorReporter } from '../core/error-reporter.js';
import type { Env } from '../core/env.js';
import type { GuildConfigService, SettingsChange } from '../core/guild-config/service.js';
import type { GuildConfig, ModuleSettings } from '../core/guild-config/types.js';
import type { MessageKey, Translator } from '../core/i18n.js';
import type { Logger } from '../core/logger.js';
import type { WorkerThread } from '../worker/worker-thread.js';
import type { View } from '../ui/view.js';
import type { AccessRequirements, KnownPermission } from './access.js';
import type { CommandInput } from './command-options.js';
import type { DataList, Editor } from './editing.js';
import type { Registry } from './registry.js';

/** What exists before the modules do. A module builds its own service from these. */
export interface ModuleDeps {
  client: Client;
  db: Database;
  env: Env;
  logger: Logger;
  worker: WorkerThread;
  pace: Pace;
}

/** How long to wait for more before acting. Tests use shorter times. */
export interface Pace {
  /** Discord writes the audit log a moment after the event itself. */
  auditMs: number;
  /** Log lines for one channel in this time become one message. */
  batchMs: number;
}

/** Shared services. Modules receive it and never create their own connections. */
export interface App {
  logger: Logger;
  registry: Registry;
  guildConfig: GuildConfigService;
  errors: ErrorReporter;
  /** Tells every module. Returns at once: a slow listener must not hold up the caller. */
  emit: <Name extends keyof BotEvents>(name: Name, event: BotEvents[Name]) => void;
  /** Round trip to the database, in milliseconds. */
  databaseLatency: () => Promise<number>;
}

export type CommandSource = 'slash' | 'prefix' | 'alias' | 'menu';

/** What happens inside the bot that a module other than its own may want to know. */
export interface BotEvents {
  commandUsed: {
    guildId: string;
    userId: string;
    channelId: string;
    command: string;
    source: CommandSource;
  };
  settingsChanged: SettingsChange;
}

/** Who called, where, and with which settings. The same for slash commands, aliases and buttons. */
export interface Invocation {
  app: App;
  guild: Guild;
  member: GuildMember;
  channel: GuildBasedChannel;
  config: GuildConfig;
  t: Translator;
  /** The message that ran the command, if it was a text command. The answer is then public. */
  trigger?: Message<true>;
}

export interface CommandChoice {
  name: string;
  value: string;
}

// Methods, not function properties: this lets Command<Input> be stored as Command<unknown>.
export interface Command<Input = unknown> extends AccessRequirements {
  description: MessageKey;
  /** Ignores command rules, so nobody can lock the admins out of the settings. */
  fixedAccess?: boolean;
  addOptions?(builder: SlashCommandBuilder): void;
  /** After the prefix it also reads text, in the order of the options. */
  readSlash(input: CommandInput): Input;
  /** For words other than the options of the slash command. */
  text?: {
    /** Built-in Arabic aliases, which also work without the prefix. */
    aliases: readonly string[];
    /** More aliases, each with a fixed text that goes before what the member types. */
    presets?: Readonly<Record<string, string>>;
    /** Returns null unless the whole text fits the command. */
    parse(args: string): Input | null;
    /** Reads only what `parse` accepts, because a wrong guess would do harm. */
    strict?: boolean;
  };
  autocomplete?(
    context: Invocation,
    focused: AutocompleteFocusedOption,
  ): CommandChoice[] | Promise<CommandChoice[]>;
  run(context: Invocation, input: Input): Promise<View>;
}

/** An entry in the Apps menu of a message. */
export interface MessageMenu {
  name: MessageKey;
  /** Using it needs the same access as running this command. */
  command: string;
  run(context: Invocation, message: Message<true>): Promise<View>;
}

export interface ComponentInvocation extends Invocation {
  interaction: MessageComponentInteraction<'cached'> | ModalSubmitInteraction<'cached'>;
  /** The last part of the custom id. */
  id: string;
}

export interface ComponentHandler {
  action: string;
  /** Pressing needs the same access as running this command. Null: the handler checks by itself. */
  command: string | null;
  /** For a message that everyone uses: the view is an answer only this member sees. */
  privateAnswer?: boolean;
  /** A view replaces the message, unless `privateAnswer`. A modal opens on top of it. */
  run(context: ComponentInvocation): Promise<View | ModalBuilder>;
}

/** For buttons in private messages, where there is no server and no member. */
export interface DirectHandler {
  action: string;
  /** A view is sent as a reply. A modal opens on top of the message. */
  run(context: {
    app: App;
    interaction: ButtonInteraction | ModalSubmitInteraction;
    id: string;
  }): Promise<View | ModalBuilder>;
}

export type SettingField = {
  key: string;
  label: MessageKey;
  /** Changing it hands out this power, so the editor must have it too. */
  requires?: KnownPermission;
} &
  /** `writable`: the bot writes there, so it must be a text channel that lets it. */
  (
    | { kind: 'channels'; max: number; writable?: boolean }
    /** `harmless` refuses roles with moderation permissions, because the bot gives this role out. */
    | { kind: 'roles'; max: number; harmless?: boolean }
    | { kind: 'choice'; many: boolean; options: readonly { value: string; label: MessageKey }[] }
    | { kind: 'integer'; min: number; max: number }
    | { kind: 'lines'; maxLines: number; maxLength: number }
  );

export type ModuleEvents = {
  [Name in keyof ClientEvents]?: (app: App, ...args: ClientEvents[Name]) => Promise<void>;
};

export type BotEventHandlers = {
  [Name in keyof BotEvents]?: (app: App, event: BotEvents[Name]) => Promise<void>;
};

/** Modules that have a translated name and description. */
export type ModuleName = {
  [Key in MessageKey]: Key extends `module.${infer Name}.name` ? Name : never;
}[MessageKey];

export interface ModuleDefinition {
  name: ModuleName;
  settings: ModuleSettings;
  /** What the settings page shows for this module. */
  fields: readonly SettingField[];
  /** Something to know before using it, shown under the description. */
  note?: MessageKey;
  /** Buttons to settings pages that the module draws by itself. */
  pages?: readonly { label: MessageKey; customId: string }[];
  /** Refuses settings that are not one of `fields`, such as rewards, if the editor may not choose them. */
  checkConfig?(editor: Editor, next: Record<string, unknown>): void;
  /** What the website shows and edits besides the settings. */
  lists?: readonly DataList[];
  /** What is wrong in this server besides permissions and fields, for /diagnose. */
  problems?(context: Editor): string[];
  /** Permissions the module needs across the server. The settings page warns when one is missing. */
  botPermissions: readonly KnownPermission[];
  commands: readonly Command[];
  menus?: readonly MessageMenu[];
  components: readonly ComponentHandler[];
  directComponents?: readonly DirectHandler[];
  onMessage?(app: App, message: Message<true>): Promise<void>;
  /** Other Discord events. Each handler checks by itself whether the module is on. */
  events?: ModuleEvents;
  botEvents?: BotEventHandlers;
  /** Before login. The bot does not start if it fails. */
  prepare?(app: App): Promise<void>;
  jobs?(app: App): RecurringJob[];
  /** Once after login: catch up with what happened while the bot was away. Ends early on `signal`. */
  onReady?(app: App, signal: AbortSignal): Promise<void>;
  /** Runs every few seconds to do work that is due in the database. Must be safe to repeat. */
  sweep?(app: App): Promise<void>;
  /** After the last event, while the database is still open. Must finish within a second or two. */
  onStop?(app: App): Promise<void>;
}

/** For commands without options. An alias runs one only when nothing follows it. */
export type NoInput = Record<string, never>;
export const noInput = (): NoInput => ({});
export const parseNoInput = (args: string): NoInput | null => (args === '' ? {} : null);
