import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

const PASSWORD = 'local';
const urlOf = (port: number) => `postgres://postgres:${PASSWORD}@localhost:${port}/postgres`;

export interface LocalDatabase {
  url: string;
  stop: () => Promise<void>;
}

/** A port that nothing on this computer uses. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

/** True if this folder's database still runs, because the terminal was closed without Ctrl+C. */
async function isRunning(port: number, folder: string): Promise<boolean> {
  const client = new pg.Client({ connectionString: urlOf(port), connectionTimeoutMillis: 3_000 });
  // A connection that breaks later must not end this script.
  client.on('error', () => undefined);
  try {
    await client.connect();
    const { rows } = await client.query<{ data_directory: string }>('SHOW data_directory');
    return rows[0]?.data_directory.replaceAll('\\', '/').endsWith(folder) ?? false;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** A real PostgreSQL that lives in one folder, so nobody has to install a database. */
export async function startDatabase(options: {
  folder: string;
  /** Without a port it takes a free one. */
  port?: number;
  keep: boolean;
}): Promise<LocalDatabase> {
  const { folder, keep } = options;
  const port = options.port ?? (await freePort());
  if (options.port && (await isRunning(port, folder))) {
    return { url: urlOf(port), stop: () => Promise.resolve() };
  }
  const log: string[] = [];
  const server = new EmbeddedPostgres({
    databaseDir: folder,
    port,
    user: 'postgres',
    password: PASSWORD,
    persistent: keep,
    // The same on every system, also on a Windows that does not use UTF-8.
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    // PostgreSQL refuses to run as root, which is what containers use.
    createPostgresUser: process.getuid?.() === 0,
    onLog: (message) => void log.push(String(message)),
    onError: (error) => void (error && log.push(String(error))),
  });
  try {
    if (!existsSync(`${folder}/PG_VERSION`)) await server.initialise();
    await server.start();
  } catch (error) {
    console.error(log.join('\n'));
    throw new Error(`The local database did not start. See "إذا لم يعمل" in README.md`, {
      cause: error,
    });
  }
  return { url: urlOf(port), stop: () => server.stop() };
}

/** Runs a script of this project, and gives back its exit code. */
export function runNode(args: readonly string[], env: Record<string, string>): Promise<number> {
  const child = spawn(process.execPath, [...args], {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 0));
  });
}
