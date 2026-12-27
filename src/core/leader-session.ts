import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import type { Logger } from './logger.js';

/** Any fixed number works, as long as nothing else in this database locks on it. */
const LOCK_KEY = 7_305_001;
const HEARTBEAT_MS = 10_000;

export interface LeaderSessionOptions {
  connectionString: string;
  logger: Logger;
  retryMs?: number;
  onNotification: (channel: string, payload: string) => void;
  /** Called once if the connection drops. The lock is gone, so another instance may take over. */
  onLost: (error: Error) => void;
}

/**
 * One dedicated connection that holds the single-instance lock and listens for settings changes.
 * Both live and die with the PostgreSQL session, which is why they share it.
 */
export class LeaderSession {
  private closed = false;
  private heartbeat: NodeJS.Timeout | undefined;

  private constructor(
    private readonly client: pg.Client,
    private readonly onLost: (error: Error) => void,
  ) {}

  /** Waits until this instance owns the lock. Returns null if aborted first. */
  static async acquire(
    options: LeaderSessionOptions,
    channels: readonly string[],
    signal: AbortSignal,
  ): Promise<LeaderSession | null> {
    const client = new pg.Client({
      connectionString: options.connectionString,
      connectionTimeoutMillis: 5_000,
      query_timeout: 5_000,
      keepAlive: true,
    });
    const session = new LeaderSession(client, options.onLost);
    client.on('error', (error) => session.lost(error));
    client.on('end', () => session.lost(new Error('leader connection ended')));
    client.on('notification', (n) => options.onNotification(n.channel, n.payload ?? ''));

    try {
      await client.connect();
      // Makes the server free the lock soon after this machine disappears without closing.
      await client.query(
        'SET tcp_keepalives_idle = 15; SET tcp_keepalives_interval = 5; SET tcp_keepalives_count = 3',
      );
      for (const channel of channels) await client.query(`LISTEN ${pg.escapeIdentifier(channel)}`);

      let waiting = false;
      while (!signal.aborted) {
        const result = await client.query<{ locked: boolean }>(
          'SELECT pg_try_advisory_lock($1) AS locked',
          [LOCK_KEY],
        );
        if (result.rows[0]?.locked) {
          session.startHeartbeat();
          return session;
        }
        if (!waiting) options.logger.info('another instance is running, waiting for it to stop');
        waiting = true;
        await sleep(options.retryMs ?? 2_000, undefined, { signal }).catch(() => undefined);
      }
    } catch (error) {
      await session.close();
      throw error;
    }
    await session.close();
    return null;
  }

  async close(): Promise<void> {
    this.closed = true;
    clearInterval(this.heartbeat);
    await this.client.end();
  }

  private startHeartbeat(): void {
    this.heartbeat = setInterval(() => {
      this.client.query('SELECT 1').catch((error: Error) => this.lost(error));
    }, HEARTBEAT_MS);
  }

  private lost(error: Error): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.heartbeat);
    this.onLost(error);
  }
}
