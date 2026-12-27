import type { Server } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { Events, Status, type ClientOptions } from 'discord.js';
import { sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { openDatabase } from './core/database.js';
import type { Env } from './core/env.js';
import { ErrorReporter } from './core/error-reporter.js';
import { GuildConfigRepository, SETTINGS_CHANNEL } from './core/guild-config/repository.js';
import { GuildConfigService } from './core/guild-config/service.js';
import type { HealthReport } from './core/health.js';
import { startJobs, type RecurringJob } from './core/jobs.js';
import { LeaderSession } from './core/leader-session.js';
import { Ticker } from './core/ticker.js';
import type { Logger } from './core/logger.js';
import { createClient, webhookAlert } from './discord/client.js';
import type { App, ModuleDefinition, Pace } from './discord/module.js';
import { Registry } from './discord/registry.js';
import { Router } from './discord/router.js';
import { menuJson, slashJson } from './discord/slash.js';
import { WorkerThread } from './worker/worker-thread.js';
import { createModules } from './modules/index.js';
import { startServer } from './web/server.js';

const AUDIT_RETENTION_DAYS = 180;
/** Docker and Railway kill the process about 10 seconds after SIGTERM. */
const DRAIN_MS = 5_000;
/** Slow requests to Discord must not keep the lock until the host kills the bot. */
const MODULE_STOP_MS = 2_000;
const SWEEP_MS = 5_000;
const PACE: Pace = { auditMs: 1_500, batchMs: 2_000 };
const DAY_MS = 86_400_000;

export interface BotOptions {
  env: Env;
  logger: Logger;
  /** The bot cannot continue. The process must exit so that the host restarts it. */
  onFatal: (error: Error) => void;
  clientOptions?: Partial<ClientOptions>;
  lockRetryMs?: number;
  sweepMs?: number;
  pace?: Pace;
}

/** Wires everything together. Owns start and stop order, and nothing else. */
export class Bot {
  private readonly aborter = new AbortController();
  private readonly database;
  private readonly client;
  private readonly repository: GuildConfigRepository;
  private readonly worker: WorkerThread;
  private readonly app: App;
  private readonly router: Router;
  private state: HealthReport['state'] = 'standby';
  private leader: LeaderSession | null = null;
  private boss: PgBoss | undefined;
  private ticker: Ticker | undefined;
  private catchingUp: Promise<void> | undefined;
  private server: Server | undefined;
  private starting: Promise<void> | undefined;
  private stopping: Promise<void> | undefined;

  constructor(private readonly options: BotOptions) {
    const { env, logger } = options;
    this.database = openDatabase(env.DATABASE_URL, logger);
    this.client = createClient(options.clientOptions);
    this.repository = new GuildConfigRepository(this.database.db);
    const { db } = this.database;
    this.worker = new WorkerThread(logger);
    const registry = new Registry(
      createModules({
        client: this.client,
        db,
        env,
        logger,
        worker: this.worker,
        pace: options.pace ?? PACE,
      }),
    );
    this.app = {
      logger,
      registry,
      guildConfig: new GuildConfigService(
        this.repository,
        registry.moduleSettings(),
        registry.builtInAliases,
        logger,
        (change) => this.app.emit('settingsChanged', change),
      ),
      errors: new ErrorReporter(
        logger,
        env.ALERT_WEBHOOK_URL
          ? webhookAlert(env.ALERT_WEBHOOK_URL, options.clientOptions?.rest)
          : undefined,
      ),
      emit: (name, event) => this.router.emit(name, event),
      databaseLatency: () => this.databaseLatency(),
    };
    this.router = new Router(this.app);
  }

  get port(): number {
    const address = this.server?.address();
    return typeof address === 'object' && address ? address.port : 0;
  }

  /** Resolves when the bot is online, or when it was stopped before that. */
  start(): Promise<void> {
    this.starting ??= this.run(this.aborter.signal);
    return this.starting;
  }

  private async run(signal: AbortSignal): Promise<void> {
    const { env, logger, onFatal } = this.options;
    this.server = await startServer(env.PORT, () => this.report());

    this.leader = await LeaderSession.acquire(
      {
        connectionString: env.DATABASE_URL,
        logger,
        retryMs: this.options.lockRetryMs,
        onNotification: (_channel, guildId) => this.app.guildConfig.invalidate(guildId),
        onLost: (error) => {
          this.aborter.abort();
          void this.router.drain(0);
          void this.ticker?.stop();
          void this.client.destroy();
          onFatal(new Error('lost the single-instance lock', { cause: error }));
        },
      },
      [SETTINGS_CHANNEL],
      signal,
    );
    if (!this.leader || signal.aborted) return;

    this.state = 'connecting';
    for (const module of this.app.registry.modules) await module.prepare?.(this.app);
    this.boss = await startJobs(env.DATABASE_URL, this.jobs(), logger);
    if (signal.aborted) return;
    this.connectEvents();
    const ready = new Promise<void>((resolve) =>
      this.client.once(Events.ClientReady, () => resolve()),
    );
    await this.client.login(env.DISCORD_TOKEN);
    await ready;
    if (signal.aborted) return;

    await this.repository.syncGuilds([...this.client.guilds.cache.keys()]);
    const { registry } = this.app;
    const commands = [
      ...[...registry.commands.values()].map(({ command }) => slashJson(command)),
      ...[...registry.menus.values()].map(menuJson),
    ];
    await this.client.application?.commands.set(commands);
    if (signal.aborted) return;
    this.state = 'ready';
    logger.info(
      { guilds: this.client.guilds.cache.size, commands: commands.length },
      'bot is online',
    );
    this.ticker = new Ticker(this.options.sweepMs ?? SWEEP_MS, () =>
      this.eachModule((module) => module.sweep?.(this.app)),
    );
    // Not awaited: it can take minutes in many servers, and stopping must not wait for it.
    this.catchingUp = this.eachModule((module) => module.onReady?.(this.app, signal));
  }

  /** Finishes running work, then releases the lock last so that two instances never overlap. */
  stop(): Promise<void> {
    this.stopping ??= this.shutdown();
    return this.stopping;
  }

  private async shutdown(): Promise<void> {
    this.state = 'stopping';
    this.aborter.abort();
    // A start in progress stops at its next step. Closing things under it could let it log in again.
    await this.starting?.catch(() => undefined);
    await Promise.all([
      this.router.drain(DRAIN_MS),
      Promise.race([
        Promise.all([this.ticker?.stop(), this.catchingUp]),
        sleep(DRAIN_MS, undefined, { ref: false }),
      ]),
    ]);
    await Promise.race([
      this.eachModule((module) => module.onStop?.(this.app)),
      sleep(MODULE_STOP_MS, undefined, { ref: false }),
    ]);
    this.worker.stop();
    await this.client.destroy();
    await this.boss?.stop({ graceful: true, timeout: 2_000 });
    await this.leader?.close();
    await this.database.pool.end();
    this.server?.close();
    this.server?.closeIdleConnections();
  }

  /** One module that fails must not stop the others. */
  private async eachModule(
    work: (module: ModuleDefinition) => Promise<void> | undefined,
  ): Promise<void> {
    for (const module of this.app.registry.modules) {
      try {
        await work(module);
      } catch (error) {
        this.app.errors.report(error, { module: module.name });
      }
    }
  }

  private connectEvents(): void {
    const { logger, onFatal } = this.options;
    const { client, repository } = this;
    this.router.attach(client);
    client.on(Events.Error, (error) => logger.error({ err: error }, 'discord client error'));
    client.on(Events.Invalidated, () => onFatal(new Error('Discord invalidated the session')));
    client.on(Events.GuildCreate, (guild) => {
      repository.markJoined(guild.id).catch((error: unknown) => {
        this.app.errors.report(error, { guildId: guild.id });
      });
    });
    client.on(Events.GuildDelete, (guild) => {
      repository.markLeft(guild.id).catch((error: unknown) => {
        this.app.errors.report(error, { guildId: guild.id });
      });
    });
  }

  private jobs(): RecurringJob[] {
    return [
      {
        name: 'settings-audit-cleanup',
        cron: '20 3 * * *',
        run: () => this.repository.deleteAuditBefore(daysAgo(AUDIT_RETENTION_DAYS)),
      },
      ...this.app.registry.modules.flatMap((module) => module.jobs?.(this.app) ?? []),
    ];
  }

  private async databaseLatency(): Promise<number> {
    const start = performance.now();
    await this.database.db.execute(sql`SELECT 1`);
    return Math.round(performance.now() - start);
  }

  private async report(): Promise<HealthReport> {
    const database = await this.databaseLatency().then(
      () => true,
      () => false,
    );
    const offline = this.state === 'ready' && this.client.ws.status !== Status.Ready;
    const state = offline ? 'disconnected' : this.state;
    return { ok: database && !offline && state !== 'stopping', state, database };
  }
}

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
