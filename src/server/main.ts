import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { openDb } from '../db/db';
import { runRepairs } from '../db/repairs';
import { seedIfEmpty } from '../db/seed';
import { createApp } from './app';

const db = await openDb();
await seedIfEmpty(db);
await runRepairs(db);
const app = createApp(db);

const webDir = 'dist/web';
if (existsSync(webDir)) {
  app.use('/*', serveStatic({ root: webDir }));
  app.get('*', serveStatic({ path: `${webDir}/index.html` }));
}

const port = Number(process.env.PORT ?? 5301);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? '0.0.0.0' }, (info) => {
  console.log(`First Bite Queue listening on :${info.port} (db: ${db.kind})`);
});

const shutdown = async () => {
  await db.close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
