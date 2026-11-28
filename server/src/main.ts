import { serve } from '@hono/node-server';
import pg from 'pg';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './db/migrate.ts';
import { assertCrmMatchesEnvironment, assertDatabaseMatchesEnvironment } from './environment.ts';
import { systemClock } from './ports/clock.ts';
import { fakeCrm } from './ports/crm.ts';
import { startTelemetry } from './telemetry.ts';

const config = loadConfig();
const telemetry = startTelemetry(config);
const db = new pg.Pool({ connectionString: config.databaseUrl });

await migrate(db);
await assertDatabaseMatchesEnvironment(db, config.environment);
// The HubSpot adapter arrives with its contract test. Until then a token cannot be checked
// against its pinned account, so the app refuses to start with one rather than guess.
if (config.hubspotToken) {
  await assertCrmMatchesEnvironment(
    { environment: config.environment, pinnedAccountId: config.pinnedHubspotAccountId },
    {
      getAccountId: async () => {
        throw new Error('HubSpot adapter not available yet: remove HUBSPOT_TOKEN for now.');
      },
    },
  );
}
// Real data never goes to a pretend CRM: approvals there would look done and reach nothing.
if (config.environment === 'real') {
  throw new Error('The real environment needs the HubSpot adapter, which is not available yet.');
}
const crm = fakeCrm();

const app = createApp({ db, environment: config.environment, crm, crmMode: 'simulated', clock: systemClock, webDist: config.webDist });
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
