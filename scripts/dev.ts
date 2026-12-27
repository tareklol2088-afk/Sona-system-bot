import { existsSync } from 'node:fs';
import { runMigrations } from '../src/migrate.js';
import { runNode, startDatabase } from './database.js';
import { checkToken } from './token.js';

/** Everything the features need: roles, messages and pictures. Not Administrator. */
const PERMISSIONS = '268553216';
/** Not the usual 5432, so that another PostgreSQL on this computer does not matter. */
const DATABASE_PORT = 54_329;

async function main(): Promise<number> {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const token = process.env['DISCORD_TOKEN']?.trim();
  if (!token) {
    console.error('Write the token of your own test bot in .env, see README.md');
    return 1;
  }
  const { id, problem } = await checkToken(token);
  if (problem) {
    console.error(`\n${problem}\n`);
    return 1;
  }

  const own = process.env['DATABASE_URL'];
  const database = own
    ? { url: own, stop: () => Promise.resolve() }
    : await startDatabase({ folder: '.data/postgres', port: DATABASE_PORT, keep: true });
  try {
    await runMigrations(database.url);
    console.log('\nAdd your bot to your test server with this link:');
    console.log(
      `https://discord.com/oauth2/authorize?client_id=${id}&scope=bot+applications.commands&permissions=${PERMISSIONS}\n`,
    );
    // Ctrl+C reaches the bot too. Wait for it, so that it can still use the database.
    process.on('SIGINT', () => undefined);
    process.on('SIGTERM', () => undefined);
    return await runNode(['node_modules/tsx/dist/cli.mjs', 'watch', 'src/main.ts'], {
      DISCORD_TOKEN: token,
      DATABASE_URL: database.url,
      // Any free port: only a hosting company asks for the health page.
      PORT: process.env['PORT'] || '0',
    });
  } finally {
    await database.stop();
  }
}

process.exitCode = await main();
