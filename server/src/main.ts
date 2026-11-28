import { serve } from '@hono/node-server';
import pg from 'pg';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './db/migrate.ts';
import { assertCrmMatchesEnvironment, assertDatabaseMatchesEnvironment } from './environment.ts';
import { systemClock } from './ports/clock.ts';
import { startScheduler } from './measurement/scheduler.ts';
import { hubspotCrm } from './adapters/hubspot-crm.ts';
import { replayModel } from './adapters/replay-model.ts';
import { demoFixtures, seedDemo } from './demo/seed.ts';
import { fakeCrm, type Crm } from './ports/crm.ts';
import { demoObserver } from './ports/outcome-observer.ts';
import { startTelemetry } from './telemetry.ts';

const config = loadConfig();
const telemetry = startTelemetry(config);
const db = new pg.Pool({ connectionString: config.databaseUrl });

await migrate(db);
await assertDatabaseMatchesEnvironment(db, config.environment);
// With a token, the CRM is HubSpot, and the token is checked against this environment before
// anything else runs. Without one, the demo writes to an in-memory CRM and says so.
let crm: Crm;
let crmMode: 'hubspot' | 'simulated';
if (config.hubspotToken) {
  const hubspot = hubspotCrm(config.hubspotToken);
  await assertCrmMatchesEnvironment({ environment: config.environment, pinnedAccountId: config.pinnedHubspotAccountId }, hubspot);
  crm = hubspot;
  crmMode = 'hubspot';
} else if (config.environment === 'real') {
  // Real data never goes to a pretend CRM: approvals there would look done and reach nothing.
  throw new Error('The real environment needs HUBSPOT_TOKEN and HUBSPOT_ACCOUNT_ID_REAL.');
} else {
  crm = fakeCrm();
  crmMode = 'simulated';
}

// DEMO_SEED: a fresh demo shows the synthetic scenario with proposals waiting, from recorded
// model answers. No key and no network are needed.
if (config.environment === 'demo' && process.env.DEMO_SEED) {
  const seeded = await seedDemo({
    db, crm, clock: systemClock, environment: config.environment,
    model: replayModel(new URL('recordings/', demoFixtures).pathname), dataDir: process.env.DATA_DIR ?? '../data',
  });
  console.log(`demo seeded: ${seeded.accounts} accounts, ${seeded.facts} facts, ${seeded.proposals} proposals`);
}

// No mailbox is read yet: in the demo, outcomes are simulated and marked as such.
const scheduler = await startScheduler({ db, observer: demoObserver(), clock: systemClock, environment: config.environment }, config.databaseUrl);

const app = createApp({ db, environment: config.environment, crm, crmMode, clock: systemClock, webDist: config.webDist });
const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`gtm-memory (${config.environment}) listening on http://localhost:${info.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    server.close();
    await scheduler.stop().catch(() => {});
    await telemetry.shutdown().catch(() => {});
    await db.end();
    process.exit(0);
  });
}
