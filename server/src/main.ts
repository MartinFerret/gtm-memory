import { serve } from '@hono/node-server';
import pg from 'pg';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './db/migrate.ts';
import { crmForEnvironment } from './crm-for-environment.ts';
import { assertDatabaseMatchesEnvironment } from './environment.ts';
import { systemClock } from './ports/clock.ts';
import { startScheduler } from './measurement/scheduler.ts';
import { replayModel } from './adapters/replay-model.ts';
import { demoFixtures, seedDemo } from './demo/seed.ts';
import { demoObserver } from './ports/outcome-observer.ts';
import { startTelemetry } from './telemetry.ts';

const config = loadConfig();
const telemetry = startTelemetry(config);
const db = new pg.Pool({ connectionString: config.databaseUrl });

await migrate(db);
await assertDatabaseMatchesEnvironment(db, config.environment);
// The demo always writes to a simulated CRM and never builds the HubSpot adapter; the real
// environment only writes to HubSpot, checked against its pinned account first (ADR 0019).
const { crm, crmMode } = await crmForEnvironment(config);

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
