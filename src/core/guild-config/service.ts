import { UserError } from '../errors.js';
import type { Locale } from '../i18n.js';
import type { IgnoreKind, LogScope, RouteMode } from '../log-routes.js';
import type { Logger } from '../logger.js';
import type { GuildConfigRepository } from './repository.js';
import type {
  AliasEntry,
  GuildConfig,
  ModuleSettings,
  ModuleState,
  RuleEffect,
  RuleSubjectType,
} from './types.js';

export interface SettingsChange {
  guildId: string;
  actorId: string;
  /** `guild`, or a kind and a name: `module:clear`, `rules:ban`, `alias:بان`, `log:messages`. */
  subject: string;
  before: unknown;
  after: unknown;
}

export interface ModulePatch {
  enabled?: boolean;
  config?: Record<string, unknown>;
}

/** Settings of every guild, cached in memory. Knows nothing about Discord, so a web dashboard can use it. */
export class GuildConfigService {
  /** Holds promises, so a load that started before an invalidation is never cached after it. */
  private readonly cache = new Map<string, Promise<GuildConfig>>();

  constructor(
    private readonly repository: GuildConfigRepository,
    private readonly modules: ReadonlyMap<string, ModuleSettings>,
    private readonly builtInAliases: readonly AliasEntry[],
    private readonly logger: Logger,
    private readonly onChange: (change: SettingsChange) => void,
  ) {}

  get(guildId: string): Promise<GuildConfig> {
    const cached = this.cache.get(guildId);
    if (cached) return cached;
    const loading = this.load(guildId);
    this.cache.set(guildId, loading);
    loading.catch(() => {
      if (this.cache.get(guildId) === loading) this.cache.delete(guildId);
    });
    return loading;
  }

  invalidate(guildId: string): void {
    this.cache.delete(guildId);
  }

  async updateGuild(
    guildId: string,
    actorId: string,
    patch: { locale?: Locale; timezone?: string },
  ): Promise<void> {
    if (patch.timezone !== undefined && !isTimezone(patch.timezone)) {
      throw new UserError('settings.timezone.invalid', { value: patch.timezone });
    }
    await this.change(guildId, async (tx) => {
      const before = await this.repository.updateGuild(tx, guildId, patch);
      return { actorId, subject: 'guild', before, after: { ...before, ...patch } };
    });
  }

  async updateModule(
    guildId: string,
    actorId: string,
    name: string,
    expectedRevision: number,
    patch: ModulePatch,
  ): Promise<void> {
    const settings = this.moduleSettings(name);
    if (settings.alwaysOn && patch.enabled === false) {
      throw new Error(`module ${name} cannot be disabled`);
    }
    await this.change(guildId, async (tx) => {
      const row = await this.repository.findModule(tx, guildId, name);
      const before = this.resolveModule(guildId, name, settings, row);
      const after = {
        enabled: patch.enabled ?? before.enabled,
        config: settings.schema.parse({ ...before.config, ...patch.config }),
      };
      const saved = await this.repository.saveModule(
        tx,
        { guildId, module: name, configVersion: settings.version, updatedBy: actorId, ...after },
        expectedRevision,
      );
      if (!saved) throw new UserError('settings.conflict');
      return {
        actorId,
        subject: `module:${name}`,
        before: { enabled: before.enabled, config: before.config },
        after,
      };
    });
  }

  async replaceRules(
    guildId: string,
    actorId: string,
    command: string,
    effect: RuleEffect,
    subjectTypes: readonly RuleSubjectType[],
    subjects: readonly { type: RuleSubjectType; id: string }[],
  ): Promise<void> {
    await this.change(guildId, async (tx) => {
      const before = await this.repository.replaceRules(
        tx,
        guildId,
        command,
        effect,
        subjectTypes,
        subjects,
      );
      const describe = (type: string, id: string) => `${type}:${id}`;
      return {
        actorId,
        subject: `rules:${command}`,
        before: { [effect]: before.map((r) => describe(r.subjectType, r.subjectId)) },
        after: { [effect]: subjects.map((s) => describe(s.type, s.id)) },
      };
    });
  }

  async setCommand(guildId: string, actorId: string, command: string, isOn: boolean) {
    await this.change(guildId, async (tx) => {
      const enabled = await this.repository.setCommand(tx, guildId, command, isOn);
      return {
        ...{ actorId, subject: `command:${command}` },
        ...{ before: { enabled }, after: { enabled: isOn } },
      };
    });
  }

  async setEveryLogRoute(guildId: string, actorId: string, channelId: string): Promise<void> {
    await this.change(guildId, async (tx) => {
      await this.repository.setEveryRoute(tx, guildId, channelId);
      return { actorId, subject: 'log:all', before: null, after: { mode: 'channel', channelId } };
    });
  }

  async setLogRoute(
    guildId: string,
    actorId: string,
    scope: LogScope,
    route: { mode: RouteMode; channelId: string | null } | null,
  ): Promise<void> {
    await this.change(guildId, async (tx) => {
      const before = await this.repository.setRoute(tx, guildId, scope, route);
      return { actorId, subject: `log:${scope}`, before: before ?? null, after: route };
    });
  }

  async replaceLogIgnores(
    guildId: string,
    actorId: string,
    kind: IgnoreKind,
    subjectIds: readonly string[],
  ): Promise<void> {
    await this.change(guildId, async (tx) => {
      const before = await this.repository.replaceIgnores(tx, guildId, kind, subjectIds);
      return { actorId, subject: `log-ignore:${kind}`, before, after: subjectIds };
    });
  }

  /** Returns what stopped now. Empty if the channel had no route, or was handled before. */
  async stopLogRoutes(guildId: string, channelId: string): Promise<LogScope[]> {
    const stopped = await this.repository.stopRoutes(guildId, channelId);
    if (stopped.length > 0) this.invalidate(guildId);
    return stopped;
  }

  /** What was changed here, the newest first, from before the entry `beforeId`. */
  async history(guildId: string, limit: number, beforeId: string | null) {
    const rows = await this.repository.audit(guildId, limit, beforeId);
    return rows.map(({ id, ...row }) => ({ ...row, id: String(id) }));
  }

  /** For a change that was saved elsewhere: writes it to the audit and tells whoever listens. */
  record({ guildId, ...change }: SettingsChange): Promise<void> {
    return this.change(guildId, () => Promise.resolve(change));
  }

  /** Saves, clears the cache, then tells whoever listens. */
  private async change(
    guildId: string,
    work: Parameters<GuildConfigRepository['change']>[1],
  ): Promise<void> {
    const change = await this.repository.change(guildId, work);
    this.invalidate(guildId);
    this.onChange({ guildId, ...change });
  }

  private moduleSettings(name: string): ModuleSettings {
    const settings = this.modules.get(name);
    if (!settings) throw new Error(`unknown module ${name}`);
    return settings;
  }

  private async load(guildId: string): Promise<GuildConfig> {
    const stored = await this.repository.load(guildId);
    const rows = new Map(stored.modules.map((row) => [row.module, row]));
    const modules = new Map(
      [...this.modules].map(([name, settings]) => [
        name,
        this.resolveModule(guildId, name, settings, rows.get(name)),
      ]),
    );

    const aliases = new Map(this.builtInAliases.map((entry) => [entry.alias, entry]));
    for (const { alias, command, presetArgs, disabled } of stored.aliases) {
      if (disabled) aliases.delete(alias);
      else aliases.set(alias, { alias, command, presetArgs });
    }

    return {
      guildId,
      locale: stored.guild.locale,
      timezone: stored.guild.timezone,
      modules,
      rules: stored.rules,
      disabledCommands: new Set(stored.disabled.map(({ command }) => command)),
      aliases,
      logRoutes: new Map(stored.routes.map((route) => [route.scope, route])),
      logIgnores: stored.ignores,
    };
  }

  private resolveModule(
    guildId: string,
    name: string,
    settings: ModuleSettings,
    row: { enabled: boolean; config: Record<string, unknown>; revision: number } | undefined,
  ): ModuleState {
    if (!row) {
      return { enabled: settings.enabledByDefault, config: settings.defaults, revision: 0 };
    }
    // Defaults first, so a setting added in a newer version has a value in older rows.
    const parsed = settings.schema.safeParse({ ...settings.defaults, ...row.config });
    if (!parsed.success) {
      this.logger.error(
        { guildId, module: name, err: parsed.error },
        'stored settings are invalid',
      );
    }
    return {
      enabled: settings.alwaysOn ? true : row.enabled && parsed.success,
      config: parsed.success ? parsed.data : settings.defaults,
      revision: row.revision,
    };
  }
}

function isTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
