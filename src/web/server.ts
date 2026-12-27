import { once } from 'node:events';
import type { Server } from 'node:http';
import { createAdaptorServer } from '@hono/node-server';
import { Hono } from 'hono';
import type { HealthReport } from '../core/health.js';

/** Only the health check. The host restarts the bot when it fails. */
export async function startServer(
  port: number,
  report: () => Promise<HealthReport>,
): Promise<Server> {
  const http = new Hono();
  http.get('/healthz', async (context) => {
    const health = await report();
    return context.json(health, health.ok ? 200 : 503);
  });
  const server = createAdaptorServer({ fetch: http.fetch }) as Server;
  server.listen(port);
  await once(server, 'listening');
  return server;
}
