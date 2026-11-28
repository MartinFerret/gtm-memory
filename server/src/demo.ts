/**
 * pnpm demo            seeds the synthetic scenario and leaves proposals waiting for approval
 * pnpm demo record     same, against the live model, and records its answers for later replays
 * pnpm demo week       pretends a week has passed and measures (simulated) outcomes
 */
import pg from 'pg';
import { groqModel } from './adapters/groq-model.ts';
import { recordingModel, replayModel } from './adapters/replay-model.ts';
import { loadConfig } from './config.ts';
import { migrate } from './db/migrate.ts';
import { demoFixtures, seedDemo, simulateWeek } from './demo/seed.ts';
import { assertDatabaseMatchesEnvironment } from './environment.ts';
import { systemClock } from './ports/clock.ts';
import { fakeCrm } from './ports/crm.ts';

const config = loadConfig();
const command = process.argv[2] ?? 'seed';
const db = new pg.Pool({ connectionString: config.databaseUrl });
await migrate(db);
await assertDatabaseMatchesEnvironment(db, config.environment);

const recordings = new URL('recordings/', demoFixtures).pathname;
const base = { db, clock: systemClock, environment: config.environment };
if (command === 'week') {
  console.log(await simulateWeek(base));
} else {
  const model = command === 'record' ? recordingModel(groqModel({ recordContent: true }), recordings) : replayModel(recordings);
  console.log(await seedDemo({ ...base, crm: fakeCrm(), model, dataDir: process.env.DATA_DIR ?? '../data' }));
}
await db.end();
