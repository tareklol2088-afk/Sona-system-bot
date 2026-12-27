import type { GuildConfig } from './guild-config/types.js';

/** Every kind of log line, by the group that shares a channel. */
export const LOG_GROUPS = {
  messages: [
    'message_delete', 'message_edit', 'message_bulk_delete', 'message_pin', 'clear',
    'transcript_save', 'reaction',
  ],
  members: ['member_join', 'member_leave', 'member_roles', 'member_nick'],
  moderation: ['case', 'ban', 'unban', 'kick', 'timeout', 'ban_transcript'],
  server: ['role', 'channel', 'emoji', 'sticker', 'invite', 'webhook', 'thread'],
  voice: ['voice_join', 'voice_leave', 'voice_move', 'voice_server_mute', 'voice_video', 'voice_self'],
  bot: ['command_use', 'settings_change'],
} as const satisfies Record<string, readonly string[]>; // prettier-ignore

export type LogGroup = keyof typeof LOG_GROUPS;
export type LogType = (typeof LOG_GROUPS)[LogGroup][number];
export type LogScope = LogGroup | LogType;

export const logGroups = Object.keys(LOG_GROUPS) as LogGroup[];
export const logTypes = logGroups.flatMap((group): LogType[] => [...LOG_GROUPS[group]]);
const groupsByType = new Map(
  logGroups.flatMap((group) => LOG_GROUPS[group].map((type) => [type as string, group] as const)),
);

export const isGroup = (scope: string): scope is LogGroup => Object.hasOwn(LOG_GROUPS, scope);
export const isScope = (value: string): value is LogScope =>
  isGroup(value) || groupsByType.has(value);

export function groupOf(type: LogType): LogGroup {
  const group = groupsByType.get(type);
  if (!group) throw new Error(`Log type ${type} has no group`);
  return group;
}

/** These happen all the time, so a group channel does not turn them on. */
const OFF_BY_DEFAULT: ReadonlySet<LogType> = new Set(['reaction', 'voice_self']);

/** `group`: uses the channel of the group. */
export const ROUTE_MODES = ['channel', 'group', 'off'] as const;
export type RouteMode = (typeof ROUTE_MODES)[number];

export interface LogRoute {
  scope: LogScope;
  mode: RouteMode;
  channelId: string | null;
  /** The channel was deleted. Nothing is sent until someone picks another one. */
  stoppedAt: Date | null;
}

export const IGNORE_KINDS = ['channel', 'role', 'user'] as const;
export type IgnoreKind = (typeof IGNORE_KINDS)[number];

export interface LogIgnore {
  kind: IgnoreKind;
  subjectId: string;
}

export const LOGGING_MODULE = 'logging';

export function routeMode(config: GuildConfig, type: LogType): RouteMode {
  const own = config.logRoutes.get(type);
  return own?.mode ?? (OFF_BY_DEFAULT.has(type) ? 'off' : 'group');
}

/** The channel for this kind of log, if it is on and the channel still exists. */
export function logChannel(config: GuildConfig, type: LogType): string | undefined {
  if (!config.modules.get(LOGGING_MODULE)?.enabled) return undefined;
  const mode = routeMode(config, type);
  if (mode === 'off') return undefined;
  const route = config.logRoutes.get(mode === 'channel' ? type : groupOf(type));
  return route?.stoppedAt ? undefined : (route?.channelId ?? undefined);
}

export function isIgnored(
  { logIgnores }: GuildConfig,
  subject: { channelIds?: readonly string[]; roleIds?: readonly string[]; userId?: string },
): boolean {
  const { channelIds = [], roleIds = [], userId } = subject;
  return logIgnores.some(({ kind, subjectId }) => {
    if (kind === 'channel') return channelIds.includes(subjectId);
    return kind === 'role' ? roleIds.includes(subjectId) : userId === subjectId;
  });
}
