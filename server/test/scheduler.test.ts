import { afterAll, beforeAll, expect, test } from 'vitest';
import { recordFirstOutbound } from '../src/measurement/outcomes.ts';
import { startScheduler } from '../src/measurement/scheduler.ts';
import { fixedClock } from '../src/ports/clock.ts';
import { simulatedObserver } from '../src/ports/outcome-observer.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
let scheduler: Awaited<ReturnType<typeof startScheduler>>;
const clock = fixedClock('2026-11-04T09:00:00Z');

beforeAll(async () => {
  db = await createTestDb();
  scheduler = await startScheduler(
    { db: db.pool, clock, environment: 'demo', observer: simulatedObserver(() => ({ replied: true, meetingBooked: false, dealAdvanced: false })) },
    db.url,
  );
});
afterAll(async () => {
  await scheduler.stop();
  await db.dispose();
});

test('a queued sweep measures the checks that are due', async () => {
  const id = (await db.pool.query(`insert into account (display_name, arm, synthetic) values ('Boulangerie synthétique', 'holdout', true) returning id`)).rows[0].id;
  await recordFirstOutbound({ db: db.pool, clock }, { accountId: id, at: clock.now() });
  clock.advanceDays(7);

  await scheduler.runNow();

  await expect
    .poll(async () => (await db.pool.query('select count(*) from outcome_check where checked_at is not null')).rows[0].count, { timeout: 20_000, interval: 500 })
    .toBe('1');
});
