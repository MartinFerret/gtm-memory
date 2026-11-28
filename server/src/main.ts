import { serve } from '@hono/node-server';
import pg from 'pg';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './db/migrate.ts';
import { assertCrmMatchesEnvironment, assertDatabaseMatchesEnvironment } from './environment.ts';
import { startTelemetry } from './telemetry.ts';

const config = loadConfig();
const telemetry = startTelemetry(config);
const db = new pg.Pool({ connectionString: config.databaseUrl });

await migrate(db);
await assertDatabaseMatchesEnvironment(db, config.environment);
if (config.hubspotToken) {
  // The HubSpot adapter arrives with the first CRM write. Until then a token cannot be
  // checked against its pinned account, so the app refuses to start with one.
  await assertCrmMatchesEnvironment(
    { environment: config.environment, pinnedAccountId: config.pinnedHubspotAccountId },
    {
      getAccountId: async () => {
        throw new Error('HubSpot adapter not available yet: remove HUBSPOT_TOKEN for now.');
      },
    },
  );
}

const app = createApp({ db, environment: config.environment, webDist: config.webDist });
const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`gtm-memory (${config.environment}) listening on http://localhost:${info.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    server.close();
    await telemetry.shutdown().catch(() => {});
    await db.end();
    process.exit(0);
  });
}
