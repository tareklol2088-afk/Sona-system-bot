import { and, desc, eq, inArray, isNull, lt, notInArray, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../database.js';
import type { Locale } from '../i18n.js';
import { logGroups, type IgnoreKind, type LogRoute, type LogScope } from '../log-routes.js';
import {
  commandAliases,
  commandRules,
  disabledCommands,
  guilds,
  logIgnores,
  logRoutes,
  moduleSettings,
  settingsAudit,
} from '../schema.js';
import type { CommandRule, RuleEffect, RuleSubjectType } from './types.js';

export const SETTINGS_CHANNEL = 'settings_changed';

export interface AuditEntry {
  guildId: string;
  actorId: string;
  subject: string;
  before: unknown;
  after: unknown;
}

export class GuildConfigRepository {
  constructor(private readonly db: Database) {}

  /** Runs a change, its audit row and the cache notification in one transaction. */
  change(
    guildId: string,
    work: (tx: Transaction) => Promise<Omit<AuditEntry, 'guildId'>>,
  ): Promise<Omit<AuditEntry, 'guildId'>> {
    return this.db.transaction(async (tx) => {
      const audit = await work(tx);
      await tx.insert(settingsAudit).values({ guildId, ...audit });
      await tx.execute(sql`SELECT pg_notify(${SETTINGS_CHANNEL}, ${guildId})`);
      return audit;
    });
  }

  async load(guildId: string) {
    await this.db.insert(guilds).values({ id: guildId }).onConflictDoNothing();
    const [guildRows, modules, rules, aliases, routes, ignores, disabled] = await Promise.all([
      this.db.select().from(guilds).where(eq(guilds.id, guildId)),
      this.db.select().from(moduleSettings).where(eq(moduleSettings.guildId, guildId)),
      this.db.select().from(commandRules).where(eq(commandRules.guildId, guildId)),
      this.db.select().from(commandAliases).where(eq(commandAliases.guildId, guildId)),
      this.db.select().from(logRoutes).where(eq(logRoutes.guildId, guildId)),
      this.db.select().from(logIgnores).where(eq(logIgnores.guildId, guildId)),
      this.db.select().from(disabledCommands).where(eq(disabledCommands.guildId, guildId)),
    ]);
    const guild = guildRows[0];
    if (!guild) throw new Error(`guild ${guildId} disappeared while loading`);
    return { guild, modules, rules, aliases, routes, ignores, disabled };
  }

  async updateGuild(
    tx: Transaction,
    guildId: string,
    patch: { locale?: Locale; timezone?: string },
  ): Promise<{ locale: Locale; timezone: string } | undefined> {
    const columns = { locale: guilds.locale, timezone: guilds.timezone };
    const [before] = await tx
      .select(columns)
      .from(guilds)
      .where(eq(guilds.id, guildId))
      .for('update');
    await tx.update(guilds).set(patch).where(eq(guilds.id, guildId));
    return before;
  }

  async findModule(tx: Transaction, guildId: string, module: string) {
    const [row] = await tx
      .select()
      .from(moduleSettings)
      .where(and(eq(moduleSettings.guildId, guildId), eq(moduleSettings.module, module)));
    return row;
  }

  /** Returns false if someone else saved after `expectedRevision` was read. */
  async saveModule(
    tx: Transaction,
    row: Omit<typeof moduleSettings.$inferInsert, 'revision' | 'updatedAt'>,
    expectedRevision: number,
  ): Promise<boolean> {
    const saved = await tx
      .insert(moduleSettings)
      .values(row)
      .onConflictDoUpdate({
        target: [moduleSettings.guildId, moduleSettings.module],
        set: {
          enabled: row.enabled,
          config: row.config,
          configVersion: row.configVersion,
          updatedBy: row.updatedBy,
          updatedAt: sql`now()`,
          revision: sql`${moduleSettings.revision} + 1`,
        },
        setWhere: eq(moduleSettings.revision, expectedRevision),
      })
      .returning({ revision: moduleSettings.revision });
    return saved.length > 0;
  }

  /** Replaces every rule of one command that has this effect and one of these subject types. */
  async replaceRules(
    tx: Transaction,
    guildId: string,
    command: string,
    effect: RuleEffect,
    subjectTypes: readonly RuleSubjectType[],
    subjects: readonly { type: RuleSubjectType; id: string }[],
  ): Promise<CommandRule[]> {
    // Serializes edits of the same guild, so two editors cannot interleave delete and insert.
    await tx.select({ id: guilds.id }).from(guilds).where(eq(guilds.id, guildId)).for('update');
    const before = await tx
      .delete(commandRules)
      .where(
        and(
          eq(commandRules.guildId, guildId),
          eq(commandRules.command, command),
          eq(commandRules.effect, effect),
          inArray(commandRules.subjectType, [...subjectTypes]),
        ),
      )
      .returning();
    if (subjects.length > 0) {
      await tx
        .insert(commandRules)
        .values(
          subjects.map((s) => ({ guildId, command, effect, subjectType: s.type, subjectId: s.id })),
        )
        .onConflictDoUpdate({
          target: [
            commandRules.guildId,
            commandRules.command,
            commandRules.subjectType,
            commandRules.subjectId,
          ],
          set: { effect },
        });
    }
    return before;
  }

  /** Records which guilds the bot is in now, including joins and leaves it missed while offline. */
  async syncGuilds(guildIds: readonly string[]): Promise<void> {
    if (guildIds.length > 0) {
      await this.db
        .insert(guilds)
        .values(guildIds.map((id) => ({ id })))
        .onConflictDoUpdate({ target: guilds.id, set: { leftAt: null } });
    }
    await this.db
      .update(guilds)
      .set({ leftAt: sql`now()` })
      .where(
        and(
          isNull(guilds.leftAt),
          guildIds.length > 0 ? notInArray(guilds.id, [...guildIds]) : undefined,
        ),
      );
  }

  async markJoined(guildId: string): Promise<void> {
    await this.db
      .insert(guilds)
      .values({ id: guildId })
      .onConflictDoUpdate({
        target: guilds.id,
        set: { leftAt: null, joinedAt: sql`now()` },
      });
  }

  async markLeft(guildId: string): Promise<void> {
    await this.db
      .update(guilds)
      .set({ leftAt: sql`now()` })
      .where(eq(guilds.id, guildId));
  }

  audit(guildId: string, limit: number, beforeId: string | null) {
    const { id, actorId, subject, before, after, createdAt } = settingsAudit;
    return this.db
      .select({ id, actorId, subject, before, after, createdAt })
      .from(settingsAudit)
      .where(
        and(
          eq(settingsAudit.guildId, guildId),
          beforeId === null ? undefined : lt(id, BigInt(beforeId)),
        ),
      )
      .orderBy(desc(id))
      .limit(limit);
  }

  async deleteAuditBefore(cutoff: Date): Promise<void> {
    await this.db.delete(settingsAudit).where(lt(settingsAudit.createdAt, cutoff));
  }

  /** Returns the route it replaced. Null removes the row, so that the default applies again. */
  /** Returns whether it was on before. */
  async setCommand(
    tx: Transaction,
    guildId: string,
    command: string,
    isOn: boolean,
  ): Promise<boolean> {
    if (!isOn) {
      const added = await tx
        .insert(disabledCommands)
        .values({ guildId, command })
        .onConflictDoNothing()
        .returning();
      return added.length > 0;
    }
    const removed = await tx
      .delete(disabledCommands)
      .where(and(eq(disabledCommands.guildId, guildId), eq(disabledCommands.command, command)))
      .returning();
    return removed.length === 0;
  }

  /** One channel for every group. A type that is off stays off. */
  async setEveryRoute(tx: Transaction, guildId: string, channelId: string): Promise<void> {
    await tx
      .delete(logRoutes)
      .where(and(eq(logRoutes.guildId, guildId), eq(logRoutes.mode, 'channel')));
    await tx
      .insert(logRoutes)
      .values(logGroups.map((scope) => ({ guildId, scope, mode: 'channel' as const, channelId })));
  }

  async setRoute(
    tx: Transaction,
    guildId: string,
    scope: LogScope,
    route: Pick<LogRoute, 'mode' | 'channelId'> | null,
  ) {
    const [before] = await tx
      .delete(logRoutes)
      .where(and(eq(logRoutes.guildId, guildId), eq(logRoutes.scope, scope)))
      .returning({ mode: logRoutes.mode, channelId: logRoutes.channelId });
    if (route) await tx.insert(logRoutes).values({ guildId, scope, ...route });
    return before;
  }

  async replaceIgnores(
    tx: Transaction,
    guildId: string,
    kind: IgnoreKind,
    subjectIds: readonly string[],
  ): Promise<string[]> {
    const before = await tx
      .delete(logIgnores)
      .where(and(eq(logIgnores.guildId, guildId), eq(logIgnores.kind, kind)))
      .returning({ subjectId: logIgnores.subjectId });
    if (subjectIds.length > 0) {
      await tx
        .insert(logIgnores)
        .values(subjectIds.map((subjectId) => ({ guildId, kind, subjectId })));
    }
    return before.map(({ subjectId }) => subjectId);
  }

  /** Stops every route to a channel that was deleted. Empty if they were stopped before. */
  async stopRoutes(guildId: string, channelId: string): Promise<LogScope[]> {
    return this.db.transaction(async (tx) => {
      const stopped = await tx
        .update(logRoutes)
        .set({ stoppedAt: sql`now()` })
        .where(
          and(
            eq(logRoutes.guildId, guildId),
            eq(logRoutes.channelId, channelId),
            isNull(logRoutes.stoppedAt),
          ),
        )
        .returning({ scope: logRoutes.scope });
      if (stopped.length > 0) {
        await tx.execute(sql`SELECT pg_notify(${SETTINGS_CHANNEL}, ${guildId})`);
      }
      return stopped.map(({ scope }) => scope);
    });
  }
}
