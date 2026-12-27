import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
} from 'drizzle-orm/pg-core';
import { moment, oneOf, snowflake } from './columns.js';
import { IGNORE_KINDS, logGroups, logTypes, ROUTE_MODES, type LogScope } from './log-routes.js';

export const guilds = pgTable(
  'guilds',
  {
    id: snowflake('id').primaryKey(),
    locale: text('locale', { enum: ['ar', 'en'] })
      .notNull()
      .default('ar'),
    timezone: text('timezone').notNull().default('Africa/Cairo'),
    joinedAt: moment('joined_at').notNull().defaultNow(),
    leftAt: moment('left_at'),
  },
  (t) => [check('guilds_locale', sql`${t.locale} IN ('ar', 'en')`)],
);

export const guildId = () =>
  snowflake('guild_id')
    .notNull()
    .references(() => guilds.id, { onDelete: 'cascade' });

export const moduleSettings = pgTable(
  'module_settings',
  {
    guildId: guildId(),
    module: text('module').notNull(),
    enabled: boolean('enabled').notNull(),
    config: jsonb('config').$type<Record<string, unknown>>().notNull(),
    configVersion: integer('config_version').notNull(),
    revision: integer('revision').notNull().default(1),
    updatedBy: snowflake('updated_by').notNull(),
    updatedAt: moment('updated_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.guildId, t.module] })],
);

export const settingsAudit = pgTable(
  'settings_audit',
  {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    guildId: guildId(),
    actorId: snowflake('actor_id').notNull(),
    /** What changed: `guild`, or a kind and a name, such as `module:clear`. */
    subject: text('subject').notNull(),
    before: jsonb('before'),
    after: jsonb('after'),
    createdAt: moment('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('settings_audit_guild_time').on(t.guildId, t.createdAt),
    index('settings_audit_time').on(t.createdAt),
  ],
);

export const commandRules = pgTable(
  'command_rules',
  {
    guildId: guildId(),
    command: text('command').notNull(),
    subjectType: text('subject_type', { enum: ['role', 'user', 'channel'] }).notNull(),
    subjectId: snowflake('subject_id').notNull(),
    effect: text('effect', { enum: ['allow', 'deny'] }).notNull(),
  },
  (t) => [
    // One row per subject: the same role cannot be both allowed and denied.
    primaryKey({ columns: [t.guildId, t.command, t.subjectType, t.subjectId] }),
    check('command_rules_subject_type', sql`${t.subjectType} IN ('role', 'user', 'channel')`),
    check('command_rules_effect', sql`${t.effect} IN ('allow', 'deny')`),
  ],
);

/** Commands that nobody can use in a server. */
export const disabledCommands = pgTable(
  'disabled_commands',
  { guildId: guildId(), command: text('command').notNull() },
  (t) => [primaryKey({ columns: [t.guildId, t.command] })],
);

export const commandAliases = pgTable(
  'command_aliases',
  {
    guildId: guildId(),
    /** Normalized form, see normalizeArabic. */
    alias: text('alias').notNull(),
    command: text('command').notNull(),
    presetArgs: text('preset_args').notNull().default(''),
    /** A disabled row hides a built-in alias of the same name. */
    disabled: boolean('disabled').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.guildId, t.alias] })],
);

/** Where each kind of log goes. A row is for one type or for a whole group. */
export const logRoutes = pgTable(
  'log_routes',
  {
    guildId: guildId(),
    scope: text('scope').$type<LogScope>().notNull(),
    mode: text('mode', { enum: ROUTE_MODES }).notNull(),
    channelId: snowflake('channel_id'),
    /** Set when the channel was deleted, so that staff is told only once. */
    stoppedAt: moment('stopped_at'),
  },
  (t) => [
    primaryKey({ columns: [t.guildId, t.scope] }),
    check('log_routes_scope', oneOf(t.scope, [...logGroups, ...logTypes])),
    check('log_routes_mode', oneOf(t.mode, ROUTE_MODES)),
    check('log_routes_channel', sql`(${t.mode} = 'channel') = (${t.channelId} IS NOT NULL)`),
  ],
);

export const logIgnores = pgTable(
  'log_ignores',
  {
    guildId: guildId(),
    kind: text('kind', { enum: IGNORE_KINDS }).notNull(),
    subjectId: snowflake('subject_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.guildId, t.kind, t.subjectId] }),
    check('log_ignores_kind', oneOf(t.kind, IGNORE_KINDS)),
  ],
);
