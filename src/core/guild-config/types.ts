import type { z } from 'zod';
import type { Locale } from '../i18n.js';
import type { LogIgnore, LogRoute, LogScope } from '../log-routes.js';

/** What the settings service needs to know about a module. */
export interface ModuleSettings<Config extends Record<string, unknown> = Record<string, unknown>> {
  schema: z.ZodType<Config>;
  defaults: Config;
  version: number;
  enabledByDefault: boolean;
  /** The bot cannot be configured without this module, so it has no off switch. */
  alwaysOn?: boolean;
}

export interface ModuleState {
  enabled: boolean;
  config: Record<string, unknown>;
  /** 0 until the first change. Panels send it back so that two editors cannot overwrite each other. */
  revision: number;
}

export type RuleSubjectType = 'role' | 'user' | 'channel';
export type RuleEffect = 'allow' | 'deny';

export interface CommandRule {
  command: string;
  subjectType: RuleSubjectType;
  subjectId: string;
  effect: RuleEffect;
}

export interface AliasEntry {
  alias: string;
  command: string;
  presetArgs: string;
}

export interface GuildConfig {
  guildId: string;
  locale: Locale;
  timezone: string;
  modules: ReadonlyMap<string, ModuleState>;
  rules: readonly CommandRule[];
  disabledCommands: ReadonlySet<string>;
  /** Keyed by the normalized alias. Built-in aliases are already merged in. */
  aliases: ReadonlyMap<string, AliasEntry>;
  /** Read them with `logChannel` and `isIgnored`. */
  logRoutes: ReadonlyMap<LogScope, LogRoute>;
  logIgnores: readonly LogIgnore[];
}
